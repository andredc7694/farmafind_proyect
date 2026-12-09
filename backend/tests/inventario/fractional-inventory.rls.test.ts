import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client, Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgIdentityUnitOfWork } from '../../src/modules/usuarios/infrastructure/db/tenant-transaction.js';
import { PgInventoryTenantRunner } from '../../src/modules/inventario/infrastructure/tenant-unit-of-work.js';
import { ManualInventory } from '../../src/modules/inventario/application/manual-review.js';
import { PharmacySaleSettingsService } from '../../src/modules/inventario/application/sale-settings.js';
import { PreviewImport } from '../../src/modules/inventario/application/preview-import.js';
import { ConfirmImport } from '../../src/modules/inventario/application/confirm-import.js';
import { DirectImportUseCase } from '../../src/modules/inventario/application/direct-import.js';
import { PgDirectImportRepository } from '../../src/modules/inventario/infrastructure/direct-import-repository.js';
import { AdminCatalogImports } from '../../src/modules/inventario/application/admin-catalog-imports.js';
import { PgAdminImportsRepository } from '../../src/modules/inventario/infrastructure/admin-imports-repository.js';
import {
  inspectInventoryFile,
  parseInventoryFile,
  selectInventoryFile,
} from '../../src/modules/inventario/infrastructure/file-parser.js';
import { PgExpirationWorker } from '../../src/modules/reservas/infrastructure/expiration-worker.js';
import { deducePackUnits } from '../../src/modules/medicamentos/contracts/fractional-rules.js';

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F036_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const group = baseUrlText ? describe : describe.skip;
const hex = (size: number) => randomBytes(size).toString('hex');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

function csvBuffer(lines: readonly string[]): Buffer {
  return Buffer.from(lines.join('\n'), 'utf8');
}

