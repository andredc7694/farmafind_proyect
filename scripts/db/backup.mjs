/**
 * Spec 029 (F09.0 — D-07 = A): Respaldo lógico local cifrado (pg_dump -Fc + AES-256-GCM + retención 7+4+3).
 * Solo almacenamiento local (nada de S3 ni AWS; el almacenamiento fuera del servidor se decide en el paso 8).
 *
 * Uso:
 *   npm run db:backup -- [--tier=daily|weekly|monthly] [--out-dir=<ruta>] [--dry-run]
 *
 * Variables de entorno:
 *   DATABASE_BACKUP_URL (o PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, PGSSLMODE)
 *   FF_BACKUP_ENCRYPTION_KEY (64 dígitos hexadecimales = 32 bytes AES-256-GCM; nunca en archivos ni logs)
 *   FF_BACKUP_DIR (directorio local de salida si no se pasa --out-dir)
 *   PG_DUMP_BIN (opcional, por defecto 'pg_dump')
 *   FF_PG_DOCKER_CONTAINER (opcional: ejecuta pg_dump dentro de un contenedor Docker local)
 */
import { spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, collectProtectedDatabases, resolveConnectionConfig } from './migrate-all.mjs';

const __filename = fileURLToPath(import.meta.url);

export const RETENTION_LIMITS = Object.freeze({
  daily: 7,
  weekly: 4,
  monthly: 3,
});

export function parseBackupArgs(argv, env = process.env) {
  let dryRun = false;
  let tier = 'daily';
  let outDir = env.FF_BACKUP_DIR?.trim() || path.join(REPO_ROOT, '.cache/db-backups');

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--tier=')) {
      tier = arg.slice('--tier='.length).trim().toLowerCase();
    } else if (arg.startsWith('--out-dir=')) {
      outDir = arg.slice('--out-dir='.length).trim();
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }
  if (!Object.hasOwn(RETENTION_LIMITS, tier)) {
    throw new Error(`Tier inválido "${tier}" (use daily, weekly o monthly)`);
  }
  if (!outDir) {
    throw new Error('Defina --out-dir o FF_BACKUP_DIR');
  }
  return { dryRun, tier, outDir: path.resolve(outDir) };
}

export function parseEncryptionKey(env = process.env) {
  const hex = env.FF_BACKUP_ENCRYPTION_KEY?.trim();
  if (!hex || !/^[a-f0-9]{64}$/i.test(hex)) {
    throw new Error('FF_BACKUP_ENCRYPTION_KEY debe ser una clave hexadecimal de 64 caracteres (32 bytes)');
  }
  return Buffer.from(hex, 'hex');
}

export function encryptBuffer(plaintext, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

export function decryptBuffer(payload, key) {
  if (!Buffer.isBuffer(payload) || payload.length < 28) {
    throw new Error('Archivo cifrado inválido o truncado');
  }
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

export function pruneBackups(outDir, limits = RETENTION_LIMITS) {
  if (!existsSync(outDir)) return [];
  const files = readdirSync(outDir).filter(name => name.endsWith('.dump.enc'));
  const byTier = { daily: [], weekly: [], monthly: [] };

  for (const file of files) {
    const match = file.match(/_(daily|weekly|monthly)_(\d{8}T\d{6}Z)\.dump\.enc$/);
    if (!match) continue;
    byTier[match[1]].push({ file, stamp: match[2] });
  }

  const removed = [];
  for (const [tier, entries] of Object.entries(byTier)) {
    const maxKeep = limits[tier];
    entries.sort((a, b) => b.stamp.localeCompare(a.stamp));
    for (const stale of entries.slice(maxKeep)) {
      const encPath = path.join(outDir, stale.file);
      const manifestPath = encPath.replace(/\.dump\.enc$/, '.manifest.json');
      if (existsSync(encPath)) unlinkSync(encPath);
      if (existsSync(manifestPath)) unlinkSync(manifestPath);
      removed.push(stale.file);
    }
  }
  return removed;
}

function resolveBackupConnection(env) {
  if (env.DATABASE_BACKUP_URL?.trim()) {
    const parsed = new URL(env.DATABASE_BACKUP_URL.trim());
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 5432),
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password || ''),
    };
  }
  const conn = resolveConnectionConfig(env);
  return {
    host: conn.host,
    port: conn.port,
    database: conn.database,
    user: conn.user,
    password: env.PGPASSWORD ?? '',
  };
}

