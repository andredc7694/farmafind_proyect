import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgIdentityUnitOfWork } from '../../src/modules/usuarios/infrastructure/db/tenant-transaction.js';
import { PgInventoryTenantRunner } from '../../src/modules/inventario/infrastructure/tenant-unit-of-work.js';
import { ManualInventory } from '../../src/modules/inventario/application/manual-review.js';
import { PreviewImport } from '../../src/modules/inventario/application/preview-import.js';
import { ConfirmImport } from '../../src/modules/inventario/application/confirm-import.js';
import { DirectImportUseCase } from '../../src/modules/inventario/application/direct-import.js';
import { PgDirectImportRepository } from '../../src/modules/inventario/infrastructure/direct-import-repository.js';
import {
  inspectInventoryFile,
  parseInventoryFile,
  selectInventoryFile,
} from '../../src/modules/inventario/infrastructure/file-parser.js';
import { PgExpirationWorker } from '../../src/modules/reservas/infrastructure/expiration-worker.js';

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F036_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const dbGroup = baseUrlText ? describe : describe.skip;
const hex = (size: number) => randomBytes(size).toString('hex');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkTsFiles(full));
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

function stripSqlComments(sql: string): string {
  return sql
    .split(/\r?\n/)
    .map(line => line.replace(/--.*$/, ''))
    .join('\n');
}

