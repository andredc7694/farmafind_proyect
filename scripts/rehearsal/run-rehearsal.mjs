/**
 * Spec 032 (F09.3 — Paso 6): Ensayo general local «como producción» completamente reproducible.
 * - Arranca desde cero: PG 18.6 efímero (55439) + Redis efímero con contraseña (56399) + migrador sin superusuario.
 * - Ejecuta migrate-all.mjs --env=production --provision-roles + bootstrap-platform-admin.mjs.
 * - Levanta 2 instancias reales de la API (3101, 3102, APP_MODE=production), Notificaciones (3103) y nginx Docker (3100).
 * - Valida AC02/AC03 (reparto k6, límite compartido 429 en Redis, caída de instancia 1 y continuidad en instancia 2),
 *   AC08 (caída de Notificaciones -> reserva -> outbox PENDIENTE -> recuperación -> PUBLICADO + entrega_local)
 *   y AC09 (métricas reales: Redis cache hits/misses, correlationId, estado del outbox).
 * - Limpia todos los procesos y contenedores en finally (cero residuos). Nunca toca la DEMO ni farmafind_f01_test.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, Pool } from 'pg';
import { Argon2PasswordHasher } from '../../backend/dist/modules/usuarios/infrastructure/argon2-password.js';
import { PublishOutbox } from '../../backend/dist/modules/notificaciones/application/publish-outbox.js';
import { PgOutboxRepository } from '../../backend/dist/modules/notificaciones/infrastructure/outbox-repository.js';
import { HttpNotificationTransport } from '../../backend/dist/modules/notificaciones/infrastructure/notifications-client.js';

const root = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const tag = randomBytes(3).toString('hex');
const pgName = `ff-rehearsal-pg-${tag}`;
const redisName = `ff-rehearsal-redis-${tag}`;
const nginxName = `ff-rehearsal-nginx-${tag}`;
const pgPort = 55439;
const redisPort = 56399;
const nginxPort = 3100;
const apiPort1 = 3101;
const apiPort2 = 3102;
const notifPort = 3103;
const dbName = `farmafind_rehearsal_${tag}`;
const fakeHttpsOrigin = 'https://rehearsal.farmafind.example';

const randPass = prefix => `${prefix}_${randomBytes(18).toString('hex')}`;
const pgPass = randPass('pg');
const migPass = randPass('mg');
const authPass = randPass('au');
const rtPass = randPass('rt');
const pubPass = randPass('pb');
const notifPass = randPass('nf');
const expPass = randPass('ex');
const bootPass = randPass('bt');
const redisPass = randomBytes(24).toString('hex');
const hmacSecret = randomBytes(32).toString('hex');
const csrfKey = randomBytes(32).toString('hex');
const abuseKey = randomBytes(32).toString('hex');
const mfaKey = randomBytes(32).toString('hex');

const children = [];

function docker(...args) {
  const res = spawnSync('docker', args, { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`docker ${args[0]} falló (${res.status}): ${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
}

async function waitForPg(connStr) {
  for (let i = 0; i < 40; i++) {
    const c = new Client({ connectionString: connStr });
    try {
      await c.connect();
      await c.query('SELECT 1');
      await c.end();
      return;
    } catch {
      await c.end().catch(() => {});
      await new Promise(r => setTimeout(r, 500));
    }
  }
  throw new Error('PostgreSQL efímero del ensayo no respondió');
}

async function waitForHttp(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return res;
    } catch { /* esperando */ }
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Timeout esperando ${url}`);
}

function startNode(scriptRel, env) {
  const child = spawn(process.execPath, [path.join(root, scriptRel)], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });
  children.push(child);
  return { child, getStderr: () => stderr };
}

function stopChild(child) {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
  }
}

function redisStats() {
  const out = docker('exec', '-e', `REDISCLI_AUTH=${redisPass}`, redisName, 'redis-cli', 'INFO', 'stats');
  const val = k => Number(out.match(new RegExp(`${k}:(\\d+)`))?.[1] ?? 0);
  return { hits: val('keyspace_hits'), misses: val('keyspace_misses') };
}

try {
  // 1) Contenedores efímeros PostgreSQL 18.6 y Redis con contraseña
  docker('run', '-d', '--rm', '--name', pgName, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-p', `127.0.0.1:${pgPort}:5432`, 'postgres:18.6-bookworm');
  docker('run', '-d', '--rm', '--name', redisName, '-p', `127.0.0.1:${redisPort}:6379`, 'redis:8.10.3-alpine', 'redis-server', '--requirepass', redisPass, '--appendonly', 'no');
  await waitForPg(`postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/postgres`);

  // Crear migrador sin superusuario, base real y roles NOLOGIN
  const superPg = new Client({ connectionString: `postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/postgres` });
  await superPg.connect();
  try {
    await superPg.query(`CREATE ROLE ff_migrator LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB CREATEROLE NOREPLICATION PASSWORD '${migPass}'`);
    await superPg.query(`CREATE DATABASE ${dbName} OWNER ff_migrator`);
    const nologin = [
      'f01_auth', 'f01_runtime', 'f01_policy_owner', 'f01_bootstrap_owner', 'f01_bootstrap_executor',
      'f022_catalog', 'f04_stock_executor', 'f04_expiration_worker',
      'f05_outbox_publisher', 'f05_notifications_runtime', 'f071_policy',
      'f025_policy', 'f025_activation_executor', 'f025_suspension_executor',
    ];
    for (const r of nologin) await superPg.query(`CREATE ROLE ${r} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    await superPg.query('CREATE ROLE f03_projection_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT');
    await superPg.query(`GRANT ${[...nologin, 'f03_projection_owner'].join(', ')} TO ff_migrator WITH ADMIN OPTION`);
  } finally {
    await superPg.end();
  }

  // 2) Migración completa en modo producción (sin superusuario)
  const mig = spawnSync(process.execPath, ['scripts/db/migrate-all.mjs', '--env=production', '--provision-roles'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_MIGRATE_URL: `postgresql://ff_migrator:${migPass}@127.0.0.1:${pgPort}/${dbName}`,
      FF_ROLE_RUNTIME_USER: 'ff_prod_runtime', FF_ROLE_RUNTIME_PASSWORD: rtPass,
      FF_ROLE_AUTH_USER: 'ff_prod_auth', FF_ROLE_AUTH_PASSWORD: authPass,
      FF_ROLE_PUBLISHER_USER: 'ff_prod_publisher', FF_ROLE_PUBLISHER_PASSWORD: pubPass,
      FF_ROLE_NOTIFIER_USER: 'ff_prod_notifier', FF_ROLE_NOTIFIER_PASSWORD: notifPass,
      FF_ROLE_EXPIRATION_USER: 'ff_prod_expiration', FF_ROLE_EXPIRATION_PASSWORD: expPass,
      FF_ROLE_BOOTSTRAP_USER: 'ff_prod_bootstrap', FF_ROLE_BOOTSTRAP_PASSWORD: bootPass,
    },
  });
  assert.equal(mig.status, 0, 'migrate-all --env=production falló');

  // 3) Bootstrap offline del primer administrador de plataforma
  const boot = spawnSync(process.execPath, ['scripts/db/bootstrap-platform-admin.mjs'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      FARMAFIND_DB_ENV: 'production',
      DATABASE_BOOTSTRAP_URL: `postgresql://ff_prod_bootstrap:${bootPass}@127.0.0.1:${pgPort}/${dbName}`,
      DATABASE_AUTH_URL: `postgresql://ff_prod_auth:${authPass}@127.0.0.1:${pgPort}/${dbName}`,
      FF_BOOTSTRAP_ADMIN_EMAIL: 'admin.rehearsal@example.invalid',
      FF_BOOTSTRAP_ADMIN_PASSWORD: 'Rehearsal-Admin-2026-Aa1!',
    },
  });
  assert.equal(boot.status, 0, 'bootstrap-platform-admin falló');

  // Sembrar 1 farmacia activa + medicamento paracetamol + cliente para búsquedas y AC08
  const seed = new Client({ connectionString: `postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/${dbName}` });
  await seed.connect();
  let clientId; let pharmacyId; let invId; let medId;
  try {
    const hasher = new Argon2PasswordHasher();
    const h = await hasher.hash('Rehearsal-User-2026-Aa1!');
    clientId = (await seed.query(`INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at) VALUES ('cliente.rehearsal@example.invalid',$1,'ACTIVO',now()) RETURNING id`, [h])).rows[0].id;
    const ownerId = (await seed.query(`INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at) VALUES ('dueno.rehearsal@example.invalid',$1,'ACTIVO',now()) RETURNING id`, [h])).rows[0].id;
    pharmacyId = (await seed.query(`INSERT INTO f01.farmacia_referencia(nombre_publico, estado) VALUES ('Farmacia Ensayo Produccion', 'ACTIVA') RETURNING id`)).rows[0].id;
    await seed.query(`INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id) VALUES ($1,$2,'DUENO','ACTIVA',$1)`, [ownerId, pharmacyId]);
    await seed.query(`INSERT INTO f03.farmacia_publica(farmacia_id, direccion_texto, ciudad, latitud, longitud, precision_m, fuente, estado_ubicacion, propuesta_por, revisada_por, fecha_verificacion) VALUES ($1,'Jr. Asamblea 100, Huamanga','huamanga',-13.1602,-74.2235,15,'rehearsal','PUBLICADA_VERIFICADA',$2,$3,now())`, [pharmacyId, ownerId, clientId]);
    medId = (await seed.query(`INSERT INTO f02.medicamento(nombre, principio_activo, concentracion, presentacion, clasificacion, estado) VALUES ('paracetamol','paracetamol','500 mg','caja x 10','venta libre','ACTIVO') RETURNING id`)).rows[0].id;
    invId = (await seed.query(`INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at) VALUES ($1,$2,750,25,0,now()) RETURNING id`, [pharmacyId, medId])).rows[0].id;
  } finally {
    await seed.end();
  }

  // 4) Levantar 2 instancias reales de la API (modo producción) y Notificaciones
  const apiBaseEnv = {
    APP_MODE: 'production',
    NODE_ENV: 'production',
    HOST: '0.0.0.0',
    FARMAFIND_ALLOWED_ORIGIN: fakeHttpsOrigin,
    F01_AUTH_DATABASE_URL: `postgresql://ff_prod_auth:${authPass}@127.0.0.1:${pgPort}/${dbName}`,
    F01_DATABASE_URL: `postgresql://ff_prod_runtime:${rtPass}@127.0.0.1:${pgPort}/${dbName}`,
    F01_CSRF_KEY_HEX: csrfKey,
    F01_ABUSE_KEY_HEX: abuseKey,
    F01_MFA_KEY_HEX: mfaKey,
    REDIS_URL: `redis://:${redisPass}@127.0.0.1:${redisPort}/0`,
  };
  const api1 = startNode('backend/dist/main.js', { ...apiBaseEnv, PORT: String(apiPort1) });
  const api2 = startNode('backend/dist/main.js', { ...apiBaseEnv, PORT: String(apiPort2) });
  const notifEnv = {
    APP_MODE: 'production',
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(notifPort),
    F05_DATABASE_URL: `postgresql://ff_prod_notifier:${notifPass}@127.0.0.1:${pgPort}/${dbName}`,
    F05_HMAC_SECRET: hmacSecret,
  };
  let notif = startNode('notifications/dist/main.js', notifEnv);

  await waitForHttp(`http://127.0.0.1:${apiPort1}/health`);
  await waitForHttp(`http://127.0.0.1:${apiPort2}/health`);
  await waitForHttp(`http://127.0.0.1:${notifPort}/health`);

  // 5) Levantar nginx en Docker balanceando 3101 y 3102
  docker(
    'run', '-d', '--rm', '--name', nginxName,
    '--add-host=host.docker.internal:host-gateway',
    '-p', `127.0.0.1:${nginxPort}:80`,
    '-v', `${path.join(root, 'scripts/rehearsal/nginx.conf')}:/etc/nginx/nginx.conf:ro`,
    'nginx:1.27-alpine'
  );
  const healthViaNginx = await waitForHttp(`http://127.0.0.1:${nginxPort}/health`);
  assert.equal(healthViaNginx.headers.get('x-content-type-options'), 'nosniff');

  // === AC02 / AC03: k6 corto contra nginx (reparto + límite compartido 429 en Redis) ===
  const redisBefore = redisStats();
  // Comprobar correlationId en respuesta de error controlada (400 búsqueda inválida) antes de agotar la cuota con k6
  const badSearch = await fetch(`http://127.0.0.1:${nginxPort}/api/v1/busquedas?q=a`);
  const badBody = await badSearch.json();
  assert.equal(badSearch.status, 400);
  assert.match(String(badBody.correlationId), /^[0-9a-f-]{36}$/i);

  const k6 = spawnSync(
    'docker',
    [
      'run', '--rm', '--add-host=host.docker.internal:host-gateway',
      '-e', `BASE_URL=http://host.docker.internal:${nginxPort}`,
      '-v', `${path.join(root, 'scripts/rehearsal/k6-ac02-ac03.js')}:/script.js:ro`,
      'grafana/k6:1.8.2', 'run', '--quiet', '/script.js',
    ],
    { encoding: 'utf8' }
  );
  assert.equal(k6.status, 0, `k6 falló: ${k6.stderr || k6.stdout}`);
  const summaryLine = k6.stdout.split('\n').find(l => l.startsWith('K6_REHEARSAL_SUMMARY='));
  assert(summaryLine, `Sin resumen k6: ${k6.stdout}`);
  const k6Summary = JSON.parse(summaryLine.slice('K6_REHEARSAL_SUMMARY='.length));
  assert(k6Summary.upstream3101 > 0 && k6Summary.upstream3102 > 0, `Sin reparto entre instancias: ${JSON.stringify(k6Summary)}`);
  // 1 petición previa (badSearch) + 59 de k6 = 60 exactas permitidas en la ventana compartida Redis
  assert(k6Summary.ok200 === 59 && k6Summary.limited429 === 21, `Límite compartido Redis inesperado: ${JSON.stringify(k6Summary)}`);

  // Detener instancia 1 (3101) y verificar continuidad vía nginx -> instancia 2 (3102)
  stopChild(api1.child);
  await new Promise(r => setTimeout(r, 800));
  const failoverHealth = await fetch(`http://127.0.0.1:${nginxPort}/health`);
  assert.equal(failoverHealth.status, 200);
  const failoverUpstream = failoverHealth.headers.get('x-rehearsal-upstream') || '';
  assert(failoverUpstream.includes(`:${apiPort2}`), `Failover no fue a 3102: ${failoverUpstream}`);

  // === AC08: detener Notificaciones -> crear reserva/outbox -> levantar Notificaciones -> entregar ===
  stopChild(notif.child);
  await new Promise(r => setTimeout(r, 600));

  const corrId = randomUUID();
  const ac08Db = new Client({ connectionString: `postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/${dbName}` });
  await ac08Db.connect();
  let reservaId;
  try {
    reservaId = (await ac08Db.query(
      `INSERT INTO f04.reserva(usuario_id, farmacia_id, inventario_id, medicamento_id, cantidad, estado, respuesta_expira_en)
       VALUES ($1,$2,$3,$4,1,'PENDIENTE',now() + interval '30 minutes') RETURNING id`,
      [clientId, pharmacyId, invId, medId]
    )).rows[0].id;
    await ac08Db.query(
      `INSERT INTO f04.outbox_evento(farmacia_id, reserva_id, tipo, payload, correlacion_id)
       VALUES ($1,$2,'RESERVA_CREADA',$3::jsonb,$4)`,
      [pharmacyId, reservaId, JSON.stringify({ reservationId: reservaId, state: 'PENDIENTE' }), corrId]
    );
  } finally {
    await ac08Db.end();
  }

  const pubPool = new Pool({ connectionString: `postgresql://ff_prod_publisher:${pubPass}@127.0.0.1:${pgPort}/${dbName}`, max: 2 });
  const publisher = new PublishOutbox(
    new PgOutboxRepository(pubPool),
    new HttpNotificationTransport(`http://127.0.0.1:${notifPort}/internal/v1/events`, hmacSecret, 2000),
    { now: () => new Date() },
    { batchSize: 10, leaseSeconds: 30, maxAttempts: 5, baseDelaySeconds: 1, maxDelaySeconds: 10, endpointUrl: `http://127.0.0.1:${notifPort}/internal/v1/events`, hmacSecret, timeoutMs: 2000 }
  );

  // Intento con Notificaciones caído -> debe quedar en REINTENTO (retried=1, published=0)
  const duringOutage = await publisher.run();
  assert.equal(duringOutage.published, 0);
  assert.equal(duringOutage.retried, 1);

  // Volver a levantar Notificaciones y reintentar tras 1.2s -> debe entregar (published=1)
  notif = startNode('notifications/dist/main.js', notifEnv);
  await waitForHttp(`http://127.0.0.1:${notifPort}/health`);
  await new Promise(r => setTimeout(r, 1200));
  const afterRecovery = await publisher.run();
  assert.equal(afterRecovery.published, 1);
  await pubPool.end();

  // === AC09: métricas reales existentes (Redis hits/misses, correlationId, estado outbox y entrega_local) ===
  const redisAfter = redisStats();
  const verifyDb = new Client({ connectionString: `postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/${dbName}` });
  await verifyDb.connect();
  let outboxState; let deliveredCount;
  try {
    outboxState = (await verifyDb.query(`SELECT estado_publicacion, intentos, correlacion_id FROM f04.outbox_evento WHERE reserva_id = $1`, [reservaId])).rows[0];
    deliveredCount = (await verifyDb.query(`SELECT count(*)::int AS c FROM f05.entrega_local WHERE correlacion_id = $1`, [corrId])).rows[0].c;
  } finally {
    await verifyDb.end();
  }
  assert.equal(outboxState.estado_publicacion, 'PUBLICADO');
  assert.equal(deliveredCount, 1);

  console.log('REHEARSAL_RESULT=' + JSON.stringify({
    ac02_ac03: { ...k6Summary, failoverStatus: failoverHealth.status, failoverUpstream },
    ac08: {
      duringOutage: { published: duringOutage.published, retried: duringOutage.retried },
      afterRecovery: { published: afterRecovery.published },
      outboxEstado: outboxState.estado_publicacion,
      intentos: outboxState.intentos,
      entregasLocales: deliveredCount,
    },
    ac09: {
      redisCacheHits: redisAfter.hits - redisBefore.hits,
      redisCacheMisses: redisAfter.misses - redisBefore.misses,
      sampleCorrelationId: badBody.correlationId,
      outboxCorrelationId: outboxState.correlacion_id,
      dashboardPendientePaso8: true,
    },
  }, null, 2));
} finally {
  for (const c of children) stopChild(c);
  spawnSync('docker', ['rm', '-f', nginxName, pgName, redisName], { stdio: 'ignore' });
}