function runPgDump(conn, env) {
  const dockerContainer = env.FF_PG_DOCKER_CONTAINER?.trim();
  const baseArgs = [
    '--format=custom',
    '--compress=9',
    '--lock-wait-timeout=30000',
    '--no-password',
    '--username', conn.user,
    '--dbname', conn.database,
  ];

  if (dockerContainer) {
    const args = ['exec', '-i', '-e', `PGPASSWORD=${conn.password}`, dockerContainer, 'pg_dump', ...baseArgs];
    const res = spawnSync('docker', args, { maxBuffer: 512 * 1024 * 1024 });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(`pg_dump en Docker falló (exit=${res.status}): ${res.stderr?.toString('utf8') || ''}`);
    }
    return res.stdout;
  }

  const bin = env.PG_DUMP_BIN?.trim() || 'pg_dump';
  const childEnv = { ...process.env, PGPASSWORD: conn.password };
  if (env.PGSSLMODE) childEnv.PGSSLMODE = env.PGSSLMODE;
  const res = spawnSync(
    bin,
    ['--host', conn.host, '--port', String(conn.port), ...baseArgs],
    { env: childEnv, maxBuffer: 512 * 1024 * 1024 }
  );
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`pg_dump falló (exit=${res.status}): ${res.stderr?.toString('utf8') || ''}`);
  }
  return res.stdout;
}

export function runBackup({ args, env = process.env, protectedRoots = [REPO_ROOT], dumpFn = runPgDump, log = console.log }) {
  const conn = resolveBackupConnection(env);
  const key = parseEncryptionKey(env);
  const protectedDbs = collectProtectedDatabases(protectedRoots);
  if (protectedDbs.has(conn.database)) {
    throw new Error(`Guardia de seguridad: prohibido respaldar la base protegida "${conn.database}"`);
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const baseName = `${conn.database}_${args.tier}_${stamp}`;
  const encPath = path.join(args.outDir, `${baseName}.dump.enc`);
  const manifestPath = path.join(args.outDir, `${baseName}.manifest.json`);

  if (args.dryRun) {
    log(
      `[BACKUP DRY-RUN] base=${conn.database} · tier=${args.tier} · destino=${encPath} · ` +
      `retencion=${RETENTION_LIMITS.daily}d/${RETENTION_LIMITS.weekly}s/${RETENTION_LIMITS.monthly}m`
    );
    return { dryRun: true, encPath, manifestPath, pruned: [] };
  }

  mkdirSync(args.outDir, { recursive: true });
  const tempRaw = path.join(tmpdir(), `ff-raw-${baseName}-${randomBytes(4).toString('hex')}.dump`);
  try {
    const rawBuffer = dumpFn(conn, env);
    if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
      throw new Error('pg_dump devolvió un respaldo vacío');
    }
    writeFileSync(tempRaw, rawBuffer, { mode: 0o600 });
    const rawSha256 = sha256Buffer(rawBuffer);
    const encBuffer = encryptBuffer(rawBuffer, key);
    const encryptedSha256 = sha256Buffer(encBuffer);

    writeFileSync(encPath, encBuffer, { mode: 0o600 });
    const manifest = {
      version: 1,
      database: conn.database,
      tier: args.tier,
      createdAt: new Date().toISOString(),
      algorithm: 'aes-256-gcm',
      rawBytes: rawBuffer.length,
      encryptedBytes: encBuffer.length,
      rawSha256,
      encryptedSha256,
      retentionPolicy: RETENTION_LIMITS,
    };
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), { mode: 0o600 });
    const pruned = pruneBackups(args.outDir);

    log(
      `[BACKUP OK] archivo=${path.basename(encPath)} · tier=${args.tier} · ` +
      `rawSha256=${rawSha256.slice(0, 12)}... · depurados=${pruned.length}`
    );
    return { dryRun: false, encPath, manifestPath, manifest, pruned };
  } finally {
    if (existsSync(tempRaw)) rmSync(tempRaw, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const args = parseBackupArgs(process.argv.slice(2), process.env);
    runBackup({ args, env: process.env });
  } catch (error) {
    console.error(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
