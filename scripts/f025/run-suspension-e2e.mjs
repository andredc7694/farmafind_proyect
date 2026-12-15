/**
 * Runner E2E aislado para F025-RF23 (suspensión/reactivación de farmacias).
 * Usa exclusivamente puertos 3001 (API), 5174 (Vite), su propio Redis efímero (56389)
 * y su propio PostgreSQL 18.6 efímero (55431). Nunca toca la DEMO ni farmafind_f01_test.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client, Pool } from 'pg';
import { ensureFree, launch, stop } from '../f00/process-supervisor.mjs';
import { waitForHttp } from '../f00/http-checks.mjs';
import { createLocalIdentityApp } from '../../backend/dist/identity-app.js';
import { Argon2PasswordHasher } from '../../backend/dist/modules/usuarios/infrastructure/argon2-password.js';

const root = process.cwd();
// pharmaciesTest exige el puerto nominal 55431: ver scripts/037/e2e-ports.mjs.
const withPort = (value, port) => { const url = new URL(value); url.port = String(port); return url.toString(); };
// Puertos y prefijo opcionales (spec 037); sin variables E2E_* se usan los de siempre.
const prefix = process.env.E2E_CONTAINER_PREFIX;
const pgName = `${prefix ?? 'ff-f025-susp'}-pg-${randomBytes(4).toString('hex')}`;
const redisName = `${prefix ?? 'ff-f025-susp'}-redis-${randomBytes(4).toString('hex')}`;
const pgPort = Number(process.env.E2E_PG_PORT ?? '55431');
const redisPort = Number(process.env.E2E_REDIS_PORT ?? '56389');
const apiPort = Number(process.env.E2E_API_PORT ?? '3001');
const webPort = Number(process.env.E2E_WEB_PORT ?? '5174');
// El navegador (en contenedor) siempre ve la web en 5174; el puente la lleva a `webPort`.
const browserOrigin = 'http://127.0.0.1:5174';
const dbName = `farmafind_f01_test_${randomBytes(6).toString('hex')}`;
const pgPass = `pg_${randomBytes(18).toString('hex')}`;
const authPass = `au_${randomBytes(18).toString('hex')}`;
const runtimePass = `rt_${randomBytes(18).toString('hex')}`;
const pubPass = `pb_${randomBytes(18).toString('hex')}`;
const notifPass = `nf_${randomBytes(18).toString('hex')}`;
const expPass = `ex_${randomBytes(18).toString('hex')}`;

const adminEmail = 'admin.susp.e2e@example.invalid';
const adminPassword = 'Admin-Susp-E2E-2026-Aa1!';
const ownerEmail = 'owner.susp.e2e@example.invalid';
const ownerPassword = 'Owner-Susp-E2E-2026-Aa1!';
const clientEmail = 'client.susp.e2e@example.invalid';
const clientPassword = 'Client-Susp-E2E-2026-Aa1!';
const pharmacyName = 'Farmacia Sol E2E';

const logDir = mkdtempSync(path.join(tmpdir(), 'farmafind-f025-susp-e2e-'));
const activeChildren = [];
let apiServer = null;
let apiClose = null;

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
  throw new Error('PostgreSQL efímero no respondió a tiempo');
}

async function seedFixture(adminUrl) {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    const hasher = new Argon2PasswordHasher();
    const [adminHash, ownerHash, clientHash] = await Promise.all([
      hasher.hash(adminPassword),
      hasher.hash(ownerPassword),
      hasher.hash(clientPassword),
    ]);

    const adminId = (await client.query(
      `INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at)
       VALUES ($1, $2, 'ACTIVO', now()) RETURNING id`,
      [adminEmail, adminHash]
    )).rows[0].id;
    const ownerId = (await client.query(
      `INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at)
       VALUES ($1, $2, 'ACTIVO', now()) RETURNING id`,
      [ownerEmail, ownerHash]
    )).rows[0].id;
    const clientId = (await client.query(
      `INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at)
       VALUES ($1, $2, 'ACTIVO', now()) RETURNING id`,
      [clientEmail, clientHash]
    )).rows[0].id;

    // Aprobación + rol ADMINISTRADOR_PLATAFORMA + capacidades de suspensión/reactivación
    const approvalId = randomUUID();
    await client.query(
      `INSERT INTO f01.privileged_approval(id, operation, target_usuario_id, role_code, reason,
         expires_at, integrity_hash, consumed_at, consumed_by_usuario_id)
       VALUES ($1, 'INITIAL_PLATFORM_ADMIN', $2, 'ADMINISTRADOR_PLATAFORMA', 'Bootstrap E2E F025-RF23',
         now() + interval '1 hour', repeat('a', 64), now(), $2)`,
      [approvalId, adminId]
    );
    await client.query(
      `INSERT INTO f01.platform_role_assignment(usuario_id, role_code, estado, approval_id, granted_by_usuario_id)
       VALUES ($1, 'ADMINISTRADOR_PLATAFORMA', 'ACTIVA', $2, $1)`,
      [adminId, approvalId]
    );
    for (const cap of ['F025_PHARMACY_SUSPEND', 'F025_PHARMACY_REACTIVATE']) {
      await client.query(
        `INSERT INTO f025.platform_capability_grant(actor_id, capability_code, estado, approval_id, approval_sha256, reason)
         VALUES ($1, $2, 'ACTIVA', $3, repeat('b', 64), 'Fixture E2E F025-RF23')`,
        [adminId, cap, approvalId]
      );
    }
    await client.query(
      `INSERT INTO f02.catalogo_revisor(actor_id, estado, approval_id, approval_sha256, reason)
       VALUES ($1, 'ACTIVA', $2, repeat('c', 64), 'Fixture E2E F025-RF23 plataforma')`,
      [adminId, approvalId]
    );

    // Farmacia activa + dueño + delegaciones + medicamento + inventario + 1 reserva abierta
    const pharmacyId = (await client.query(
      `INSERT INTO f01.farmacia_referencia(nombre_publico, estado) VALUES ($1, 'ACTIVA') RETURNING id`,
      [pharmacyName]
    )).rows[0].id;
    const membershipId = (await client.query(
      `INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
       VALUES ($1, $2, 'DUENO', 'ACTIVA', $1) RETURNING id`,
      [ownerId, pharmacyId]
    )).rows[0].id;
    for (const cap of ['inventory.read', 'reservation.read']) {
      await client.query(
        `INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
         VALUES ($1, $2, $3, 'ACTIVA', $4)`,
        [membershipId, pharmacyId, cap, ownerId]
      );
    }

    const medId = (await client.query(
      `INSERT INTO f02.medicamento(nombre, principio_activo, concentracion, presentacion, clasificacion, estado)
       VALUES ('paracetamol e2e', 'paracetamol', '500 mg', 'caja x 10', 'venta libre', 'ACTIVO') RETURNING id`
    )).rows[0].id;
    const invId = (await client.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at)
       VALUES ($1, $2, 1200, 10, 2, now()) RETURNING id`,
      [pharmacyId, medId]
    )).rows[0].id;
    await client.query(
      `INSERT INTO f04.reserva(usuario_id, farmacia_id, inventario_id, medicamento_id, cantidad,
         unidades_base, estado, respuesta_expira_en)
       VALUES ($1, $2, $3, $4, 2, 2, 'PENDIENTE', now() + interval '30 minutes')`,
      [clientId, pharmacyId, invId, medId]
    );
  } finally {
    await client.end();
  }
}

try {
  await ensureFree(pgPort);
  await ensureFree(redisPort);
  await ensureFree(apiPort);
  await ensureFree(webPort);

  docker(
    'run', '-d', '--rm', '--name', pgName, ...(prefix ? ['--tmpfs', '/var/lib/postgresql'] : []),
    '-e', `POSTGRES_PASSWORD=${pgPass}`,
    '-p', `127.0.0.1:${pgPort}:5432`,
    'postgres:18.6-bookworm',
    '-c', 'cluster_name=farmafind-f025-test'
  );
  docker(
    'run', '-d', '--rm', '--name', redisName, ...(prefix ? ['--tmpfs', '/data'] : []),
    '-p', `127.0.0.1:${redisPort}:6379`,
    'redis:7-alpine'
  );

  const superPostgresUrl = `postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/postgres`;
  await waitForPg(superPostgresUrl);

  const superClient = new Client({ connectionString: superPostgresUrl });
  await superClient.connect();
  try {
    await superClient.query(`CREATE DATABASE ${dbName}`);
    await superClient.query(`COMMENT ON DATABASE ${dbName} IS 'FarmaFind F07 TEST efimera'`);
  } finally {
    await superClient.end();
  }

  const adminDbUrl = `postgresql://postgres:${pgPass}@127.0.0.1:${pgPort}/${dbName}`;
  const migResult = spawnSync(
    process.execPath,
    ['scripts/db/migrate-all.mjs', '--env=test', '--provision-roles'],
    {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        DATABASE_MIGRATE_URL: adminDbUrl,
        FF_ROLE_RUNTIME_USER: 'ff_app_runtime',
        FF_ROLE_RUNTIME_PASSWORD: runtimePass,
        FF_ROLE_AUTH_USER: 'ff_app_auth',
        FF_ROLE_AUTH_PASSWORD: authPass,
        FF_ROLE_PUBLISHER_USER: 'ff_app_publisher',
        FF_ROLE_PUBLISHER_PASSWORD: pubPass,
        FF_ROLE_NOTIFIER_USER: 'ff_app_notifier',
        FF_ROLE_NOTIFIER_PASSWORD: notifPass,
        FF_ROLE_EXPIRATION_USER: 'ff_app_expiration',
        FF_ROLE_EXPIRATION_PASSWORD: expPass,
      },
    }
  );
  if (migResult.status !== 0) {
    throw new Error(`migrate-all falló con código ${migResult.status}`);
  }

  await seedFixture(adminDbUrl);

  const authUrl = `postgresql://ff_app_auth:${authPass}@127.0.0.1:${pgPort}/${dbName}`;
  const runtimeUrl = `postgresql://ff_app_runtime:${runtimePass}@127.0.0.1:${pgPort}/${dbName}`;
  const localApp = await createLocalIdentityApp(
    {
      authDatabaseUrl: withPort(authUrl, 55431),
      tenantDatabaseUrl: withPort(runtimeUrl, 55431),
      allowedOrigin: browserOrigin,
      csrfKey: randomBytes(32),
      abuseKey: randomBytes(32),
      mfaKey: randomBytes(32),
      cookieSecure: false,
      pharmaciesTest: true,
      geolocationTest: true,
      search: {
        redisUrl: `redis://127.0.0.1:${redisPort}`,
        cacheTtlSeconds: 30,
        cacheTimeoutMs: 500,
        candidateLimit: 200,
      },
    },
    url => new Pool({ connectionString: withPort(url, pgPort) })
  );
  apiClose = localApp.close;
  apiServer = await new Promise((resolveListen, rejectListen) => {
    const srv = localApp.app.listen(apiPort, '127.0.0.1', () => resolveListen(srv));
    srv.once('error', rejectListen);
  });

  const webChild = launch({
    id: 'f025-susp-web',
    args: [
      path.join(root, 'node_modules/vite/bin/vite.js'),
      'frontend',
      '--config',
      path.join(root, 'frontend/vite.config.js'),
      '--host',
      '127.0.0.1',
      '--port',
      String(webPort),
      '--strictPort',
    ],
    env: {
      FARMAFIND_DEV_WEB_PORT: String(webPort),
      FARMAFIND_DEV_API_PORT: String(apiPort),
      VITE_APP_MODE: 'bootstrap',
    },
    logDir,
  });
  activeChildren.push(webChild);
  await waitForHttp(`http://127.0.0.1:${webPort}/identity`, webChild, 60000);

  const pwChild = spawn(
    'docker',
    [
      'run', '--rm', ...(prefix ? ['--name', `${prefix}-pw`] : []),
      '--add-host=host.docker.internal:host-gateway',
      '-e', `E2E_HOST_WEB_PORT=${webPort}`,
      '-e', 'F025_SUSP_E2E_CONTAINER=1',
      '-e', `F025_SUSP_ADMIN_EMAIL=${adminEmail}`,
      '-e', `F025_SUSP_ADMIN_PASSWORD=${adminPassword}`,
      '-e', `F025_SUSP_OWNER_EMAIL=${ownerEmail}`,
      '-e', `F025_SUSP_OWNER_PASSWORD=${ownerPassword}`,
      '-e', `F025_SUSP_PHARMACY_NAME=${pharmacyName}`,
      '--mount', `type=bind,source=${root},target=/work,readonly`,
      '--mount', `type=bind,source=${realpathSync(path.join(root, 'node_modules'))},target=/work/node_modules,readonly`,
      '-w', '/work',
      'mcr.microsoft.com/playwright:v1.65.0-noble',
      'node', 'scripts/f025/run-suspension-e2e-container.mjs',
    ],
    { cwd: root, stdio: 'inherit', shell: false }
  );
  process.exitCode = await new Promise((resolveExit, rejectExit) => {
    pwChild.once('error', rejectExit);
    pwChild.once('exit', code => resolveExit(code ?? 1));
  });
} finally {
  for (const child of activeChildren.reverse()) await stop(child);
  if (apiServer) await new Promise(r => apiServer.close(r));
  if (apiClose) await apiClose().catch(() => {});
  spawnSync('docker', ['rm', '-f', pgName], { stdio: 'ignore' });
  spawnSync('docker', ['rm', '-f', redisName], { stdio: 'ignore' });
  rmSync(logDir, { recursive: true, force: true });
}
