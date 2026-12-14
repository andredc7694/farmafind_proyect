/**
 * Spec 037 — E2E previas al despliegue en un entorno desechable y aislado.
 * PostgreSQL 55442, Redis 16390, API 3011, web 5184 y navegador en contenedor; nombres `ff-e2e-037-*`, sin volúmenes.
 * Contraseñas generadas al vuelo en `.cache/` de este mismo árbol; se borran al terminar cada suite.
 * Uso: npm run build --workspace @farmafind/backend && node scripts/037/run-e2e.mjs [suite...]
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';
import { ensureFree, launch, stop } from '../f00/process-supervisor.mjs';
import { waitForHttp } from '../f00/http-checks.mjs';

const root = process.cwd();
const PREFIX = 'ff-e2e-037';
const PG_PORT = 55442, REDIS_PORT = 16390, API_PORT = 3011, WEB_PORT = 5184;
const IMAGE = 'mcr.microsoft.com/playwright:v1.65.0-noble';
const cache = path.join(root, '.cache');
const logDir = path.join(cache, 'e2e-logs');
const resultsDir = path.join(cache, 'e2e-results');
const privateDirs = ['f01-docker', 'f02-fixture', 'f011-demo', 'f081-demo'].map(name => path.join(cache, name));
const ports = { E2E_PG_PORT: String(PG_PORT), E2E_API_PORT: String(API_PORT) };

const docker = (args, options = {}) => spawnSync('docker', args, { encoding: 'utf8', ...options });
function dockerOk(...args) {
  const result = docker(args);
  if (result.status !== 0) throw new Error(`docker ${args[0]} falló: ${result.stderr}`);
  return result.stdout.trim();
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const readState = name => JSON.parse(readFileSync(path.join(cache, name, 'state.local.json'), 'utf8'));
const account = (prefix, value) => ({ [`${prefix}_EMAIL`]: value.email, [`${prefix}_PASSWORD`]: value.password });

async function withDatabase(url, work) {
  const real = new URL(url); real.port = String(PG_PORT);
  const client = new Client({ connectionString: real.toString() }); await client.connect();
  try { return await work(client); } finally { await client.end(); }
}
function adminUrl(database) {
  const url = new URL(`postgresql://127.0.0.1:${PG_PORT}/${database}`);
  url.username = 'f01_migrator';
  url.password = readFileSync(path.join(cache, 'f01-docker/postgres-password.txt'), 'utf8').trim();
  return url.toString();
}

const f081Env = state => ({
  F081_ALFA_ID: state.pharmacies.alfa, F081_BETA_ID: state.pharmacies.beta, F081_MED_ID: state.meds.paracetamol,
  ...account('F081_OWNER', state.accounts.duenoAlfa), ...account('F081_OWNER_B', state.accounts.duenoBeta),
  ...account('F081_WORKER', state.accounts.trabajador), ...account('F081_REVIEWER', state.accounts.revisor),
  ...account('F081_CLIENT', state.accounts.cliente),
});

/** «producto ficticio 10 mg tabletas»: el producto que buscan f021 y f041. Campos vacíos como los crea una importación. */
async function seedFictitious(state, pharmacies, quantity) {
  return withDatabase(adminUrl(state.database), async db => {
    const med = (await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,forma_farmaceutica,clasificacion,laboratorio,marca)
      VALUES('producto ficticio','principio ficticio tres','10 mg','tabletas','tableta','venta libre','','') RETURNING id`)).rows[0].id;
    for (const key of pharmacies) await db.query(`INSERT INTO f02.inventario(farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,ultima_revision_at)
      VALUES($1,$2,1200,$3,now())`, [state.pharmacies[key], med, quantity]);
    return med;
  });
}

const harnessSuites = {
  'f081-experience': { harness: 'f081', spec: 'frontend/e2e/f081-experience.spec.js', env: f081Env },
  a11y: { harness: 'f081', spec: 'frontend/e2e/a11y.spec.js', env: f081Env },
  'integrated-flow': { harness: 'f081', spec: 'frontend/e2e/integrated-flow.spec.js', env: f081Env },
  'f011-identity': { harness: 'f011', spec: 'frontend/e2e/f011-identity.spec.js', env: state => ({
    ...account('F011_OWNER', state.accounts.duenoAlfa), ...account('F011_OWNER_B', state.accounts.duenoBeta),
    ...account('F011_CLIENT', state.accounts.cliente), ...account('F011_ADMIN', state.accounts.admin),
    F011_MAILBOX_DIR: '/work/.cache/f011-demo/mailbox' }) },
  // Usa el fixture F08.1: reservar necesita la búsqueda pública (opciones de venta), que el arnés F04.1 no configura.
  'f041-reservations': { harness: 'f081', spec: 'frontend/e2e/f041-reservations.spec.js',
    async seed(state) { state.medication = await seedFictitious(state, ['alfa', 'beta'], 200); },
    env: state => ({ F041_ALFA_ID: state.pharmacies.alfa, F041_BETA_ID: state.pharmacies.beta, F041_MEDICATION_ID: state.medication,
      ...account('F041_OWNER', state.accounts.duenoAlfa), ...account('F041_OWNER_B', state.accounts.duenoBeta),
      ...account('F041_CLIENT', state.accounts.cliente), ...account('F041_CLIENT2', state.accounts.cliente2) }) },
  'f021-import': { harness: 'f081', spec: 'frontend/e2e/f021-import.spec.js',
    async seed(state) { await seedFictitious(state, ['alfa'], 5); },
    env: state => ({ F02_DEMO_OWNER_EMAIL: state.accounts.duenoAlfa.email, F02_DEMO_OWNER_PASSWORD: state.accounts.duenoAlfa.password }) },
  'f022-catalog': { harness: 'f081', spec: 'frontend/e2e/f022-catalog.spec.js', mfa: true,
    async seed(state) {
      await withDatabase(adminUrl(state.database), async db => {
        const actor = state.accounts.cliente2.id; const approval = randomUUID();
        await db.query(`INSERT INTO f01.privileged_approval(id,operation,target_usuario_id,role_code,reason,expires_at,integrity_hash)
          VALUES($1,'INITIAL_PLATFORM_ADMIN',$2,'ADMINISTRADOR_PLATAFORMA','Fixture E2E spec 037',now()+interval '1 hour',repeat('a',64))`, [approval, actor]);
        await db.query(`INSERT INTO f01.platform_role_assignment(usuario_id,role_code,approval_id) VALUES($1,'ADMINISTRADOR_PLATAFORMA',$2)`, [actor, approval]);
        await db.query(`INSERT INTO f02.catalogo_revisor(actor_id,estado,approval_id,approval_sha256,reason)
          VALUES($1,'ACTIVA',$2,repeat('c',64),'Fixture E2E spec 037')`, [actor, approval]);
      });
    },
    env: state => ({ ...account('F022_OWNER', state.accounts.duenoAlfa), ...account('F022_REV', state.accounts.cliente2) }) },
  'inventory-layout-037': { harness: 'f081', spec: 'frontend/tests/inventory/inventory-layout-037.spec.js', webPort: 5174,
    async seed(state) {
      await withDatabase(adminUrl(state.database), async db => {
        await db.query('UPDATE f01.farmacia_referencia SET nombre_publico=$2 WHERE id=$1', [state.pharmacies.alfa, 'Botica San Martín Huamanga']);
        // «Mi farmacia» muestra el horario solo con el permiso de perfil.
        await db.query(`INSERT INTO f01.delegacion(membresia_id,farmacia_id,capacidad,granted_by_usuario_id)
          SELECT m.id,m.farmacia_id,c.capacidad,m.usuario_id FROM f01.usuario_farmacia m,
            (VALUES('pharmacy.profile.read'),('pharmacy.profile.write')) c(capacidad)
          WHERE m.usuario_id=$1 AND m.farmacia_id=$2`, [state.accounts.duenoAlfa.id, state.pharmacies.alfa]);
      });
    },
    env: state => account('F037_OWNER', state.accounts.duenoAlfa) },
};
const ownRunners = { 'fractional-sale': 'scripts/f02/run-fractional-e2e.mjs', 'f025-suspension': 'scripts/f025/run-suspension-e2e.mjs' };

async function startDatabaseAndRedis() {
  const password = randomBytes(32).toString('hex');
  const redisPassword = randomBytes(32).toString('hex');
  const database = `farmafind_f01_test_${randomBytes(6).toString('hex')}`;
  dockerOk('run', '-d', '--rm', '--name', `${PREFIX}-pg`, '--tmpfs', '/var/lib/postgresql',
    '-e', 'POSTGRES_USER=f01_migrator', '-e', `POSTGRES_PASSWORD=${password}`, '-e', `POSTGRES_DB=${database}`,
    '-p', `127.0.0.1:${PG_PORT}:5432`, 'postgres:18.6-bookworm', '-c', 'cluster_name=farmafind-f025-test');
  dockerOk('run', '-d', '--rm', '--name', `${PREFIX}-redis`, '--tmpfs', '/data', '-p', `127.0.0.1:${REDIS_PORT}:6379`,
    'redis:7-alpine', 'redis-server', '--requirepass', redisPassword);
  for (const dir of ['f01-docker', 'f02-fixture']) mkdirSync(path.join(cache, dir), { recursive: true });
  writeFileSync(path.join(cache, 'f01-docker/postgres-password.txt'), password, { mode: 0o600 });
  writeFileSync(path.join(cache, 'f02-fixture/state.local.json'), JSON.stringify({ kind: 'F02_FIX01_TEST_ONLY', database }), { mode: 0o600 });
  for (let attempt = 0; ; attempt++) {
    try { await withDatabase(adminUrl(database), db => db.query(`COMMENT ON DATABASE "${database}" IS 'FarmaFind F07 TEST efimera'`)); break; }
    catch (error) { if (attempt > 80) throw error; await sleep(500); }
  }
  return `redis://:${redisPassword}@127.0.0.1:${REDIS_PORT}/0`;
}

async function runHarnessSuite(name, suite) {
  const containerWebPort = suite.webPort ?? 5173;
  const children = [];
  try {
    const redisUrl = await startDatabaseAndRedis();
    const env = { ...ports, E2E_REDIS_URL: redisUrl, E2E_WEB_ORIGIN: `http://127.0.0.1:${containerWebPort}`,
      ...(suite.mfa ? { E2E_MFA_KEY_HEX: randomBytes(32).toString('hex') } : {}) };
    const harness = `scripts/${suite.harness}/harness.mjs`;
    const prepared = spawnSync(process.execPath, [harness, 'prepare'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
    assert.equal(prepared.status, 0, 'el arnés no preparó los datos');
    const state = readState(`${suite.harness}-demo`);
    await suite.seed?.(state);

    const api = launch({ id: 'api', args: [path.join(root, harness), 'serve'], env, logDir });
    children.push(api); await waitForHttp(`http://127.0.0.1:${API_PORT}/health`, api, 60000);
    const web = launch({ id: 'web', args: [path.join(root, 'node_modules/vite/bin/vite.js'), path.join(root, 'frontend'),
      '--config', path.join(root, 'frontend/vite.config.js'), '--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort'],
    env: { FARMAFIND_DEV_WEB_PORT: String(WEB_PORT), FARMAFIND_DEV_API_PORT: String(API_PORT), VITE_APP_MODE: 'bootstrap' }, logDir });
    children.push(web); await waitForHttp(`http://127.0.0.1:${WEB_PORT}/`, web, 60000);

    const values = { E2E_037_CONTAINER: '1', E2E_SPEC: suite.spec, E2E_CONTAINER_WEB_PORT: String(containerWebPort),
      E2E_HOST_WEB_PORT: String(WEB_PORT), E2E_BASE_URL: `http://127.0.0.1:${containerWebPort}`,
      E2E_GREP: process.env.E2E_GREP ?? '', ...suite.env(state) };
    for (const value of Object.values(values)) assert(typeof value === 'string' && !/[\r\n]/.test(value), 'valor privado inválido');
    const envFile = path.join(cache, `${suite.harness}-demo/e2e.env`);
    writeFileSync(envFile, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n'), { mode: 0o600 });
    const output = path.join(resultsDir, name); mkdirSync(output, { recursive: true });
    const result = docker(['run', '--rm', '--name', `${PREFIX}-pw`, '--add-host=host.docker.internal:host-gateway', '--env-file', envFile,
      '--mount', `type=bind,source=${root},target=/work,readonly`, '--mount', `type=bind,source=${output},target=/results`,
      '-w', '/work', IMAGE, 'node', 'scripts/037/browser-container.mjs'], { stdio: 'inherit' });
    return result.status ?? 1;
  } finally {
    for (const child of children.reverse()) await stop(child);
  }
}

function cleanup() {
  for (const name of ['pw', 'pg', 'redis']) docker(['rm', '-f', '-v', `${PREFIX}-${name}`], { stdio: 'ignore' });
  for (const dir of privateDirs) rmSync(dir, { recursive: true, force: true });
}

const all = [...Object.keys(harnessSuites), ...Object.keys(ownRunners)];
const selected = process.argv.slice(2).length ? process.argv.slice(2) : all;
for (const name of selected) assert(all.includes(name), `suite desconocida: ${name} (${all.join(', ')})`);
const existing = dockerOk('ps', '-a', '--filter', `name=${PREFIX}`, '--format', '{{.Names}}');
assert.equal(existing, '', `ya existen contenedores ${PREFIX}: ${existing}`);
mkdirSync(logDir, { recursive: true }); mkdirSync(resultsDir, { recursive: true });
const summary = [];
for (const name of selected) {
  console.log(`\n===== E2E ${name} =====`);
  let status = 1;
  try {
    for (const port of [PG_PORT, REDIS_PORT, API_PORT, WEB_PORT]) await ensureFree(port);
    if (ownRunners[name]) {
      status = spawnSync(process.execPath, [ownRunners[name]], { cwd: root, stdio: 'inherit',
        env: { ...process.env, ...ports, E2E_REDIS_PORT: String(REDIS_PORT), E2E_WEB_PORT: String(WEB_PORT), E2E_CONTAINER_PREFIX: PREFIX } }).status ?? 1;
    } else status = await runHarnessSuite(name, harnessSuites[name]);
  } catch (error) {
    console.error(`[entorno] ${name}: ${error.message}`);
  } finally { cleanup(); }
  summary.push(`${name}: ${status === 0 ? 'OK' : 'FALLA'}`);
}
console.log(`\nRESUMEN E2E\n${summary.join('\n')}`);
process.exitCode = summary.every(line => line.endsWith('OK')) ? 0 : 1;