describe('Spec 036b · T014b guardia estática: ningún escritor de stock usa cantidad (envases) en lugar de unidades_base', () => {
  it('ningún archivo TypeScript en backend/src modifica cantidad_comprometida usando row.cantidad / r.cantidad', () => {
    const srcRoot = path.join(repoRoot, 'backend/src');
    const offenders: string[] = [];
    for (const file of walkTsFiles(srcRoot)) {
      const content = readFileSync(file, 'utf8');
      if (!content.includes('cantidad_comprometida')) continue;
      // Si el archivo ejecuta UPDATE sobre cantidad_comprometida, nunca puede pasar *.cantidad como operando.
      const hasUpdate = /UPDATE\s+f02\.inventario[\s\S]{0,240}cantidad_comprometida\s*=\s*cantidad_comprometida\s*[+-]/i.test(content);
      if (hasUpdate) {
        if (/\b(?:row|r|res|reserva)\.cantidad\b/.test(content)) {
          offenders.push(path.relative(repoRoot, file));
        }
        if (!/unidades_base/.test(content)) {
          offenders.push(`${path.relative(repoRoot, file)} (sin unidades_base)`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('las migraciones activas f04/012 y f025/020 solo modifican cantidad_comprometida con unidades_base / v_base_units', () => {
    const activeFiles = [
      'backend/migrations/f04/012_fractional_reservations.sql',
      'backend/migrations/f025/020_fractional_suspension.sql',
    ];
    for (const rel of activeFiles) {
      const raw = readFileSync(path.join(repoRoot, rel), 'utf8');
      const clean = stripSqlComments(raw);
      expect(clean, `${rel} no debe restar/sumar cantidad de reserva sobre cantidad_comprometida`)
        .not.toMatch(/cantidad_comprometida\s*=\s*[a-z_.]*cantidad_comprometida\s*[+-]\s*(?:p_quantity|v_res\.cantidad|v_row\.cantidad|r\.cantidad)\b/i);
      expect(clean, `${rel} debe operar sobre cantidad_comprometida en unidades base`)
        .toMatch(/cantidad_comprometida\s*=\s*[a-z_.]*cantidad_comprometida\s*[+-]\s*(?:v_base_units|v_res\.unidades_base|v_row\.unidades_base)\b/i);
    }
  });
});

dbGroup('Spec 036b · T014b guardia dinámica: los 8 escritores de stock operan en unidades base sobre tableta x 100', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let workerPool: Pool;
  let dbName = '';
  let runtimeRole = '';
  let workerRole = '';

  let phId = '';
  let dueno = { id: '', secret: '' };
  let customer = { id: '', secret: '' };
  let platformAdmin = { id: '', secret: '' };
  let medId = '';
  let legacyMedId = '';
  let conLabMedId = '';

  const parser = {
    parseFile: parseInventoryFile,
    inspectFile: inspectInventoryFile,
    selectFile: selectInventoryFile,
  };

  async function connect(url: string) {
    const c = new Client({ connectionString: url });
    await c.connect();
    return c;
  }

  async function seedUser(alias: string, opts: {
    pharmacyId?: string;
    rol?: 'DUENO';
    capabilities?: readonly string[];
    platformAdmin?: boolean;
  }) {
    const id = randomUUID();
    const secret = hex(32);
    const fp = createHash('sha256').update(Buffer.from(secret, 'hex')).digest();
    await db.query(
      `INSERT INTO f01.usuario(id, email_canonico, alias_canonico, password_hash, estado)
       VALUES ($1, $2, $3, '$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'ACTIVO')`,
      [id, `${alias}@example.invalid`, alias],
    );
    await db.query(
      `INSERT INTO f01.sesion(usuario_id, token_fingerprint, estado, idle_expires_at, absolute_expires_at, mfa_verificada_at)
       VALUES ($1, $2, 'VIGENTE', now() + interval '1 hour', now() + interval '4 hours', now())`,
      [id, fp],
    );
    if (opts.pharmacyId && opts.rol) {
      const m = await db.query(
        `INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
         VALUES ($1, $2, $3, 'ACTIVA', $1) RETURNING id`,
        [id, opts.pharmacyId, opts.rol],
      );
      const mid = String(m.rows[0].id);
      for (const cap of opts.capabilities ?? []) {
        await db.query(
          `INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
           VALUES ($1, $2, $3, 'ACTIVA', $4)`,
          [mid, opts.pharmacyId, cap, id],
        );
      }
    }
    if (opts.platformAdmin) {
      const approvalId = randomUUID();
      const approvalHash = hex(32);
      await db.query(
        `INSERT INTO f01.privileged_approval(id, operation, target_usuario_id, role_code, reason, expires_at, integrity_hash)
         VALUES ($1, 'GRANT_PLATFORM_ROLE', $2, 'ADMINISTRADOR_PLATAFORMA', 'Guard TEST 036b', now() + interval '1 day', $3)`,
        [approvalId, id, approvalHash],
      );
      await db.query(
        `INSERT INTO f01.platform_role_assignment(usuario_id, role_code, approval_id, estado)
         VALUES ($1, 'ADMINISTRADOR_PLATAFORMA', $2, 'ACTIVA')`,
        [id, approvalId],
      );
      await db.query(
        `INSERT INTO f025.platform_capability_grant(actor_id, capability_code, estado, approval_id, approval_sha256, reason)
         VALUES ($1, 'F025_PHARMACY_SUSPEND', 'ACTIVA', $2, $3, 'Guard TEST 036b')`,
        [id, randomUUID(), approvalHash],
      );
    }
    return { id, secret };
  }

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    const targetName = url.pathname.slice(1);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(targetName)) {
      throw new Error('Guard T014b: solo clúster local TEST');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    runtimeRole = `f036g_rt_${suffix}`;
    workerRole = `f036g_wk_${suffix}`;
    await admin.query(`CREATE DATABASE "${dbName}"`);
    await admin.query(`COMMENT ON DATABASE "${dbName}" IS 'FarmaFind F07 TEST efimera'`);

    const epUrl = new URL(baseUrlText!);
    epUrl.pathname = `/${dbName}`;
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/db/migrate-all.mjs'), '--env=test'], {
      cwd: repoRoot,
      env: { ...process.env, DATABASE_MIGRATE_URL: epUrl.toString() },
      stdio: 'pipe',
    });

    db = await connect(epUrl.toString());
    const rtPass = hex(24);
    const wkPass = hex(24);
    await db.query(`CREATE ROLE "${runtimeRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${rtPass}'`);
    await db.query(`GRANT f01_runtime TO "${runtimeRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${runtimeRole}"`);
    await db.query(`CREATE ROLE "${workerRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${wkPass}'`);
    await db.query(`GRANT f04_expiration_worker TO "${workerRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${workerRole}"`);

    const rtUrl = new URL(epUrl.toString());
    rtUrl.username = runtimeRole; rtUrl.password = rtPass;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 5 });
    pool.on('error', () => {});

    const wkUrl = new URL(epUrl.toString());
    wkUrl.username = workerRole; wkUrl.password = wkPass;
    workerPool = new Pool({ connectionString: wkUrl.toString(), max: 2 });
    workerPool.on('error', () => {});

    phId = randomUUID();
    await db.query(`INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES ($1, 'Botica Guardia 036b', 'ACTIVA')`, [phId]);

    const allCaps = [
      'inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm',
      'inventory.history', 'reservation.read', 'reservation.accept', 'reservation.deliver',
    ];
    dueno = await seedUser('dueno_guard_036', { pharmacyId: phId, rol: 'DUENO', capabilities: allCaps });
    customer = await seedUser('cliente_guard_036', {});
    platformAdmin = await seedUser('admin_guard_036', { platformAdmin: true });

    medId = randomUUID();
    legacyMedId = randomUUID();
    conLabMedId = randomUUID();
    await db.query(
      `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado) VALUES
       ($1, 'guardia paracetamol', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'no especificada', '', '', 'ACTIVO'),
       ($2, 'guardia legado', 'ibuprofeno', '400 mg', 'tableta x 100', '', 'no especificada', '', '', 'ACTIVO'),
       ($3, 'guardia legado', 'ibuprofeno', '400 mg', 'tableta x 100', 'tableta', 'no especificada', 'roche', '', 'ACTIVO')`,
      [medId, legacyMedId, conLabMedId],
    );
  }, 90_000);

  afterAll(async () => {
    if (workerPool) await workerPool.end();
    if (pool) await pool.end();
    if (db) await db.end();
    if (admin && dbName) {
      await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [dbName]);
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`);
      if (runtimeRole) await admin.query(`DROP ROLE IF EXISTS "${runtimeRole}"`);
      if (workerRole) await admin.query(`DROP ROLE IF EXISTS "${workerRole}"`);
    }
    if (admin) await admin.end();
  });

  async function readStock(mId = medId) {
    const r = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida, unidades_por_envase FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phId, mId],
    );
    return {
      fisica: Number(r.rows[0].cantidad_fisica),
      comprometida: Number(r.rows[0].cantidad_comprometida),
      pack: Number(r.rows[0].unidades_por_envase),
    };
  }

  it('falla si cualquier escritor (directo, conciliación, manual, replaceLegacy, reserve, close, expirationWorker, suspend_pharmacy) usa envases en vez de unidades_base', async () => {
    const identity = new PgIdentityUnitOfWork(pool);
    const invRunner = new PgInventoryTenantRunner(identity);
    const direct = new DirectImportUseCase(new PgDirectImportRepository(identity), parser);
    const preview = new PreviewImport(invRunner);
    const confirm = new ConfirmImport(invRunner);
    const manual = new ManualInventory(invRunner);

    // Escritor 1: Importación directa (5 cajas x 100 -> DEBE escribir 500, NO 5)
    await direct.execute(dueno.secret, phId, {
      bytes: Buffer.from('Nombre,Principio activo,Concentracion,Presentacion,Forma,Precio,Stock\nguardia paracetamol,paracetamol,500 mg,tableta x 100,tableta,75.00,5\n', 'utf8'),
      filename: 'g1.csv',
      mapping: { nombre: 'Nombre', principioActivo: 'Principio activo', concentracion: 'Concentracion', presentacion: 'Presentacion', formaFarmaceutica: 'Forma', precioReferencial: 'Precio', cantidadFisica: 'Stock' },
      idempotencyKey: `idem-g1-${hex(8)}`,
    });
    expect(await readStock()).toEqual({ fisica: 500, comprometida: 0, pack: 100 });

    // Escritor 2 + 3: Importación por conciliación (4 cajas + 3 sueltas -> 403) + replaceLegacy (escala BASE)
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida, unidades_por_envase, ultima_revision_at)
       VALUES ($1, $2, 3000, 2, 0, 1, now())`,
      [phId, legacyMedId],
    );
    const prev = await preview.run(
      dueno.secret, phId,
      Buffer.from('Nombre,Concentracion,Presentacion,Forma,Laboratorio,Precio,Stock,Unidades sueltas\nguardia paracetamol,500 mg,tableta x 100,tableta,,75.00,4,3\nguardia legado,400 mg,tableta x 100,tableta,roche,40.00,2,0\n', 'utf8'),
      'g2.csv',
      { nombre: 'Nombre', concentracion: 'Concentracion', presentacion: 'Presentacion', formaFarmaceutica: 'Forma', laboratorio: 'Laboratorio', precioReferencial: 'Precio', cantidadFisica: 'Stock', unidadesSueltas: 'Unidades sueltas' },
    );
    await confirm.confirm(dueno.secret, phId, prev.importacionId);
    expect(await readStock()).toEqual({ fisica: 403, comprometida: 0, pack: 100 });
    expect(await readStock(conLabMedId)).toEqual({ fisica: 200, comprometida: 0, pack: 100 });
    expect((await readStock(legacyMedId)).fisica).toBe(0);
    const legacyMov = await db.query(
      `SELECT escala_cantidad, unidades_por_envase FROM f02.movimiento WHERE farmacia_id=$1 AND medicamento_id=$2 ORDER BY occurred_at DESC LIMIT 1`,
      [phId, legacyMedId],
    );
    expect(legacyMov.rows[0].escala_cantidad).toBe('BASE');

    // Escritor 4: Revisión manual desglosada (6 cajas + 2 sueltas -> DEBE escribir 602, NO 6 ni 8)
    await manual.review(dueno.secret, phId, medId, {
      priceCents: 7500, envasesCompletos: 6, unidadesSueltas: 2, unidadesPorEnvase: 100, reason: 'Guardia manual',
    });
    expect(await readStock()).toEqual({ fisica: 602, comprometida: 0, pack: 100 });

    // Escritor 5: f04.reserve_stock (cantidad=2 envases -> DEBE comprometer 200, NO 2)
    const rDeliver = await identity.runWithClient(customer.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phId]);
      const r = await client.query(
        `SELECT f04.reserve_stock($1, $2, $3, 2, now() + interval '20 minutes', $4) AS id`,
        [actorId, phId, medId, randomUUID()],
      );
      return String(r.rows[0].id);
    });
    expect(await readStock()).toEqual({ fisica: 602, comprometida: 200, pack: 100 });

    // Escritor 6: f04.close_reservation_stock ('ENTREGADA' -> DEBE descontar 200 física y 200 comprometida, NO 2)
    await identity.runWithClient(dueno.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phId]);
      await client.query(`UPDATE f04.reserva SET estado='CONFIRMADA', confirmado_en = now(), recogida_expira_en = now() + interval '2 hours' WHERE id=$1`, [rDeliver]);
      await client.query(
        `SELECT f04.close_reservation_stock($1, $2, $3, 'ENTREGADA', NULL, now(), $4)`,
        [actorId, rDeliver, phId, randomUUID()],
      );
    });
    expect(await readStock()).toEqual({ fisica: 402, comprometida: 0, pack: 100 });

    // Escritor 7: PgExpirationWorker (reserva vencida de 1 envase = 100 base -> DEBE liberar 100, NO 1)
    await identity.runWithClient(customer.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phId]);
      await client.query(
        `SELECT f04.reserve_stock($1, $2, $3, 1, now() - interval '2 minutes', $4)`,
        [actorId, phId, medId, randomUUID()],
      );
    });
    expect(await readStock()).toEqual({ fisica: 402, comprometida: 100, pack: 100 });
    const expired = await new PgExpirationWorker(workerPool as never).run(new Date(), 10);
    expect(expired).toBe(1);
    expect(await readStock()).toEqual({ fisica: 402, comprometida: 0, pack: 100 });

    // Escritor 8: f025.suspend_pharmacy (reserva activa de 1 envase = 100 base -> DEBE liberar 100 a 0, NO 1 dejando 99)
    await identity.runWithClient(customer.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phId]);
      await client.query(
        `SELECT f04.reserve_stock($1, $2, $3, 1, now() + interval '20 minutes', $4)`,
        [actorId, phId, medId, randomUUID()],
      );
    });
    expect(await readStock()).toEqual({ fisica: 402, comprometida: 100, pack: 100 });
    await identity.runWithClient(platformAdmin.secret, async (_tx, client) => {
      await client.query(`SELECT * FROM f025.suspend_pharmacy($1, 'Guardia suspensión Spec 036b unidades_base', $2)`, [phId, randomUUID()]);
    });
    expect(await readStock()).toEqual({ fisica: 402, comprometida: 0, pack: 100 });
  });
});
