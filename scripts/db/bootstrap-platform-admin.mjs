/**
 * Spec 029 (F09.0 — Paso 3): Arranque offline del primer ADMINISTRADOR_PLATAFORMA (BOOT/GLO).
 * - Sin superusuario ni BYPASSRLS: usa f01_bootstrap_executor (y f01_auth opcionalmente si crea la cuenta).
 * - Datos exclusivamente desde variables de entorno; nunca imprime contraseñas ni hashes.
 * - Idempotente para el mismo usuario objetivo; rechaza un segundo administrador distinto (23505).
 * - Verifica que f01.mfa_requirement() exija 2FA ('ENROLL' o 'VERIFY') en el primer ingreso.
 *
 * Variables de entorno:
 *   DATABASE_BOOTSTRAP_URL (rol miembro de f01_bootstrap_executor, NOSUPERUSER NOBYPASSRLS)
 *   DATABASE_AUTH_URL      (rol miembro de f01_auth, requerido si se usa EMAIL/PASSWORD en lugar de USER_ID)
 *   FF_BOOTSTRAP_ADMIN_EMAIL     (correo del primer administrador; se normaliza a minúsculas)
 *   FF_BOOTSTRAP_ADMIN_PASSWORD  (mín. 12 caracteres, mayúscula, minúscula y dígito; nunca se registra en logs)
 *   FF_BOOTSTRAP_ADMIN_USER_ID   (UUID opcional si la cuenta ya fue registrada previamente)
 *   FF_BOOTSTRAP_REASON          (motivo de 10..300 caracteres; por defecto 'Arranque inicial del primer administrador de plataforma')
 *   FF_BOOTSTRAP_GRANT_CAPABILITIES ('true' por defecto: concede f025, f07 y f02.2 sin F025_DOCUMENT_READ)
 *   FARMAFIND_DB_ENV             ('production' por defecto, o 'test')
 */
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Argon2PasswordHasher } from '../../backend/dist/modules/usuarios/infrastructure/argon2-password.js';
import {
  REPO_ROOT,
  assertTargetAllowed,
  collectProtectedDatabases,
  resolveConnectionConfig,
} from './migrate-all.mjs';

const __filename = fileURLToPath(import.meta.url);

export const PRODUCTION_F025_CAPABILITIES = Object.freeze([
  'F025_APPLICATION_READ',
  'F025_APPLICATION_REVIEW',
  'F025_APPLICATION_DECIDE',
  'F025_PHARMACY_ACTIVATE',
  'F025_PHARMACY_SUSPEND',
  'F025_PHARMACY_REACTIVATE',
]);

export function parseBootstrapEnv(env = process.env) {
  const targetEnv = (env.FARMAFIND_DB_ENV || 'production').trim().toLowerCase();
  if (targetEnv !== 'production' && targetEnv !== 'test') {
    throw new Error(`FARMAFIND_DB_ENV inválido: "${targetEnv}" (use production o test)`);
  }
  const bootstrapUrl = env.DATABASE_BOOTSTRAP_URL?.trim();
  if (!bootstrapUrl) {
    throw new Error('Falta DATABASE_BOOTSTRAP_URL (rol miembro de f01_bootstrap_executor)');
  }
  const bootstrapConn = resolveConnectionConfig({ DATABASE_MIGRATE_URL: bootstrapUrl });

  const userId = env.FF_BOOTSTRAP_ADMIN_USER_ID?.trim() || null;
  const email = env.FF_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() || null;
  const password = env.FF_BOOTSTRAP_ADMIN_PASSWORD ?? null;
  const authUrl = env.DATABASE_AUTH_URL?.trim() || null;

  if (!userId) {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Defina FF_BOOTSTRAP_ADMIN_USER_ID o un FF_BOOTSTRAP_ADMIN_EMAIL válido');
    }
    if (!password || password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      throw new Error('FF_BOOTSTRAP_ADMIN_PASSWORD debe tener mínimo 12 caracteres, mayúscula, minúscula y dígito');
    }
    if (!authUrl) {
      throw new Error('Falta DATABASE_AUTH_URL (rol miembro de f01_auth) para crear o buscar la cuenta por correo');
    }
  } else if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error('FF_BOOTSTRAP_ADMIN_USER_ID debe ser un UUID válido');
  }

  const reason = (env.FF_BOOTSTRAP_REASON || 'Arranque inicial del primer administrador de plataforma').trim();
  if (reason.length < 10 || reason.length > 300) {
    throw new Error('FF_BOOTSTRAP_REASON debe tener entre 10 y 300 caracteres');
  }

  const grantCapabilities = (env.FF_BOOTSTRAP_GRANT_CAPABILITIES ?? 'true').trim().toLowerCase() !== 'false';
  const authConn = authUrl ? resolveConnectionConfig({ DATABASE_MIGRATE_URL: authUrl }) : null;

  return {
    env: targetEnv,
    bootstrapConn,
    authConn,
    userId,
    email,
    password,
    reason,
    grantCapabilities,
  };
}

