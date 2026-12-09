import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client, Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgIdentityUnitOfWork } from '../../src/modules/usuarios/infrastructure/db/tenant-transaction.js';
import {
  DirectImportConflictError,
  DirectImportInputError,
  DirectImportNotVisibleError,
  DirectImportUseCase,
} from '../../src/modules/inventario/application/direct-import.js';
import { PgDirectImportRepository } from '../../src/modules/inventario/infrastructure/direct-import-repository.js';
import {
  AdminCatalogForbiddenError,
  AdminCatalogImports,
} from '../../src/modules/inventario/application/admin-catalog-imports.js';
import { PgAdminImportsRepository } from '../../src/modules/inventario/infrastructure/admin-imports-repository.js';
import {
  inspectInventoryFile,
  parseInventoryFile,
  selectInventoryFile,
} from '../../src/modules/inventario/infrastructure/file-parser.js';
import { buildSyntheticFar001Xlsx } from './helpers/synthetic-far001.js';

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F034_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const group = baseUrlText ? describe : describe.skip;
const hex = (size: number) => randomBytes(size).toString('hex');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

function csvBuffer(lines: readonly string[]): Buffer {
  return Buffer.from(lines.join('\n'), 'utf8');
}

group('Spec 034b · importación directa, aislamiento RLS, reservas, búsqueda pública y panel admin (PostgreSQL efímero)', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let dbName = '';
  let runtimeRole = '';

  let phA = '';
  let phB = '';

  let duenoA = { id: '', secret: '' };
  let adminAConfirm = { id: '', secret: '' };
  let adminASinConfirm = { id: '', secret: '' };
  let trabAConfirm = { id: '', secret: '' };
  let trabASinConfirm = { id: '', secret: '' };
  let duenoB = { id: '', secret: '' };
  let revMfa = { id: '', secret: '' };
  let revSinMfa = { id: '', secret: '' };

  let existingMedId = '';
  let untouchedMedId = '';
  let reservedMedId = '';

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
  }) {
    const id = randomUUID();
    const secret = hex(32);
    const fp = createHash('sha256').update(Buffer.from(secret, 'hex')).digest();
    await db.query(
      `INSERT INTO f01.usuario(id, email_canonico, alias_canonico, password_hash, estado)
       VALUES ($1, $2, $3, '$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'ACTIVO')`,
      [id, `${alias}@example.invalid`, alias]
    );
    await db.query(
      `INSERT INTO f01.sesion(usuario_id, token_fingerprint, estado, idle_expires_at, absolute_expires_at, mfa_verificada_at)
       VALUES ($1, $2, 'VIGENTE', now() + interval '1 hour', now() + interval '4 hours', $3)`,
      [id, fp, opts.mfaVerified ? new Date().toISOString() : null]
    );
    if (opts.pharmacyId && opts.rol) {
      const m = await db.query(
        `INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
         VALUES ($1, $2, $3, 'ACTIVA', $1) RETURNING id`,
        [id, opts.pharmacyId, opts.rol]
      );
      const mid = String(m.rows[0].id);
      for (const cap of opts.capabilities ?? []) {
        await db.query(
          `INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
           VALUES ($1, $2, $3, 'ACTIVA', $4)`,
          [mid, opts.pharmacyId, cap, id]
        );
      }
    }
    if (opts.platformAdmin) {
      const approvalId = randomUUID();
      const approvalHash = hex(32);
      await db.query(
        `INSERT INTO f01.privileged_approval(id, operation, target_usuario_id, role_code, reason, expires_at, integrity_hash)
         VALUES ($1, 'GRANT_PLATFORM_ROLE', $2, 'ADMINISTRADOR_PLATAFORMA', 'Revisor TEST efímero 034b', now() + interval '1 day', $3)`,
        [approvalId, id, approvalHash]
      );
      await db.query(
        `INSERT INTO f01.platform_role_assignment(usuario_id, role_code, approval_id, estado)
         VALUES ($1, 'ADMINISTRADOR_PLATAFORMA', $2, 'ACTIVA')`,
        [id, approvalId]
      );
      await db.query(
        `INSERT INTO f02.catalogo_revisor(actor_id, approval_id, approval_sha256, reason)
         VALUES ($1, $2, $3, 'Revisor TEST efímero 034b')`,
        [id, randomUUID(), approvalHash]
      );
    }
    return { id, secret };
  }

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    const targetName = url.pathname.slice(1);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(targetName)) {
      throw new Error('Spec 034b: solo clúster local TEST, nunca DEMO ni farmafind_f01_test');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    runtimeRole = `f034_rt_${suffix}`;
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
    await db.query(
      `CREATE ROLE "${runtimeRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${rtPass}'`
    );
    await db.query(`GRANT f01_runtime TO "${runtimeRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${runtimeRole}"`);

    const rtUrl = new URL(epUrl.toString());
    rtUrl.username = runtimeRole;
    rtUrl.password = rtPass;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 5 });

    phA = randomUUID();
    phB = randomUUID();
    await db.query(
      `INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES ($1, 'Botica Alfa 034', 'ACTIVA'), ($2, 'Botica Beta 034', 'ACTIVA')`,
      [phA, phB]
    );
    // Proyección pública para que f03.search_public_offers_identity funcione
    await db.query(
      `INSERT INTO f03.farmacia_publica(farmacia_id, direccion_texto, latitud, longitud)
       VALUES ($1, 'Jr. Lima 100, Ayacucho', -13.1631, -74.2236)`,
      [phA]
    );

    const ownerCaps = ['inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history'];
    duenoA = await seedUser('dueno_a_034', { pharmacyId: phA, rol: 'DUENO', capabilities: ownerCaps });
    adminAConfirm = await seedUser('admin_a_conf', { pharmacyId: phA, rol: 'ADMINISTRADOR', capabilities: ['inventory.import.confirm'] });
    adminASinConfirm = await seedUser('admin_a_no', { pharmacyId: phA, rol: 'ADMINISTRADOR', capabilities: ['inventory.read'] });
    trabAConfirm = await seedUser('trab_a_conf', { pharmacyId: phA, rol: 'TRABAJADOR', capabilities: ['inventory.import.confirm'] });
    trabASinConfirm = await seedUser('trab_a_no', { pharmacyId: phA, rol: 'TRABAJADOR', capabilities: ['inventory.read'] });
    duenoB = await seedUser('dueno_b_034', { pharmacyId: phB, rol: 'DUENO', capabilities: ownerCaps });
    revMfa = await seedUser('revisor_mfa_034', { platformAdmin: true, mfaVerified: true });
    revSinMfa = await seedUser('revisor_nomfa_034', { platformAdmin: true, mfaVerified: false });

    existingMedId = randomUUID();
    untouchedMedId = randomUUID();
    reservedMedId = randomUUID();
    await db.query(
      `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado) VALUES
       ($1, 'ibuprofeno base', 'ibuprofeno', '400 mg', 'caja x 20', 'tableta', 'no especificada', '', '', 'ACTIVO'),
       ($2, 'producto intacto', 'naproxeno', '550 mg', 'caja x 10', 'tableta', 'no especificada', '', '', 'ACTIVO'),
       ($3, 'amoxicilina reservada', 'amoxicilina', '500 mg', 'caja x 12', 'capsula', 'no especificada', '', '', 'ACTIVO')`,
      [existingMedId, untouchedMedId, reservedMedId]
    );
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida, unidades_por_envase, ultima_revision_at) VALUES
       ($1, $2, 1000, 200, 0, 20, now()),
       ($1, $3, 2500, 400, 0, 10, now()),
       ($1, $4, 1800, 120, 72, 12, now())`,
      [phA, existingMedId, untouchedMedId, reservedMedId]
    );
  }, 60_000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (db) await db.end();
    if (admin && dbName) {
      await admin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [dbName]
      );
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`);
      if (runtimeRole) await admin.query(`DROP ROLE IF EXISTS "${runtimeRole}"`);
    }
    if (admin) await admin.end();
  });

  function makeDirectUseCase() {
    const invalidate = vi.fn(async () => undefined);
    const uow = new PgIdentityUnitOfWork(pool);
    const useCase = new DirectImportUseCase(new PgDirectImportRepository(uow), parser, { invalidate });
    return { useCase, invalidate };
  }

  function makeAdminUseCase() {
    const invalidate = vi.fn(async () => undefined);
    const uow = new PgIdentityUnitOfWork(pool);
    const useCase = new AdminCatalogImports(new PgAdminImportsRepository(uow), { invalidate });
    return { useCase, invalidate };
  }

  it('autoriza en BD a DUENO, ADMINISTRADOR con delegación y TRABAJADOR con delegación; rechaza sin permiso y otra farmacia', async () => {
    const { useCase } = makeDirectUseCase();
    await expect(useCase.authorize(duenoA.secret, phA)).resolves.toBeUndefined();
    await expect(useCase.authorize(adminAConfirm.secret, phA)).resolves.toBeUndefined();
    await expect(useCase.authorize(trabAConfirm.secret, phA)).resolves.toBeUndefined();
    await expect(useCase.authorize(adminASinConfirm.secret, phA)).rejects.toBeInstanceOf(DirectImportNotVisibleError);
    await expect(useCase.authorize(trabASinConfirm.secret, phA)).rejects.toBeInstanceOf(DirectImportNotVisibleError);
    await expect(useCase.authorize(duenoB.secret, phA)).rejects.toBeInstanceOf(DirectImportNotVisibleError);
  });

  it('vista previa directa es solo lectura, excluye conflicto de reservas e inválidas, y la ejecución respeta reservas, preserva no incluidos e invalida caché', async () => {
    const { useCase, invalidate } = makeDirectUseCase();
    const mapping = {
      nombre: 'Producto',
      principioActivo: 'Principio activo',
      concentracion: 'Concentración',
      presentacion: 'Presentación',
      formaFarmaceutica: 'Forma',
      precioReferencial: 'Precio',
      cantidadFisica: 'Stock',
    };
    const file = csvBuffer([
      'Producto,Principio activo,Concentración,Presentación,Forma,Precio,Stock',
      'Ibuprofeno Base,Ibuprofeno,400 mg,Caja x 20,tableta,S/ 12.50,18',
      'Amoxicilina Reservada,Amoxicilina,500 mg,Caja x 12,capsula,18.00,4',
      'Jarabe Sin Principio,,100 ml,Frasco x 1,jarabe,22.00,9',
      'Fila Con Error,Algo,10 mg,Caja x 1,tableta,-5,3',
    ]);

    const impBefore = Number((await db.query('SELECT count(*)::int AS c FROM f02.importacion')).rows[0].c);
    const preview = await useCase.preview(trabAConfirm.secret, phA, file, 'lote.csv', mapping);
    const impAfterPreview = Number((await db.query('SELECT count(*)::int AS c FROM f02.importacion')).rows[0].c);
    expect(impAfterPreview).toBe(impBefore);
    expect(preview.requiereConfirmacionExclusiones).toBe(true);
    expect(preview.resumen).toEqual({
      total: 4,
      nuevos: 1,
      actualizaran: 1,
      sinCambios: 0,
      excluidas: 2,
      conflictosReserva: 1,
      porCompletar: 1,
      nuevosEnCatalogo: 1,
      filasConAvisos: 0,
    });

    const idemKey = `idem-direct-${hex(8)}`;
    // Sin confirmación de exclusiones debe fallar
    await expect(useCase.execute(trabAConfirm.secret, phA, {
      bytes: file, filename: 'lote.csv', mapping, idempotencyKey: idemKey,
    })).rejects.toBeInstanceOf(DirectImportInputError);

    // Con confirmación explícita de las 2 excluidas (reutilizando la misma Idempotency-Key tras el rechazo previo!)
    const executed = await useCase.execute(trabAConfirm.secret, phA, {
      bytes: file,
      filename: 'lote.csv',
      mapping,
      idempotencyKey: idemKey,
      confirmarExclusiones: { totalExcluidas: 2, confirmar: true },
    });
    expect(executed.estado).toBe('CONFIRMADA');
    expect(executed.agregados).toBe(1);
    expect(executed.actualizados).toBe(1);
    expect(executed.excluidas).toBe(2);
    expect(executed.conflictosReserva).toBe(1);
    expect(executed.nuevosCatalogo).toBe(1);
    expect(executed.idempotente).toBe(false);
    expect(invalidate).toHaveBeenCalledTimes(1);

    // Reintento con la misma Idempotency-Key + mismo archivo -> idempotente sin duplicar
    const retry = await useCase.execute(trabAConfirm.secret, phA, {
      bytes: file,
      filename: 'lote.csv',
      mapping,
      idempotencyKey: idemKey,
      confirmarExclusiones: { totalExcluidas: 2, confirmar: true },
    });
    expect(retry.idempotente).toBe(true);
    expect(retry.importacionId).toBe(executed.importacionId);

    // Misma Idempotency-Key con archivo diferente -> 409 conflicto
    const otherFile = csvBuffer([
      'Producto,Principio activo,Concentración,Presentación,Forma,Precio,Stock',
      'Ibuprofeno Base,Ibuprofeno,400 mg,Caja x 20,tableta,13.00,19',
    ]);
    await expect(useCase.execute(trabAConfirm.secret, phA, {
      bytes: otherFile, filename: 'otro.csv', mapping, idempotencyKey: idemKey,
    })).rejects.toBeInstanceOf(DirectImportConflictError);

    // Verificar en BD: conflicto de reserva intacto, no incluido intacto, movimiento con actor registrado
    const invRes = await db.query(
      `SELECT medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id = $1`,
      [phA]
    );
    const byMed = new Map(invRes.rows.map(r => [String(r.medicamento_id), r]));
    expect(Number(byMed.get(existingMedId)?.precio_centavos)).toBe(1250);
    expect(Number(byMed.get(existingMedId)?.cantidad_fisica)).toBe(360); // 18 cajas x 20 unidades base
    expect(Number(byMed.get(reservedMedId)?.cantidad_fisica)).toBe(120); // intacto (10 cajas x 12; 4 cajas=48 < 72 comprometidas)!
    expect(Number(byMed.get(untouchedMedId)?.cantidad_fisica)).toBe(400); // no incluido, intacto!

    const movs = await db.query(
      `SELECT actor_usuario_id, motivo FROM f02.movimiento WHERE farmacia_id = $1 AND motivo = $2`,
      [phA, `Importación directa ${executed.importacionId}`]
    );
    expect(movs.rows.length).toBe(2);
    expect(movs.rows.every(r => String(r.actor_usuario_id) === trabAConfirm.id)).toBe(true);
  });

  it('oculta producto «Por completar» en la búsqueda pública y lo publica al autocompletarse con principio activo', async () => {
    // El producto «jarabe sin principio» ya entró sin principio activo en la prueba anterior
    const hidden = await pool.query(
      `SELECT * FROM f03.search_public_offers_identity(ARRAY['jarabe','principio'], ARRAY[]::text[], NULL, NULL, 20)`
    );
    expect(hidden.rows.length).toBe(0);

    // Ahora el ADMINISTRADOR autorizado reimporta el producto incluyendo principio activo
    const { useCase } = makeDirectUseCase();
    const mapping = {
      nombre: 'Producto',
      principioActivo: 'Principio activo',
      concentracion: 'Concentración',
      presentacion: 'Presentación',
      formaFarmaceutica: 'Forma',
      precioReferencial: 'Precio',
      cantidadFisica: 'Stock',
    };
    const fileWithPa = csvBuffer([
      'Producto,Principio activo,Concentración,Presentación,Forma,Precio,Stock',
      'Jarabe Sin Principio,Dextrometorfano,100 ml,Frasco x 1,jarabe,22.00,9',
    ]);
    const res = await useCase.execute(adminAConfirm.secret, phA, {
      bytes: fileWithPa,
      filename: 'completar.csv',
      mapping,
      idempotencyKey: `idem-complete-${hex(8)}`,
    });
    expect(res.sinCambios).toBe(1);

    const visible = await pool.query(
      `SELECT * FROM f03.search_public_offers_identity(ARRAY['jarabe','principio'], ARRAY[]::text[], NULL, NULL, 20)`
    );
    expect(visible.rows.length).toBe(1);
    expect(String(visible.rows[0].principio_activo)).toBe('dextrometorfano');
  });

  it('rechaza lotes con más de 1000 productos nuevos sin escribir nada y permite importar FAR001 sintético (1000 nuevos)', async () => {
    const { useCase } = makeDirectUseCase();
    // 1001 productos nuevos -> error 400 sin escritura
    const lines = ['Producto,Precio,Stock', ...Array.from({ length: 1001 }, (_, i) => `Exceso Cat ${i + 1},10.00,5`)];
    await expect(useCase.execute(duenoA.secret, phA, {
      bytes: csvBuffer(lines),
      filename: 'exceso.csv',
      mapping: { nombre: 'Producto', precioReferencial: 'Precio', cantidadFisica: 'Stock' },
      idempotencyKey: `idem-over-${hex(8)}`,
    })).rejects.toBeInstanceOf(DirectImportInputError);

    // FAR001 sintético (1000 filas en hoja Medicamentos con prefijo x: y ruta absoluta /xl/tables/table1.xml)
    const far001Bytes = buildSyntheticFar001Xlsx(1000);
    const inspected = await inspectInventoryFile(far001Bytes, 'far001-sintetico.xlsx');
    const medSheet = inspected.sheets.find(s => s.name === 'Medicamentos')!;
    const farMapping = {
      codigo: 'Código producto',
      nombre: 'Principio activo',
      principioActivo: 'Principio activo',
      concentracion: 'Concentración',
      formaFarmaceutica: 'Forma farmacéutica',
      unidadesPorEnvase: 'Unidades por envase',
      precioReferencial: 'Precio envase (PEN)',
      moneda: 'Moneda',
      cantidadFisica: 'Stock simulado',
    };
    const farResult = await useCase.execute(duenoA.secret, phA, {
      bytes: far001Bytes,
      filename: 'far001-sintetico.xlsx',
      mapping: farMapping,
      selection: { sheet: medSheet.name, headerRow: medSheet.headerRows[0], digest: inspected.digest },
      idempotencyKey: `idem-far001-${hex(8)}`,
    });
    expect(farResult.estado).toBe('CONFIRMADA');
    expect(farResult.nuevosCatalogo).toBe(1000);
    expect(farResult.agregados).toBe(1000);
    expect(farResult.excluidas).toBe(0);
  }, 30_000);

  it('panel del admin lista importaciones sin precios ni stock, exige 2FA, y desactivar bloquea búsqueda, reservas y reactivación', async () => {
    const { useCase: adminUseCase, invalidate } = makeAdminUseCase();
    const { useCase: directUseCase } = makeDirectUseCase();

    // Sin 2FA -> 403 FALTA_SEGUNDO_FACTOR
    await expect(adminUseCase.listImports(revSinMfa.secret, { pagina: 1, tamano: 20 }))
      .rejects.toBeInstanceOf(AdminCatalogForbiddenError);

    // Dueño de farmacia no es revisor -> 403
    await expect(adminUseCase.listImports(duenoA.secret, { pagina: 1, tamano: 20 }))
      .rejects.toBeInstanceOf(AdminCatalogForbiddenError);

    // Revisor con 2FA ve la lista sin precios ni stock
    const page = await adminUseCase.listImports(revMfa.secret, { pagina: 1, tamano: 20, farmaciaId: phA });
    expect(page.items.length).toBeGreaterThanOrEqual(2);
    const jsonText = JSON.stringify(page);
    expect(jsonText).not.toContain('precioCentavos');
    expect(jsonText).not.toContain('cantidadFisica');

    const jarabe = page.items.flatMap(i => i.productosNuevos).find(p => p.nombre === 'jarabe sin principio');
    expect(jarabe).toBeTruthy();

    // Desactivar producto erróneo
    const deact = await adminUseCase.deactivateProduct(revMfa.secret, jarabe!.id, 'Producto de prueba erróneo en catálogo');
    expect(deact.estado).toBe('INACTIVO');
    expect(deact.yaDesactivado).toBe(false);
    expect(invalidate).toHaveBeenCalledTimes(1);

    // Auditoría registrada
    const audit = await db.query(
      `SELECT actor_id, accion, motivo FROM f02.medicamento_estado_auditoria WHERE medicamento_id = $1`,
      [jarabe!.id]
    );
    expect(audit.rows.length).toBe(1);
    expect(String(audit.rows[0].actor_id)).toBe(revMfa.id);

    // Sale de búsqueda pública (ni por principio activo único ni por nombre)
    const afterDeactSearch = await pool.query(
      `SELECT medicamento_id FROM f03.search_public_offers_identity(ARRAY['dextrometorfano'], ARRAY[]::text[], NULL, NULL, 20)`
    );
    expect(afterDeactSearch.rows.some(r => String(r.medicamento_id) === jarabe!.id)).toBe(false);
    expect(afterDeactSearch.rows.length).toBe(0);

    // f04.reserve_stock rechaza nueva reserva sobre producto desactivado (f04/011 -> 'Sin disponibilidad')
    const customer = await seedUser('cliente_res_034', {});
    const uow = new PgIdentityUnitOfWork(pool);
    await expect(
      uow.runWithClient(customer.secret, async (_tx, client, actorId) => {
        await client.query(`SELECT set_config('app.farmacia_id', $1, true)`, [phA]);
        return client.query(
          `SELECT f04.reserve_stock($1, $2, $3, 1, now() + interval '20 minutes', $4)`,
          [actorId, phA, jarabe!.id, randomUUID()]
        );
      })
    ).rejects.toThrow(/Sin disponibilidad/i);

    // Reimportar el producto desactivado NO lo reactiva: queda excluido como PRODUCTO_DESACTIVADO
    const mapping = {
      nombre: 'Producto',
      principioActivo: 'Principio activo',
      concentracion: 'Concentración',
      presentacion: 'Presentación',
      formaFarmaceutica: 'Forma',
      precioReferencial: 'Precio',
      cantidadFisica: 'Stock',
    };
    const reimportFile = csvBuffer([
      'Producto,Principio activo,Concentración,Presentación,Forma,Precio,Stock',
      'Jarabe Sin Principio,Dextrometorfano,100 ml,Frasco x 1,jarabe,25.00,15',
      'Ibuprofeno Base,Ibuprofeno,400 mg,Caja x 20,tableta,12.50,18',
    ]);
    const rePreview = await directUseCase.preview(duenoA.secret, phA, reimportFile, 'reimport.csv', mapping);
    expect(rePreview.filas[0].estado).toBe('EXCLUIDA');
    expect(rePreview.filas[0].motivoExclusion).toMatch(/desactivado/i);

    await directUseCase.execute(duenoA.secret, phA, {
      bytes: reimportFile,
      filename: 'reimport.csv',
      mapping,
      idempotencyKey: `idem-reimp-${hex(8)}`,
      confirmarExclusiones: { totalExcluidas: 1, confirmar: true },
    });

    const medState = await db.query(`SELECT estado FROM f02.medicamento WHERE id = $1`, [jarabe!.id]);
    expect(medState.rows[0].estado).toBe('INACTIVO');
  });
});
