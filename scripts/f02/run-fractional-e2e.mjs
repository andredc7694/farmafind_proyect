/**
 * Runner E2E aislado para Spec 036c (venta por envase, fracción y unidad).
 * Usa exclusivamente puertos 3001 (API), 5174 (Vite), su propio Redis efímero (16389)
 * y su propio PostgreSQL 18.6 efímero (55432). Nunca toca la DEMO (3000/5173), 56379 ni farmafind_f01_test.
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
// Puertos y prefijo opcionales (spec 037); sin variables E2E_* se usan los de siempre.
const prefix = process.env.E2E_CONTAINER_PREFIX;
const pgName = `${prefix ?? 'ff-036c-e2e'}-pg-${randomBytes(4).toString('hex')}`;
const redisName = `${prefix ?? 'ff-036c-e2e'}-redis-${randomBytes(4).toString('hex')}`;
const pgPort = Number(process.env.E2E_PG_PORT ?? '55432');
const redisPort = Number(process.env.E2E_REDIS_PORT ?? '16389');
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

const ownerEmail = 'owner.036c.e2e@example.invalid';
const ownerPassword = 'Owner-036c-E2E-2026-Aa1!';
const clientEmail = 'client.036c.e2e@example.invalid';
const clientPassword = 'Client-036c-E2E-2026-Aa1!';

const logDir = mkdtempSync(path.join(tmpdir(), 'farmafind-036c-e2e-'));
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
    const [ownerHash, clientHash] = await Promise.all([
      hasher.hash(ownerPassword),
      hasher.hash(clientPassword),
    ]);
    const ownerId = (await client.query(
      `INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at)
       VALUES ($1, $2, 'ACTIVO', now()) RETURNING id`,
      [ownerEmail, ownerHash],
    )).rows[0].id;
    await client.query(
      `INSERT INTO f01.usuario(email_canonico, password_hash, estado, email_verificado_at)
       VALUES ($1, $2, 'ACTIVO', now())`,
      [clientEmail, clientHash],
    );

    const pharmacyId = randomUUID();
    await client.query(
      `INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES ($1, 'Botica Fraccionada E2E', 'ACTIVA')`,
      [pharmacyId],
    );
    await client.query(
      `INSERT INTO f03.farmacia_publica(farmacia_id, direccion_texto, latitud, longitud)
       VALUES ($1, 'Jr. 28 de Julio 250, Ayacucho', -13.1631, -74.2236)`,
      [pharmacyId],
    );
    const mId = (await client.query(
      `INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
       VALUES ($1, $2, 'DUENO', 'ACTIVA', $1) RETURNING id`,
      [ownerId, pharmacyId],
    )).rows[0].id;
    const caps = [
      'inventory.read', 'inventory.write', 'inventory.history', 'inventory.import.preview', 'inventory.import.confirm',
      'reservation.read', 'reservation.accept', 'reservation.deliver', 'reservation.settings',
    ];
    for (const cap of caps) {
      await client.query(
        `INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
         VALUES ($1, $2, $3, 'ACTIVA', $4)`,
        [mId, pharmacyId, cap, ownerId],
      );
    }

    const medId = randomUUID();
    await client.query(
      `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado)
       VALUES ($1, 'paracetamol', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'venta libre', 'genfar', '', 'ACTIVO')`,
      [medId],
    );
    // 23 cajas x 100 + 7 tabletas sueltas = 2307 unidades base; caja S/ 40.00, blíster x 10 S/ 5.00, unidad S/ 1.50 (bajo mínimo S/ 2.50)
    await client.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at)
       VALUES ($1, $2, 4000, 100, 10, 500, 150, 2307, 0, now())`,
      [pharmacyId, medId],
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
    '-c', 'cluster_name=farmafind-f025-test',
  );
  docker(
    'run', '-d', '--rm', '--name', redisName, ...(prefix ? ['--tmpfs', '/data'] : []),
    '-p', `127.0.0.1:${redisPort}:6379`,
    'redis:7-alpine',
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
    },
  );
  if (migResult.status !== 0) throw new Error(`migrate-all falló con código ${migResult.status}`);

  await seedFixture(adminDbUrl);

  const authUrl = `postgresql://ff_app_auth:${authPass}@127.0.0.1:${pgPort}/${dbName}`;
  const runtimeUrl = `postgresql://ff_app_runtime:${runtimePass}@127.0.0.1:${pgPort}/${dbName}`;
  const localApp = await createLocalIdentityApp(
    {
      authDatabaseUrl: authUrl,
      tenantDatabaseUrl: runtimeUrl,
      allowedOrigin: browserOrigin,
      csrfKey: randomBytes(32),
      abuseKey: randomBytes(32),
      mfaKey: randomBytes(32),
      cookieSecure: false,
      geolocationTest: true,
      search: {
        redisUrl: `redis://127.0.0.1:${redisPort}`,
        cacheTtlSeconds: 30,
        cacheTimeoutMs: 500,
        candidateLimit: 200,
      },
      reservations: {
        pendingMinutes: 20,
        expirationBatchSize: 50,
        expirationIntervalMs: 60_000,
      },
    },
    url => new Pool({ connectionString: url }),
  );
  apiClose = localApp.close;
  apiServer = await new Promise((resolveListen, rejectListen) => {
    const srv = localApp.app.listen(apiPort, '127.0.0.1', () => resolveListen(srv));
    srv.once('error', rejectListen);
  });

  const webChild = launch({
    id: 'f036c-e2e-web',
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
      '-e', 'F036_E2E_CONTAINER=1',
      '-e', `F036_OWNER_EMAIL=${ownerEmail}`,
      '-e', `F036_OWNER_PASSWORD=${ownerPassword}`,
      '-e', `F036_CLIENT_EMAIL=${clientEmail}`,
      '-e', `F036_CLIENT_PASSWORD=${clientPassword}`,
      '--mount', `type=bind,source=${root},target=/work,readonly`,
      '--mount', `type=bind,source=${realpathSync(path.join(root, 'node_modules'))},target=/work/node_modules,readonly`,
      '-w', '/work',
      'mcr.microsoft.com/playwright:v1.65.0-noble',
      'node', 'scripts/f02/run-fractional-e2e-container.mjs',
    ],
    { cwd: root, stdio: 'inherit', shell: false },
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