group('Spec 036b · integración, RLS, paridad TS/SQL, expiración, suspensión y concurrencia multinivel (PostgreSQL efímero)', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let workerPool: Pool;
  let dbName = '';
  let runtimeRole = '';
  let workerRole = '';

  let phA = '';
  let phB = '';
  let phSuspend = '';

  let duenoA = { id: '', secret: '' };
  let adminAWrite = { id: '', secret: '' };
  let adminANoWrite = { id: '', secret: '' };
  let trabAWrite = { id: '', secret: '' };
  let duenoB = { id: '', secret: '' };
  let duenoSuspend = { id: '', secret: '' };
  let customer1 = { id: '', secret: '' };
  let platformAdminMfa = { id: '', secret: '' };

  let medTableta100 = '';
  let medCapsula50 = '';
  let medJarabe120 = '';
  let medLegacySinLab = '';
  let medConLab = '';
  let medConcurrency = '';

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
    rol?: 'DUENO' | 'ADMINISTRADOR' | 'TRABAJADOR';
    capabilities?: readonly string[];
    platformAdmin?: boolean;
    mfaVerified?: boolean;
    suspendCap?: boolean;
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
       VALUES ($1, $2, 'VIGENTE', now() + interval '1 hour', now() + interval '4 hours', $3)`,
      [id, fp, opts.mfaVerified ? new Date().toISOString() : null],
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
         VALUES ($1, 'GRANT_PLATFORM_ROLE', $2, 'ADMINISTRADOR_PLATAFORMA', 'Admin TEST efímero 036b', now() + interval '1 day', $3)`,
        [approvalId, id, approvalHash],
      );
      await db.query(
        `INSERT INTO f01.platform_role_assignment(usuario_id, role_code, approval_id, estado)
         VALUES ($1, 'ADMINISTRADOR_PLATAFORMA', $2, 'ACTIVA')`,
        [id, approvalId],
      );
      await db.query(
        `INSERT INTO f02.catalogo_revisor(actor_id, approval_id, approval_sha256, reason)
         VALUES ($1, $2, $3, 'Revisor TEST efímero 036b')`,
        [id, randomUUID(), approvalHash],
      );
      if (opts.suspendCap) {
        await db.query(
          `INSERT INTO f025.platform_capability_grant(actor_id, capability_code, estado, approval_id, approval_sha256, reason)
           VALUES ($1, 'F025_PHARMACY_SUSPEND', 'ACTIVA', $2, $3, 'Suspensión TEST efímero 036b')`,
          [id, randomUUID(), approvalHash],
        );
      }
    }
    return { id, secret };
  }

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    const targetName = url.pathname.slice(1);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(targetName)) {
      throw new Error('Spec 036b: solo clúster local TEST, nunca DEMO ni farmafind_f01_test');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    runtimeRole = `f036_rt_${suffix}`;
    workerRole = `f036_wk_${suffix}`;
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
    await db.query(
      `CREATE ROLE "${runtimeRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${rtPass}'`,
    );
    await db.query(`GRANT f01_runtime TO "${runtimeRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${runtimeRole}"`);

    await db.query(
      `CREATE ROLE "${workerRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${wkPass}'`,
    );
    await db.query(`GRANT f04_expiration_worker TO "${workerRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${workerRole}"`);

    const rtUrl = new URL(epUrl.toString());
    rtUrl.username = runtimeRole;
    rtUrl.password = rtPass;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 25 });
    pool.on('error', () => {});

    const wkUrl = new URL(epUrl.toString());
    wkUrl.username = workerRole;
    wkUrl.password = wkPass;
    workerPool = new Pool({ connectionString: wkUrl.toString(), max: 3 });
    workerPool.on('error', () => {});

    phA = randomUUID();
    phB = randomUUID();
    phSuspend = randomUUID();
    await db.query(
      `INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES
       ($1, 'Botica Alfa 036', 'ACTIVA'),
       ($2, 'Botica Beta 036', 'ACTIVA'),
       ($3, 'Botica Suspender 036', 'ACTIVA')`,
      [phA, phB, phSuspend],
    );

    const ownerCaps = ['inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history'];
    duenoA = await seedUser('dueno_a_036', { pharmacyId: phA, rol: 'DUENO', capabilities: ownerCaps });
    adminAWrite = await seedUser('admin_aw_036', { pharmacyId: phA, rol: 'ADMINISTRADOR', capabilities: ['inventory.read', 'inventory.write'] });
    adminANoWrite = await seedUser('admin_anw_036', { pharmacyId: phA, rol: 'ADMINISTRADOR', capabilities: ['inventory.read'] });
    trabAWrite = await seedUser('trab_aw_036', { pharmacyId: phA, rol: 'TRABAJADOR', capabilities: ['inventory.read', 'inventory.write'] });
    duenoB = await seedUser('dueno_b_036', { pharmacyId: phB, rol: 'DUENO', capabilities: ownerCaps });
    duenoSuspend = await seedUser('dueno_s_036', { pharmacyId: phSuspend, rol: 'DUENO', capabilities: ownerCaps });
    customer1 = await seedUser('cliente_036', {});
    platformAdminMfa = await seedUser('admin_plat_036', { platformAdmin: true, mfaVerified: true, suspendCap: true });

    medTableta100 = randomUUID();
    medCapsula50 = randomUUID();
    medJarabe120 = randomUUID();
    medLegacySinLab = randomUUID();
    medConLab = randomUUID();
    medConcurrency = randomUUID();

    await db.query(
      `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado) VALUES
       ($1, 'paracetamol fracc', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'no especificada', '', '', 'ACTIVO'),
       ($2, 'amoxicilina fracc', 'amoxicilina', '500 mg', 'capsula x 50', 'capsula', 'no especificada', '', '', 'ACTIVO'),
       ($3, 'dextrometorfano jarabe', 'dextrometorfano', '15 mg/5 ml', 'frasco x 120 ml', 'jarabe', 'no especificada', '', '', 'ACTIVO'),
       ($4, 'ibuprofeno legado', 'ibuprofeno', '400 mg', 'caja x 20', '', 'no especificada', '', '', 'ACTIVO'),
       ($5, 'ibuprofeno legado', 'ibuprofeno', '400 mg', 'caja x 20', 'tableta', 'no especificada', 'genfar', '', 'ACTIVO'),
       ($6, 'naproxeno concurrencia', 'naproxeno', '550 mg', 'tableta x 100', 'tableta', 'no especificada', '', '', 'ACTIVO')`,
      [medTableta100, medCapsula50, medJarabe120, medLegacySinLab, medConLab, medConcurrency],
    );
  }, 90_000);

  afterAll(async () => {
    if (workerPool) await workerPool.end();
    if (pool) await pool.end();
    if (db) await db.end();
    if (admin && dbName) {
      await admin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [dbName],
      );
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`);
      if (runtimeRole) await admin.query(`DROP ROLE IF EXISTS "${runtimeRole}"`);
      if (workerRole) await admin.query(`DROP ROLE IF EXISTS "${workerRole}"`);
    }
    if (admin) await admin.end();
  });

  function makeServices() {
    const invalidate = vi.fn(async () => undefined);
    const identity = new PgIdentityUnitOfWork(pool);
    const invRunner = new PgInventoryTenantRunner(identity);
    const manual = new ManualInventory(invRunner, { invalidate });
    const saleSettings = new PharmacySaleSettingsService(invRunner, { invalidate });
    const preview = new PreviewImport(invRunner);
    const confirm = new ConfirmImport(invRunner, { invalidate });
    const direct = new DirectImportUseCase(new PgDirectImportRepository(identity), parser, { invalidate });
    const adminCatalog = new AdminCatalogImports(new PgAdminImportsRepository(identity), { invalidate });
    return { identity, manual, saleSettings, preview, confirm, direct, adminCatalog, invalidate };
  }

  it('paridad 1:1 entre TS deducePackUnits y SQL f02.deduce_pack_units en ≥20 casos', async () => {
    const cases: readonly (readonly [string, string])[] = [
      ['tableta x 100', 'tableta'],
      ['caja x 100 tabletas', 'tableta'],
      ['2 blisters x 10 tabletas', 'tableta'],
      ['3 tiras x 6 supositorios', 'supositorio'],
      ['cápsula x 30', 'capsula'],
      ['caja x 6 ampollas x 2 ml', 'inyectable'],
      ['ampolla x 5 ml', 'inyectable'],
      ['caja x 10 sobres x 5 g', 'sobre'],
      ['sobre x 12', 'sobre'],
      ['parche x 7', 'parche'],
      ['óvulo x 6', 'ovulo'],
      ['frasco x 120 ml', 'jarabe'],
      ['frasco x 60 ml', 'suspension'],
      ['frasco x 30 ml', 'solucion'],
      ['gotero x 15 ml', 'gotas'],
      ['tubo x 30 g', 'crema'],
      ['tubo x 50 g', 'gel'],
      ['tubo x 20 g', 'unguento'],
      ['frasco x 100 dosis', 'spray'],
      ['inhalador x 200 dosis', 'inhalador'],
      ['caja x 100', ''],
      ['sin numero', 'tableta'],
    ];
    for (const [pres, form] of cases) {
      const tsVal = deducePackUnits(pres, form);
      const sqlRes = await pool.query(`SELECT f02.deduce_pack_units($1, $2) AS u`, [pres, form]);
      expect(Number(sqlRes.rows[0].u), `paridad falló en (${pres}, ${form})`).toBe(tsVal);
    }
  });

  it('RLS de f02.configuracion_venta_farmacia aplica matriz D-01 = A y aislamiento entre farmacias', async () => {
    const { saleSettings, invalidate } = makeServices();

    // Valor por defecto antes de guardar: 250 céntimos (S/ 2.50)
    const initial = await saleSettings.get(duenoA.secret, phA);
    expect(initial.precioMinimoUnidadCentavos).toBe(250);
    expect(initial.esDefecto).toBe(true);

    // DUENO de farmacia A puede actualizar
    const byOwner = await saleSettings.update(duenoA.secret, phA, 150);
    expect(byOwner.precioMinimoUnidadCentavos).toBe(150);
    expect(byOwner.precioMinimoUnidad).toBe(1.5);
    expect(byOwner.esDefecto).toBe(false);
    expect(invalidate).toHaveBeenCalledTimes(1);

    // ADMINISTRADOR con inventory.write activa puede actualizar
    const byAdminWrite = await saleSettings.update(adminAWrite.secret, phA, 200);
    expect(byAdminWrite.precioMinimoUnidadCentavos).toBe(200);

    // ADMINISTRADOR sin inventory.write NO puede actualizar
    await expect(saleSettings.update(adminANoWrite.secret, phA, 100)).rejects.toThrow();

    // TRABAJADOR con inventory.write activa NO puede actualizar (D-01 = A)
    await expect(saleSettings.update(trabAWrite.secret, phA, 100)).rejects.toThrow();

    // DUENO de farmacia B NO puede leer ni escribir configuración de farmacia A
    await expect(saleSettings.get(duenoB.secret, phA)).rejects.toThrow();
    await expect(saleSettings.update(duenoB.secret, phA, 100)).rejects.toThrow();

    // Farmacia B mantiene su propio defecto (250) independiente de farmacia A (200)
    const settingsB = await saleSettings.get(duenoB.secret, phB);
    expect(settingsB.precioMinimoUnidadCentavos).toBe(250);
    expect(settingsB.esDefecto).toBe(true);
  });

  it('importación directa, conciliación, revisión manual, summary, replaceLegacy y aislamiento admin operan en unidades base', async () => {
    const { direct, preview, confirm, manual, saleSettings, adminCatalog } = makeServices();
    await saleSettings.update(duenoA.secret, phA, 250);

    // 1) Importación directa con columnas fraccionadas y aviso PRECIO_UNIDAD_BAJO_MINIMO
    const directCsv = csvBuffer([
      'Nombre,Principio activo,Concentracion,Presentacion,Forma,Precio,Stock,Unidades por fracción,Precio fracción,Precio unidad,Unidades sueltas en stock',
      'paracetamol fracc,paracetamol,500 mg,tableta x 100,tableta,80.00,23,10,10.00,1.50,7',
      'dextrometorfano jarabe,dextrometorfano,15 mg/5 ml,frasco x 120 ml,jarabe,22.00,5,10,5.00,2.00,0',
    ]);
    const directMapping = {
      nombre: 'Nombre', principioActivo: 'Principio activo', concentracion: 'Concentracion',
      presentacion: 'Presentacion', formaFarmaceutica: 'Forma', precioReferencial: 'Precio',
      cantidadFisica: 'Stock', unidadesPorFraccion: 'Unidades por fracción',
      precioFraccion: 'Precio fracción', precioUnidad: 'Precio unidad', unidadesSueltas: 'Unidades sueltas en stock',
    };
    const directExec = await direct.execute(duenoA.secret, phA, {
      bytes: directCsv, filename: 'fracc.csv', mapping: directMapping, idempotencyKey: `idem-036-${hex(8)}`,
    });
    expect(directExec.agregados).toBe(2);
    expect(directExec.avisosNoBloqueantes).toBeGreaterThanOrEqual(2);

    const list1 = await manual.list(duenoA.secret, phA);
    const para = list1.find(r => r.medicamentoId === medTableta100)!;
    expect(para.cantidadFisica).toBe(2307);
    expect(para.unidadesPorEnvase).toBe(100);
    expect(para.unidadesPorFraccion).toBe(10);
    expect(para.precioFraccion).toBe(10);
    expect(para.precioUnidad).toBe(1.5);
    expect(para.unidadPublicada).toBe(false); // < S/ 2.50
    expect(para.stockFisicoTexto).toBe('23 cajas + 7 tabletas');

    const jar = list1.find(r => r.medicamentoId === medJarabe120)!;
    expect(jar.cantidadFisica).toBe(5);
    expect(jar.unidadesPorEnvase).toBe(1);
    expect(jar.precioFraccion).toBeNull();
    expect(jar.precioUnidad).toBeNull();

    // 2) Importación por conciliación (F02.1/F02.2) con envases + sueltas y replaceLegacy
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida, unidades_por_envase, ultima_revision_at)
       VALUES ($1, $2, 1500, 3, 0, 1, now())`,
      [phA, medLegacySinLab],
    );
    const recCsv = csvBuffer([
      'Nombre,Concentracion,Presentacion,Forma,Laboratorio,Precio,Stock,Unidades por fracción,Precio fracción,Precio unidad,Unidades sueltas',
      'amoxicilina fracc,500 mg,capsula x 50,capsula,,60.00,4,10,14.00,2.50,3',
      'ibuprofeno legado,400 mg,caja x 20,tableta,genfar,20.00,2,,,,',
    ]);
    const recMapping = {
      nombre: 'Nombre', concentracion: 'Concentracion', presentacion: 'Presentacion',
      formaFarmaceutica: 'Forma', laboratorio: 'Laboratorio', precioReferencial: 'Precio',
      cantidadFisica: 'Stock', unidadesPorFraccion: 'Unidades por fracción',
      precioFraccion: 'Precio fracción', precioUnidad: 'Precio unidad', unidadesSueltas: 'Unidades sueltas',
    };
    const prevRes = await preview.run(duenoA.secret, phA, recCsv, 'rec.csv', recMapping);
    expect(prevRes.errores).toEqual([]);
    const confRes = await confirm.confirm(duenoA.secret, phA, prevRes.importacionId);
    expect(confRes.estado).toBe('CONFIRMADA');
    expect(confRes.reemplazos?.reemplazados).toBe(1);

    const list2 = await manual.list(duenoA.secret, phA);
    const amox = list2.find(r => r.medicamentoId === medCapsula50)!;
    expect(amox.cantidadFisica).toBe(203); // 4 * 50 + 3
    expect(amox.unidadesPorEnvase).toBe(50);
    expect(amox.stockFisicoTexto).toBe('4 cajas + 3 cápsulas');
    expect(amox.unidadPublicada).toBe(true);

    // Verificar movimientos registrados en escala BASE (incluido replaceLegacy)
    const movs = await manual.movements(duenoA.secret, phA);
    expect(movs.length).toBeGreaterThanOrEqual(4);
    expect(movs.every(m => m.escala_cantidad === 'BASE')).toBe(true);

    // 3) Revisión manual desglosada y resumen de stock vendible real
    const revSoloEnvaseSinStock = await manual.review(duenoA.secret, phA, medTableta100, {
      priceCents: 8000,
      envasesCompletos: 0,
      unidadesSueltas: 50,
      unidadesPorEnvase: 100,
      unidadesPorFraccion: null,
      precioFraccionCentavos: null,
      precioUnidadCentavos: 150, // bajo mínimo 250 -> no publicada
      reason: 'Conteo físico sueltas sin caja',
    });
    expect(revSoloEnvaseSinStock.cantidadFisica).toBe(50);
    expect(revSoloEnvaseSinStock.unidadPublicada).toBe(false);
    expect(revSoloEnvaseSinStock.avisos?.map(a => a.codigo)).toContain('PRECIO_UNIDAD_BAJO_MINIMO');

    // Con 50 tabletas (< 100 envase), sin fracción, y unidad < mínimo, summary debe contarla como sin stock vendible!
    const sumBefore = await manual.summary(duenoA.secret, phA);
    // medLegacySinLab tiene 0 + medTableta100 tiene 50 sin opción vendible -> al menos 2 sin stock
    expect(sumBefore.withoutStock).toBe(2);

    // Al subir precio unidad a S/ 2.50, las 50 tabletas pasan a ser vendibles -> withoutStock baja en 1
    await manual.review(duenoA.secret, phA, medTableta100, {
      priceCents: 8000,
      envasesCompletos: 0,
      unidadesSueltas: 50,
      unidadesPorEnvase: 100,
      unidadesPorFraccion: null,
      precioFraccionCentavos: null,
      precioUnidadCentavos: 250,
      reason: 'Habilitar venta por unidad',
    });
    const sumAfter = await manual.summary(duenoA.secret, phA);
    expect(sumAfter.withoutStock).toBe(1);

    // 4) Aislamiento del admin: list_admin_imports nunca expone precios, stock ni mínimo
    const adminPage = await adminCatalog.listImports(platformAdminMfa.secret, { pagina: 1, tamano: 20, farmaciaId: phA });
    const adminJson = JSON.stringify(adminPage);
    expect(adminJson).not.toMatch(/precio|cantidadFisica|stock|minimo/i);
  });

  it('expiración (PgExpirationWorker) y suspensión (f025.suspend_pharmacy) liberan unidades_base exactas', async () => {
    const { identity } = makeServices();
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at)
       VALUES ($1, $2, 8000, 100, 10, 1000, 250, 500, 0, now())`,
      [phSuspend, medTableta100],
    );

    // Reservar 2 cajas (200 base) + 1 blíster (10 base) + 3 tabletas (3 base) = 213 base
    const rEnvase = await identity.runWithClient(customer1.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phSuspend]);
      const r = await client.query(
        `SELECT f04.reserve_stock_level($1, $2, $3, 2, 'ENVASE', now() - interval '5 minutes', $4) AS id`,
        [actorId, phSuspend, medTableta100, randomUUID()],
      );
      return String(r.rows[0].id);
    });
    const rFrac = await identity.runWithClient(customer1.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phSuspend]);
      const r = await client.query(
        `SELECT f04.reserve_stock_level($1, $2, $3, 1, 'FRACCION', now() + interval '20 minutes', $4) AS id`,
        [actorId, phSuspend, medTableta100, randomUUID()],
      );
      return String(r.rows[0].id);
    });
    const rUnit = await identity.runWithClient(customer1.secret, async (_tx, client, actorId) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phSuspend]);
      const r = await client.query(
        `SELECT f04.reserve_stock_level($1, $2, $3, 3, 'UNIDAD', now() + interval '20 minutes', $4) AS id`,
        [actorId, phSuspend, medTableta100, randomUUID()],
      );
      return String(r.rows[0].id);
    });

    // Confirmar rUnit para probar suspensión con PENDIENTE (rFrac) + CONFIRMADA (rUnit)
    await db.query(
      `INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
       SELECT id, $1, cap, 'ACTIVA', usuario_id
       FROM f01.usuario_farmacia, unnest(ARRAY['reservation.read','reservation.accept']) AS cap
       WHERE farmacia_id=$1 AND rol='DUENO'`,
      [phSuspend],
    );
    await identity.runWithClient(duenoSuspend.secret, async (_tx, client) => {
      await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phSuspend]);
      await client.query(
        `UPDATE f04.reserva SET estado='CONFIRMADA', confirmado_en = now(), recogida_expira_en = now() + interval '2 hours' WHERE id = $1`,
        [rUnit],
      );
    });
    const rUnitState = await db.query(`SELECT estado FROM f04.reserva WHERE id=$1`, [rUnit]);
    expect(rUnitState.rows[0].estado).toBe('CONFIRMADA');

    const beforeExp = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phSuspend, medTableta100],
    );
    expect(Number(beforeExp.rows[0].cantidad_comprometida)).toBe(213);

    // 1) PgExpirationWorker expira rEnvase (200 unidades_base) -> comprometido baja a 13 (NO a 211!)
    const worker = new PgExpirationWorker(workerPool as never);
    const expiredCount = await worker.run(new Date(), 10);
    expect(expiredCount).toBe(1);

    const afterExp = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phSuspend, medTableta100],
    );
    expect(Number(afterExp.rows[0].cantidad_fisica)).toBe(500);
    expect(Number(afterExp.rows[0].cantidad_comprometida)).toBe(13);

    const rEnvRow = await db.query(`SELECT estado FROM f04.reserva WHERE id=$1`, [rEnvase]);
    expect(rEnvRow.rows[0].estado).toBe('EXPIRADA');

    // 2) Suspender farmacia con PENDIENTE (10 base) + CONFIRMADA (3 base) -> comprometido = 0, física = 500
    const suspResult = await identity.runWithClient(platformAdminMfa.secret, async (_tx, client) => {
      const res = await client.query(
        `SELECT * FROM f025.suspend_pharmacy($1, 'Suspensión de prueba Spec 036b con reservas activas', $2)`,
        [phSuspend, randomUUID()],
      );
      return res.rows[0];
    });
    expect(suspResult.estado_nuevo).toBe('INACTIVA');
    expect(Number(suspResult.reservas_canceladas)).toBe(2);

    const afterSusp = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phSuspend, medTableta100],
    );
    expect(Number(afterSusp.rows[0].cantidad_fisica)).toBe(500);
    expect(Number(afterSusp.rows[0].cantidad_comprometida)).toBe(0);

    const states = await db.query(
      `SELECT id, estado, motivo_cierre FROM f04.reserva WHERE id = ANY($1::uuid[])`,
      [[rFrac, rUnit]],
    );
    expect(states.rows.every(r => r.estado === 'CANCELADA' && r.motivo_cierre === 'FARMACIA_SUSPENDIDA')).toBe(true);

    const outbox = await db.query(
      `SELECT payload FROM f04.outbox_evento WHERE reserva_id = ANY($1::uuid[]) AND tipo = 'RESERVA_CANCELADA'`,
      [[rFrac, rUnit]],
    );
    expect(outbox.rows.length).toBe(2);
    expect(outbox.rows.every(r => Number((r.payload as Record<string, unknown>).baseUnits) > 0)).toBe(true);
  });

  it('concurrencia multinivel (100 solicitudes paralelas ENVASE + FRACCION + UNIDAD): 0 sobreasignación y 0 stock negativo', async () => {
    const { identity } = makeServices();
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at)
       VALUES ($1, $2, 9500, 100, 10, 1200, 250, 150, 0, now())`,
      [phB, medConcurrency],
    );

    // 100 solicitudes simultáneas: 10 de ENVASE (100u), 30 de FRACCION (10u), 60 de UNIDAD (1u) sobre 150u físicas
    const levels: readonly ('ENVASE' | 'FRACCION' | 'UNIDAD')[] = [
      ...Array.from({ length: 10 }, () => 'ENVASE' as const),
      ...Array.from({ length: 30 }, () => 'FRACCION' as const),
      ...Array.from({ length: 60 }, () => 'UNIDAD' as const),
    ];
    const settled = await Promise.allSettled(
      levels.map(level =>
        identity.runWithClient(customer1.secret, async (_tx, client, actorId) => {
          await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phB]);
          const r = await client.query(
            `SELECT f04.reserve_stock_level($1, $2, $3, 1, $4, now() + interval '20 minutes', $5) AS id`,
            [actorId, phB, medConcurrency, level, randomUUID()],
          );
          return String(r.rows[0].id);
        }),
      ),
    );
    const succeeded = settled.filter(r => r.status === 'fulfilled');
    expect(succeeded.length).toBeGreaterThan(0);

    const inv = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phB, medConcurrency],
    );
    const fisica = Number(inv.rows[0].cantidad_fisica);
    const comprometida = Number(inv.rows[0].cantidad_comprometida);
    expect(fisica).toBe(150);
    expect(comprometida).toBeGreaterThan(0);
    expect(comprometida).toBeLessThanOrEqual(150);
    expect(fisica - comprometida).toBeGreaterThanOrEqual(0);

    const sumRes = await db.query(
      `SELECT COALESCE(SUM(unidades_base), 0)::int AS total_base,
              COUNT(*) FILTER (WHERE precio_total_centavos <> precio_nivel_centavos * cantidad)::int AS bad_price
       FROM f04.reserva WHERE farmacia_id=$1 AND medicamento_id=$2 AND estado IN ('PENDIENTE','CONFIRMADA')`,
      [phB, medConcurrency],
    );
    expect(Number(sumRes.rows[0].total_base)).toBe(comprometida);
    expect(Number(sumRes.rows[0].bad_price)).toBe(0);
  }, 30_000);

  it('conversión atómica de datos pre-036 (77 -> 82 migraciones): 5 aserciones exactas y 0 diferencias por farmacia', async () => {
    const upSuffix = hex(6);
    const upDbName = `farmafind_f01_test_${upSuffix}`;
    await admin.query(`CREATE DATABASE "${upDbName}"`);
    await admin.query(`COMMENT ON DATABASE "${upDbName}" IS 'FarmaFind F07 TEST efimera'`);
    const upUrl = new URL(baseUrlText!);
    upUrl.pathname = `/${upDbName}`;
    let upClient: Client | null = null;
    try {
      const { readFileSync } = await import('node:fs');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const migMod: any = await import('../../../scripts/db/migrate-all.mjs');
      upClient = await connect(upUrl.toString());
      const skip = new Set([
        'f02/011_fractional_inventory.sql',
        'f03/005_public_search_fractional.sql',
        'f04/012_fractional_reservations.sql',
        'f07/013_search_fractional_location.sql',
        'f025/020_fractional_suspension.sql',
      ]);
      for (const schema of migMod.SCHEMA_ORDER as readonly string[]) {
        await upClient.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
        if (schema === 'f025') {
          await upClient.query(
            `CREATE TABLE IF NOT EXISTS f025.schema_migrations (filename text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`,
          );
        } else {
          await upClient.query(
            `CREATE TABLE IF NOT EXISTS ${schema}.schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
          );
        }
        for (const [filename, sha256] of migMod.MIGRATION_MANIFEST[schema] as readonly (readonly [string, string])[]) {
          if (skip.has(`${schema}/${filename}`)) continue;
          const sql = readFileSync(path.join(repoRoot, 'backend/migrations', schema, filename), 'utf8');
          await upClient.query(sql);
          if (schema === 'f025') {
            await upClient.query(
              `INSERT INTO f025.schema_migrations(filename, sha256) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [filename, sha256],
            );
          } else {
            await upClient.query(
              `INSERT INTO ${schema}.schema_migrations(filename) VALUES ($1) ON CONFLICT DO NOTHING`,
              [filename],
            );
          }
        }
      }

      // Sembrar estado pre-036 (en envases) con 2 farmacias, formas divisibles y solo-envase, y reservas activas + cerradas
      const p1 = randomUUID(), p2 = randomUUID(), cust = randomUUID();
      await upClient.query(
        `INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES ($1, 'Pre036 Alfa', 'ACTIVA'), ($2, 'Pre036 Beta', 'ACTIVA')`,
        [p1, p2],
      );
      await upClient.query(
        `INSERT INTO f01.usuario(id, email_canonico, alias_canonico, password_hash, estado)
         VALUES ($1, 'cli_pre036@example.invalid', 'cli_pre036', '$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'ACTIVO')`,
        [cust],
      );
      const mTab = randomUUID(), mCap = randomUUID(), mJar = randomUUID(), mCrema = randomUUID(), mVacia = randomUUID();
      await upClient.query(
        `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado) VALUES
         ($1, 'tab pre036', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'no especificada', '', '', 'ACTIVO'),
         ($2, 'cap pre036', 'amoxicilina', '500 mg', 'capsula x 30', 'capsula', 'no especificada', '', '', 'ACTIVO'),
         ($3, 'jar pre036', 'ambroxol', '15 mg/5 ml', 'frasco x 120 ml', 'jarabe', 'no especificada', '', '', 'ACTIVO'),
         ($4, 'crm pre036', 'clotrimazol', '1%', 'tubo x 30 g', 'crema', 'no especificada', '', '', 'ACTIVO'),
         ($5, 'vac pre036', 'generico', '10 mg', 'caja x 20', '', 'no especificada', '', '', 'ACTIVO')`,
        [mTab, mCap, mJar, mCrema, mVacia],
      );
      const iTab = randomUUID(), iCap = randomUUID(), iJar = randomUUID(), iCrema = randomUUID(), iVacia = randomUUID();
      await upClient.query(
        `INSERT INTO f02.inventario(id, farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at) VALUES
         ($1, $6, $8, 8000, 10, 2, now()),
         ($2, $6, $9, 4500, 5, 1, now()),
         ($3, $6, $10, 2200, 8, 0, now()),
         ($4, $7, $11, 1800, 4, 0, now()),
         ($5, $7, $12, 3000, 6, 0, now())`,
        [iTab, iCap, iJar, iCrema, iVacia, p1, p2, mTab, mCap, mJar, mCrema, mVacia],
      );
      await upClient.query(
        `INSERT INTO f04.reserva(usuario_id, farmacia_id, inventario_id, medicamento_id, cantidad, estado, respuesta_expira_en, confirmado_en, recogida_expira_en) VALUES
         ($1, $2, $3, $4, 1, 'PENDIENTE', now() + interval '20 minutes', NULL, NULL),
         ($1, $2, $3, $4, 1, 'CONFIRMADA', now() + interval '20 minutes', now(), now() + interval '2 hours'),
         ($1, $2, $5, $6, 1, 'PENDIENTE', now() + interval '20 minutes', NULL, NULL),
         ($1, $2, $3, $4, 2, 'ENTREGADA', now() - interval '2 hours', now() - interval '1 hour', now() + interval '1 hour')`,
        [cust, p1, iTab, mTab, iCap, mCap],
      );

      // Snapshot previo por farmacia
      const before = await upClient.query(
        `SELECT farmacia_id, count(*)::int AS filas,
                SUM(cantidad_fisica)::bigint AS fisico,
                SUM(cantidad_comprometida)::bigint AS comp,
                SUM(cantidad_fisica - cantidad_comprometida)::bigint AS disp
         FROM f02.inventario GROUP BY farmacia_id ORDER BY farmacia_id`,
      );
      await upClient.end();
      upClient = null;

      // Aplicar las 3 migraciones 036b (f02/011, f04/012 con 5 aserciones, f025/020) + Gate 6
      execFileSync(process.execPath, [path.join(repoRoot, 'scripts/db/migrate-all.mjs'), '--env=test'], {
        cwd: repoRoot,
        env: { ...process.env, DATABASE_MIGRATE_URL: upUrl.toString() },
        stdio: 'pipe',
      });

      upClient = await connect(upUrl.toString());
      const after = await upClient.query(
        `SELECT farmacia_id, count(*)::int AS filas,
                SUM(cantidad_fisica / unidades_por_envase)::bigint AS fisico_env,
                SUM(cantidad_comprometida / unidades_por_envase)::bigint AS comp_env,
                SUM((cantidad_fisica - cantidad_comprometida) / unidades_por_envase)::bigint AS disp_env
         FROM f02.inventario GROUP BY farmacia_id ORDER BY farmacia_id`,
      );
      expect(after.rows.length).toBe(before.rows.length);
      for (let i = 0; i < before.rows.length; i++) {
        expect(after.rows[i].farmacia_id).toBe(before.rows[i].farmacia_id);
        expect(Number(after.rows[i].fisico_env)).toBe(Number(before.rows[i].fisico));
        expect(Number(after.rows[i].comp_env)).toBe(Number(before.rows[i].comp));
        expect(Number(after.rows[i].disp_env)).toBe(Number(before.rows[i].disp));
      }

      // Verificar conversión exacta de unidades_base y formas no divisibles = 1
      const converted = await upClient.query(
        `SELECT id, unidades_por_envase, cantidad_fisica, cantidad_comprometida FROM f02.inventario`,
      );
      const byId = new Map(converted.rows.map(r => [String(r.id), r]));
      expect(Number(byId.get(iTab)?.unidades_por_envase)).toBe(100);
      expect(Number(byId.get(iTab)?.cantidad_fisica)).toBe(1000);
      expect(Number(byId.get(iTab)?.cantidad_comprometida)).toBe(200);
      expect(Number(byId.get(iCap)?.unidades_por_envase)).toBe(30);
      expect(Number(byId.get(iCap)?.cantidad_fisica)).toBe(150);
      expect(Number(byId.get(iCap)?.cantidad_comprometida)).toBe(30);
      expect(Number(byId.get(iJar)?.unidades_por_envase)).toBe(1);
      expect(Number(byId.get(iJar)?.cantidad_fisica)).toBe(8);
      expect(Number(byId.get(iCrema)?.unidades_por_envase)).toBe(1);
      expect(Number(byId.get(iVacia)?.unidades_por_envase)).toBe(1);
    } finally {
      if (upClient) await upClient.end();
      await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [upDbName]);
      await admin.query(`DROP DATABASE IF EXISTS "${upDbName}"`);
    }
  }, 60_000);
});