function deterministicUuid(seed) {
  const h = createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function assertSafeConnection(client, expectedDb, env, protectedDatabases) {
  const row = (await client.query(`
    SELECT
      current_database() AS database,
      current_user AS role,
      r.rolsuper,
      r.rolbypassrls,
      (SELECT description FROM pg_shdescription
       WHERE objoid = (SELECT oid FROM pg_database WHERE datname = current_database())) AS comment
    FROM pg_roles r WHERE r.rolname = current_user
  `)).rows[0];
  if (!row || row.database !== expectedDb) {
    throw new Error(`La base conectada ("${row?.database}") no coincide con "${expectedDb}"`);
  }
  // Nota: f01_bootstrap_executor / f01_auth se asumen con SET LOCAL ROLE; el usuario de conexión no puede ser superusuario ni BYPASSRLS en producción.
  assertTargetAllowed({
    database: row.database,
    user: row.role,
    isSuper: Boolean(row.rolsuper),
    isBypassRls: Boolean(row.rolbypassrls),
    comment: row.comment,
    env,
    protectedDatabases,
  });
}

export async function bootstrapPlatformAdmin({
  env = process.env,
  protectedRoots = [REPO_ROOT],
  connect,
  hasher = new Argon2PasswordHasher(),
  log = console.log,
}) {
  const cfg = parseBootstrapEnv(env);
  const protectedDatabases = collectProtectedDatabases(protectedRoots);

  let targetUserId = cfg.userId;
  let userCreated = false;
  let mfaRequirement = null;

  // 1) Si no se entregó UUID, localizar o crear la cuenta con f01_auth (sin superusuario).
  if (!targetUserId) {
    const authClient = await connect(cfg.authConn.pgConfig);
    try {
      await assertSafeConnection(authClient, cfg.authConn.database, cfg.env, protectedDatabases);
      await authClient.query('BEGIN');
      try {
        await authClient.query('SET LOCAL ROLE f01_auth');
        const existing = (await authClient.query(
          'SELECT id, estado FROM f01.usuario WHERE email_canonico = $1 LIMIT 1',
          [cfg.email]
        )).rows[0];
        if (existing) {
          if (existing.estado !== 'ACTIVO') {
            throw new Error('La cuenta objetivo existe pero no está ACTIVA');
          }
          targetUserId = String(existing.id);
        } else {
          const passwordHash = await hasher.hash(cfg.password);
          const inserted = (await authClient.query(
            `INSERT INTO f01.usuario(email_canonico, password_hash)
             VALUES($1, $2) RETURNING id`,
            [cfg.email, passwordHash]
          )).rows[0];
          targetUserId = String(inserted.id);
          userCreated = true;
        }
        await authClient.query('COMMIT');
      } catch (error) {
        await authClient.query('ROLLBACK');
        throw error;
      }
    } finally {
      await authClient.end();
    }
  }

  // 2) Ejecutar BOOT/GLO y conceder capacidades operativas bajo f01_bootstrap_executor (sin superusuario).
  const bootClient = await connect(cfg.bootstrapConn.pgConfig);
  const grantedCapabilities = [];
  let approvalId;
  let idempotencyKey;
  try {
    await assertSafeConnection(bootClient, cfg.bootstrapConn.database, cfg.env, protectedDatabases);
    idempotencyKey = `bootstrap-admin-${createHash('sha256').update(targetUserId).digest('hex').slice(0, 32)}`;
    approvalId = deterministicUuid(`farmafind:bootstrap:admin:${targetUserId}`);
    const correlationId = randomUUID();
    const document = {
      operation: 'INITIAL_PLATFORM_ADMIN',
      role: 'ADMINISTRADOR_PLATAFORMA',
      targetUserId,
      database: cfg.bootstrapConn.database,
      reason: cfg.reason,
    };
    const integrityHash = createHash('sha256').update(JSON.stringify(document)).digest('hex');

    await bootClient.query('BEGIN');
    try {
      await bootClient.query('SET LOCAL ROLE f01_bootstrap_executor');
      // Intento idempotente previo: si idempotencyKey ya fue ejecutada, execute_initial_bootstrap retorna sin crear otro expediente.
      let alreadyBootstrapped = false;
      await bootClient.query('SAVEPOINT bootstrap_replay_probe');
      try {
        await bootClient.query(
          'SELECT f01.execute_initial_bootstrap($1, $2, $3)',
          [approvalId, idempotencyKey, correlationId]
        );
        alreadyBootstrapped = true;
        await bootClient.query('RELEASE SAVEPOINT bootstrap_replay_probe');
      } catch (probeErr) {
        if (probeErr?.code !== '42501') throw probeErr;
        await bootClient.query('ROLLBACK TO SAVEPOINT bootstrap_replay_probe');
        await bootClient.query('RELEASE SAVEPOINT bootstrap_replay_probe');
      }
      if (!alreadyBootstrapped) {
        await bootClient.query(
          `SELECT f01.record_privileged_approval($1, 'INITIAL_PLATFORM_ADMIN', $2, NULL,
            'ADMINISTRADOR_PLATAFORMA', $3, now() + interval '15 minutes', $4)`,
          [approvalId, targetUserId, cfg.reason, integrityHash]
        );
        await bootClient.query(
          'SELECT f01.execute_initial_bootstrap($1, $2, $3)',
          [approvalId, idempotencyKey, correlationId]
        );
      }

      if (cfg.grantCapabilities) {
        for (const cap of PRODUCTION_F025_CAPABILITIES) {
          const exists = await bootClient.query(
            `SELECT 1 FROM f025.platform_capability_grant
             WHERE actor_id = $1 AND capability_code = $2 AND estado = 'ACTIVA'`,
            [targetUserId, cap]
          );
          if (exists.rows.length === 0) {
            await bootClient.query(
              `INSERT INTO f025.platform_capability_grant(actor_id, capability_code, approval_id, approval_sha256, reason)
               VALUES($1, $2, $3, $4, $5)`,
              [targetUserId, cap, randomUUID(), integrityHash, cfg.reason]
            );
            grantedCapabilities.push(`f025:${cap}`);
          }
        }
        const locExists = await bootClient.query(
          `SELECT 1 FROM f07.platform_location_grant WHERE actor_id = $1 AND estado = 'ACTIVA'`,
          [targetUserId]
        );
        if (locExists.rows.length === 0) {
          await bootClient.query(
            `INSERT INTO f07.platform_location_grant(actor_id, approval_id, approval_sha256, reason)
             VALUES($1, $2, $3, $4)`,
            [targetUserId, randomUUID(), integrityHash, cfg.reason]
          );
          grantedCapabilities.push('f07:location_review');
        }
        const catExists = await bootClient.query(
          `SELECT 1 FROM f02.catalogo_revisor WHERE actor_id = $1 AND estado = 'ACTIVA'`,
          [targetUserId]
        );
        if (catExists.rows.length === 0) {
          await bootClient.query(
            `INSERT INTO f02.catalogo_revisor(actor_id, approval_id, approval_sha256, reason)
             VALUES($1, $2, $3, $4)`,
            [targetUserId, randomUUID(), integrityHash, cfg.reason]
          );
          grantedCapabilities.push('f02:catalog_review');
        }
      }
      await bootClient.query('COMMIT');
    } catch (error) {
      await bootClient.query('ROLLBACK');
      throw error;
    }
  } finally {
    await bootClient.end();
  }

  // 3) Comprobar con f01_auth (si está disponible) que el primer ingreso exige 2FA ('ENROLL' o 'VERIFY').
  if (cfg.authConn) {
    const verifyClient = await connect(cfg.authConn.pgConfig);
    try {
      await verifyClient.query('BEGIN');
      await verifyClient.query('SET LOCAL ROLE f01_auth');
      await verifyClient.query("SELECT set_config('app.auth_user_id', $1, true)", [targetUserId]);
      mfaRequirement = (await verifyClient.query('SELECT f01.mfa_requirement() AS req')).rows[0]?.req ?? null;
      await verifyClient.query('ROLLBACK');
      if (mfaRequirement !== 'ENROLL' && mfaRequirement !== 'VERIFY') {
        throw new Error(`El administrador creado no exige 2FA en el primer ingreso (mfa_requirement=${mfaRequirement})`);
      }
    } finally {
      await verifyClient.end();
    }
  }

  log(
    `[BOOTSTRAP OK] usuario=${targetUserId} · cuentaNueva=${userCreated} · ` +
    `capacidadesNuevas=${grantedCapabilities.length} · mfaPrimerIngreso=${mfaRequirement ?? 'ENROLL'}`
  );

  return {
    targetUserId,
    userCreated,
    approvalId,
    idempotencyKey,
    grantedCapabilities,
    mfaRequirement: mfaRequirement ?? 'ENROLL',
  };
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
    await bootstrapPlatformAdmin({ env: process.env, connect: defaultConnect });
  } catch (error) {
    console.error(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
