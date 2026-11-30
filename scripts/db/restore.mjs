/**
 * Spec 029 (F09.0 — D-07 = A): Restauración local cifrada + verificación de conteos y Gate 6.
 * Solo local (nada de S3 ni AWS). Nunca toca la DEMO ni farmafind_f01_test.
 *
 * Uso:
 *   npm run db:restore -- --file=<ruta.dump.enc> [--update-env-target] [--dry-run]
 *
 * Variables de entorno:
 *   DATABASE_RESTORE_URL (o PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, PGSSLMODE)
 *   FF_BACKUP_ENCRYPTION_KEY (64 dígitos hexadecimales = 32 bytes AES-256-GCM)
 *   PG_RESTORE_BIN (opcional, por defecto 'pg_restore')
 *   FF_PG_DOCKER_CONTAINER (opcional: ejecuta pg_restore dentro de un contenedor Docker local)
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptBuffer, parseEncryptionKey, sha256Buffer } from './backup.mjs';
import { REPO_ROOT, collectProtectedDatabases, resolveConnectionConfig } from './migrate-all.mjs';

const __filename = fileURLToPath(import.meta.url);

export const VERIFIED_TABLES = Object.freeze([
  'f01.usuario',
  'f01.farmacia_referencia',
  'f01.usuario_farmacia',
  'f02.medicamento',
  'f02.inventario',
  'f04.reserva',
  'f025.solicitud',
  'f025.farmacia_perfil',
]);

export function parseRestoreArgs(argv) {
  let file = null;
  let updateEnvTarget = false;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--update-env-target') {
      updateEnvTarget = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--file=')) {
      file = arg.slice('--file='.length).trim();
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }
  if (!file) {
    throw new Error('Debe indicar --file=<ruta.dump.enc>');
  }
  return { file: path.resolve(file), updateEnvTarget, dryRun };
}

function resolveRestoreConnection(env) {
  if (env.DATABASE_RESTORE_URL?.trim()) {
    const parsed = new URL(env.DATABASE_RESTORE_URL.trim());
    return {
      pgConfig: { connectionString: env.DATABASE_RESTORE_URL.trim() },
      host: parsed.hostname,
      port: Number(parsed.port || 5432),
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password || ''),
    };
  }
  const conn = resolveConnectionConfig(env);
  return {
    pgConfig: conn.pgConfig,
    host: conn.host,
    port: conn.port,
    database: conn.database,
    user: conn.user,
    password: env.PGPASSWORD ?? '',
  };
}

function runPgRestore(rawBuffer, conn, env) {
  const dockerContainer = env.FF_PG_DOCKER_CONTAINER?.trim();
  const baseArgs = [
    '--exit-on-error',
    '--single-transaction',
    '--no-password',
    '--username', conn.user,
    '--dbname', conn.database,
  ];

  if (dockerContainer) {
    const args = ['exec', '-i', '-e', `PGPASSWORD=${conn.password}`, dockerContainer, 'pg_restore', ...baseArgs];
    const res = spawnSync('docker', args, { input: rawBuffer, maxBuffer: 64 * 1024 * 1024 });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(`pg_restore en Docker falló (exit=${res.status}): ${res.stderr?.toString('utf8') || ''}`);
    }
    return;
  }

  const bin = env.PG_RESTORE_BIN?.trim() || 'pg_restore';
  const tempPath = path.join(tmpdir(), `ff-restore-${Date.now()}.dump`);
  writeFileSync(tempPath, rawBuffer, { mode: 0o600 });
  try {
    const childEnv = { ...process.env, PGPASSWORD: conn.password };
    if (env.PGSSLMODE) childEnv.PGSSLMODE = env.PGSSLMODE;
    const res = spawnSync(
      bin,
      ['--host', conn.host, '--port', String(conn.port), ...baseArgs, tempPath],
      { env: childEnv, maxBuffer: 64 * 1024 * 1024 }
    );
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(`pg_restore falló (exit=${res.status}): ${res.stderr?.toString('utf8') || ''}`);
    }
  } finally {
    if (existsSync(tempPath)) rmSync(tempPath, { force: true });
  }
}

export async function runRestore({
  args,
  env = process.env,
  protectedRoots = [REPO_ROOT],
  restoreFn = runPgRestore,
  connect,
  log = console.log,
}) {
  const conn = resolveRestoreConnection(env);
  const protectedDbs = collectProtectedDatabases(protectedRoots);
  if (protectedDbs.has(conn.database)) {
    throw new Error(`Guardia de seguridad: prohibido restaurar sobre la base protegida "${conn.database}"`);
  }
  if (!existsSync(args.file)) {
    throw new Error(`Archivo de respaldo no encontrado: ${args.file}`);
  }
  const manifestPath = args.file.replace(/\.dump\.enc$/, '.manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Falta el manifiesto de integridad: ${manifestPath}`);
  }

  const key = parseEncryptionKey(env);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const encBuffer = readFileSync(args.file);
  const actualEncSha = sha256Buffer(encBuffer);
  if (actualEncSha !== manifest.encryptedSha256) {
    throw new Error(`Integridad de archivo cifrado fallida: esperado ${manifest.encryptedSha256}, actual ${actualEncSha}`);
  }

  const rawBuffer = decryptBuffer(encBuffer, key);
  const actualRawSha = sha256Buffer(rawBuffer);
  if (actualRawSha !== manifest.rawSha256) {
    throw new Error(`Integridad de respaldo descifrado fallida: esperado ${manifest.rawSha256}, actual ${actualRawSha}`);
  }

  if (args.dryRun) {
    log(
      `[RESTORE DRY-RUN] integridad OK · origen=${manifest.database} · destino=${conn.database} · ` +
      `rawSha256=${actualRawSha.slice(0, 12)}...`
    );
    return { dryRun: true, verified: true, counts: null, gate6Violations: null };
  }

  restoreFn(rawBuffer, conn, env);

  const client = await connect(conn.pgConfig);
  try {
    if (args.updateEnvTarget) {
      await client.query(
        'UPDATE f025.entorno_autorizado SET db_nombre_esperado = current_database(), actualizado_en = now() WHERE id = true'
      );
    }

    const counts = {};
    for (const table of VERIFIED_TABLES) {
      const reg = await client.query('SELECT to_regclass($1) AS rel', [table]);
      counts[table] = reg.rows[0]?.rel
        ? Number((await client.query(`SELECT count(*)::int AS c FROM ${table}`)).rows[0].c)
        : null;
    }

    const violations = await client.query(`
      SELECT n.nspname || '.' || p.proname AS fn
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_roles r ON r.oid = p.proowner
      WHERE n.nspname IN ('f01','f02','f03','f04','f05','f07','f025')
        AND p.prosecdef
        AND (r.rolsuper OR r.rolbypassrls OR r.rolcanlogin OR p.proconfig IS NULL
             OR has_function_privilege('public', p.oid, 'EXECUTE'))
    `);
    if (violations.rows.length > 0) {
      throw new Error(`Verificación Gate 6 post-restauración fallida: ${JSON.stringify(violations.rows)}`);
    }

    log(`[RESTORE OK] destino=${conn.database} · gate6Violations=0 · conteos=${JSON.stringify(counts)}`);
    return { dryRun: false, verified: true, counts, gate6Violations: 0 };
  } finally {
    await client.end();
  }
}

async function defaultConnect(pgConfig) {
  const require = createRequire(path.join(REPO_ROOT, 'package.json'));
  const { Client } = require('pg');
  const client = new Client(pgConfig);
  await client.connect();
  return client;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const args = parseRestoreArgs(process.argv.slice(2));
    await runRestore({ args, env: process.env, connect: defaultConnect });
  } catch (error) {
    console.error(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
