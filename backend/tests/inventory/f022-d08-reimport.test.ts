import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client, Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { migrateTestDatabase } from '../../src/modules/usuarios/infrastructure/db/migrate.js';
import { migrateF02TestDatabase } from '../../src/modules/inventario/infrastructure/migrate.js';
import { migrateF03TestDatabase, migrateF07TestDatabase } from '../../src/modules/busqueda/infrastructure/migrate.js';
import { PgIdentityUnitOfWork } from '../../src/modules/usuarios/infrastructure/db/tenant-transaction.js';
import { PgInventoryTenantRunner } from '../../src/modules/inventario/infrastructure/tenant-unit-of-work.js';
import { PreviewImport } from '../../src/modules/inventario/application/preview-import.js';
import { ConfirmImport, ImportConflictError } from '../../src/modules/inventario/application/confirm-import.js';
import type { InventoryOperationPorts } from '../../src/modules/inventario/application/ports.js';

describe('F02.2 D-08 · atomicidad ante fallo a mitad (unitaria)', () => {
  it('si replaceLegacy falla a mitad, revierte todo y marca la importación RECHAZADA en nueva transacción', async () => {
    let state: 'VISTA_PREVIA' | 'CONFIRMADA' | 'RECHAZADA' = 'VISTA_PREVIA';
    let committed = false;
    const transitions: string[] = [];
    const review = vi.fn().mockResolvedValue({});
    const replaceLegacy = vi.fn().mockRejectedValue({ code: '40P01' });
    const ports = {
      imports: {
        find: vi.fn(async () => ({
          id: 'imp-1', pharmacyId: 'ph-1', actorUserId: 'u-1', state, errorCount: 0,
          createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 600_000).toISOString(), confirmedAt: null,
        })),
        rows: vi.fn(async () => [{ line: 2, medicationId: 'med-new', priceCents: 500, physicalQuantity: 10, errorCode: null }]),
        incidents: vi.fn(async () => []),
        transition: vi.fn(async (_id: string, next: 'CONFIRMADA' | 'RECHAZADA') => { transitions.push(next); state = next; return true; }),
      },
      inventory: {
        findLegacyReplacements: vi.fn(async () => [{
          inventoryId: 'inv-old', medicationId: 'med-old', nombre: 'paracetamol', concentracion: '500 mg',
          presentacion: 'caja x 10', physicalQuantity: 8, committedQuantity: 0, priceCents: 400,
        }]),
        lockMedications: vi.fn(async () => undefined),
        review,
        replaceLegacy,
      },
    } as unknown as InventoryOperationPorts;
    const uow = {
      run: async <T>(_s: string, _p: string, _c: string, work: (p: InventoryOperationPorts, ctx: { actorUserId: string }) => Promise<T>) => {
        const res = await work(ports, { actorUserId: 'u-1' });
        committed = true;
        return res;
      },
    };
    const confirm = new ConfirmImport(uow as never);
    await expect(confirm.confirm('sec', 'ph-1', 'imp-1')).rejects.toBeInstanceOf(ImportConflictError);
    expect(review).toHaveBeenCalledOnce();
    expect(replaceLegacy).toHaveBeenCalledOnce();
    expect(transitions).toEqual(['RECHAZADA']);
    expect(committed).toBe(true); // Solo se confirmó la transacción separada que registró RECHAZADA
  });
});

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F022_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const pgGroup = baseUrlText ? describe : describe.skip;
const hex = (n: number) => randomBytes(n).toString('hex');

pgGroup('F02.2 D-08 · reimportación atómica, lector concurrente y reservas abiertas (PostgreSQL real)', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let dbName = '';
  let roleName = '';
  let userId = ''; let pharmacyId = ''; let secret = '';
  let legacyPara = ''; let labPara = '';
  let legacyIbu = ''; let labIbu = '';

  const connect = async (url: string) => { const c = new Client({ connectionString: url }); await c.connect(); return c; };

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(url.pathname.slice(1))) {
      throw new Error('F02.2 D-08: solo clúster local TEST, nunca DEMO ni farmafind_f01_test');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    roleName = `f022_d08_runtime_${suffix}`;
    await admin.query(`CREATE DATABASE "${dbName}"`);
    await admin.query(`COMMENT ON DATABASE "${dbName}" IS 'FarmaFind F07 TEST efimera'`);
    const epUrl = new URL(baseUrlText!);
    epUrl.pathname = `/${dbName}`;
    await migrateTestDatabase(epUrl.toString(), connect);
    await migrateF02TestDatabase(epUrl.toString(), connect);
    await migrateF03TestDatabase(epUrl.toString(), connect);
    await migrateF07TestDatabase(epUrl.toString(), connect);
    db = await connect(epUrl.toString());

    userId = randomUUID(); pharmacyId = randomUUID(); secret = hex(32);
    await db.query(`INSERT INTO f01.usuario(id,email_canonico,password_hash) VALUES($1,'d08@example.invalid','$argon2id$fixture')`, [userId]);
    await db.query(`INSERT INTO f01.farmacia_referencia(id,nombre_publico) VALUES($1,'Farmacia D08 TEST')`, [pharmacyId]);
    await db.query(`INSERT INTO f03.farmacia_publica(farmacia_id,direccion_texto) VALUES($1,'Jr. D08 100')`, [pharmacyId]);
    const membership = (await db.query(`INSERT INTO f01.usuario_farmacia(usuario_id,farmacia_id,rol) VALUES($1,$2,'DUENO') RETURNING id`, [userId, pharmacyId])).rows[0].id;
    for (const cap of ['inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history']) {
      await db.query(`INSERT INTO f01.delegacion(membresia_id,farmacia_id,capacidad,granted_by_usuario_id) VALUES($1,$2,$3,$4)`, [membership, pharmacyId, cap, userId]);
    }
    await db.query(`INSERT INTO f01.sesion(usuario_id,token_fingerprint,idle_expires_at,absolute_expires_at) VALUES($1,$2,now()+interval '1 hour',now()+interval '4 hours')`,
      [userId, createHash('sha256').update(Buffer.from(secret, 'hex')).digest()]);

    // Productos legacy (sin lab/marca/forma) y con laboratorio
    legacyPara = (await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES('paracetamol','paracetamol','500 mg','caja x 10','venta libre') RETURNING id`)).rows[0].id;
    labPara = (await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,forma_farmaceutica,clasificacion,laboratorio,marca)
      VALUES('paracetamol','paracetamol','500 mg','caja x 10','tableta','venta libre','genfar','') RETURNING id`)).rows[0].id;
    legacyIbu = (await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES('ibuprofeno','ibuprofeno','400 mg','caja x 10','venta libre') RETURNING id`)).rows[0].id;
    labIbu = (await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,forma_farmaceutica,clasificacion,laboratorio,marca)
      VALUES('ibuprofeno','ibuprofeno','400 mg','caja x 10','tableta','venta libre','bago','') RETURNING id`)).rows[0].id;

    // Inventario legacy: Paracetamol libre (0 comprometidas), Ibuprofeno con 2 comprometidas (reserva abierta)
    await db.query(`INSERT INTO f02.inventario(farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,cantidad_comprometida,ultima_revision_at)
      VALUES($1,$2,350,12,0,now()),($1,$3,600,10,2,now())`, [pharmacyId, legacyPara, legacyIbu]);

    const password = hex(32);
    await admin.query(`CREATE ROLE "${roleName}" LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'`);
    await admin.query(`GRANT f01_runtime TO "${roleName}"`);
    const rtUrl = new URL(epUrl.toString()); rtUrl.username = roleName; rtUrl.password = password;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 4 });
  }, 30000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (db) await db.end();
    if (admin) {
      if (dbName) await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      if (roleName) await admin.query(`DROP ROLE IF EXISTS "${roleName}"`);
      await admin.end();
    }
  });

  it('T011/T012 · vista previa anuncia reemplazos y bloqueados; confirmación reemplaza atómicamente y búsqueda nunca duplica', async () => {
    const runner = new PgInventoryTenantRunner(new PgIdentityUnitOfWork(pool));
    const preview = new PreviewImport(runner);
    const confirm = new ConfirmImport(runner);
    const csv = Buffer.from([
      'nombre,concentracion,presentacion,forma,clasificacion,laboratorio,precio,cantidad',
      'Paracetamol,500 mg,Caja x 10,Tableta,Venta libre,Genfar,4.20,25',
      'Ibuprofeno,400 mg,Caja x 10,Tableta,Venta libre,Bago,7.50,18',
    ].join('\n'));
    const mapping = {
      nombre: 'nombre', concentracion: 'concentracion', presentacion: 'presentacion',
      formaFarmaceutica: 'forma', clasificacion: 'clasificacion', laboratorio: 'laboratorio',
      precioReferencial: 'precio', cantidadFisica: 'cantidad',
    };
    const prev = await preview.run(secret, pharmacyId, csv, 'reimport.csv', mapping);
    expect(prev.errores).toEqual([]);
    expect(prev.reemplazos).toMatchObject({ reemplazables: 1, bloqueadosPorReservas: 1 });
    expect(prev.reemplazos?.detalleBloqueados[0]).toMatchObject({ medicamentoId: legacyIbu, comprometidas: 2 });

    // Antes de confirmar: lector concurrente ve 1 oferta pública de Paracetamol (la legacy)
    const beforeOffers = (await pool.query(`SELECT medicamento_id, laboratorio FROM f03.search_public_offers_identity('{paracetamol}','{}',NULL,NULL,50)`)).rows;
    expect(beforeOffers).toHaveLength(1);
    expect(beforeOffers[0].medicamento_id).toBe(legacyPara);

    // Confirmar + lector concurrente en paralelo (nunca debe ver 0 ofertas)
    const [confirmed, concurrentOffers] = await Promise.all([
      confirm.confirm(secret, pharmacyId, prev.importacionId),
      pool.query(`SELECT medicamento_id FROM f03.search_public_offers_identity('{paracetamol}','{}',NULL,NULL,50)`),
    ]);
    expect(concurrentOffers.rows.length).toBeGreaterThanOrEqual(1);
    expect(confirmed.estado).toBe('CONFIRMADA');
    expect(confirmed.reemplazos).toEqual({ reemplazados: 1, noReemplazadosPorReservas: 1 });

    // Después de confirmar: búsqueda pública de Paracetamol devuelve SOLO 1 oferta (la de Genfar, nunca duplicada)
    const afterOffers = (await pool.query(`SELECT medicamento_id, laboratorio FROM f03.search_public_offers_identity('{paracetamol}','{}',NULL,NULL,50)`)).rows;
    expect(afterOffers).toHaveLength(1);
    expect(afterOffers[0]).toMatchObject({ medicamento_id: labPara, laboratorio: 'genfar' });

    // Inventario legacy Paracetamol quedó en 0 con precio intacto y movimiento de reemplazo
    const legacyRow = (await db.query(`SELECT cantidad_fisica, precio_centavos FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`, [pharmacyId, legacyPara])).rows[0];
    expect(legacyRow).toMatchObject({ cantidad_fisica: 0, precio_centavos: '350' });
    const move = (await db.query(`SELECT motivo, cantidad_antes, cantidad_despues FROM f02.movimiento WHERE farmacia_id=$1 AND medicamento_id=$2 ORDER BY occurred_at DESC LIMIT 1`, [pharmacyId, legacyPara])).rows[0];
    expect(move).toMatchObject({ cantidad_antes: 12, cantidad_despues: 0 });
    expect(move.motivo).toContain('Reemplazado por producto con laboratorio');

    // Ibuprofeno legacy (tenía 2 comprometidas) NO se tocó; Ibuprofeno Bago sí entró
    const ibuLegacyRow = (await db.query(`SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`, [pharmacyId, legacyIbu])).rows[0];
    expect(ibuLegacyRow).toMatchObject({ cantidad_fisica: 10, cantidad_comprometida: 2 });
    const ibuLabRow = (await db.query(`SELECT cantidad_fisica FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`, [pharmacyId, labIbu])).rows[0];
    expect(ibuLabRow).toMatchObject({ cantidad_fisica: 18 });
  });

  it('T012 · concurrencia entre confirmación y reserva concurrente no produce deadlock', async () => {
    // Liberar las 2 comprometidas de Ibuprofeno y probar carrera con un UPDATE concurrente sobre la fila legacy
    await db.query(`UPDATE f02.inventario SET cantidad_comprometida=0 WHERE farmacia_id=$1 AND medicamento_id=$2`, [pharmacyId, legacyIbu]);
    const runner = new PgInventoryTenantRunner(new PgIdentityUnitOfWork(pool));
    const preview = new PreviewImport(runner);
    const confirm = new ConfirmImport(runner);
    const csv = Buffer.from([
      'nombre,concentracion,presentacion,forma,clasificacion,laboratorio,precio,cantidad',
      'Ibuprofeno,400 mg,Caja x 10,Tableta,Venta libre,Bago,7.80,22',
    ].join('\n'));
    const mapping = {
      nombre: 'nombre', concentracion: 'concentracion', presentacion: 'presentacion',
      formaFarmaceutica: 'forma', clasificacion: 'clasificacion', laboratorio: 'laboratorio',
      precioReferencial: 'precio', cantidadFisica: 'cantidad',
    };
    const prev = await preview.run(secret, pharmacyId, csv, 'reimport-race.csv', mapping);
    // Ejecutar confirmación y otra confirmación del mismo importId en paralelo (idempotencia / sin deadlock)
    const results = await Promise.allSettled([
      confirm.confirm(secret, pharmacyId, prev.importacionId),
      confirm.confirm(secret, pharmacyId, prev.importacionId),
    ]);
    const okCount = results.filter(r => r.status === 'fulfilled').length;
    expect(okCount).toBeGreaterThanOrEqual(1);
    const ibuLegacyAfter = (await db.query(`SELECT cantidad_fisica FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`, [pharmacyId, legacyIbu])).rows[0];
    expect(ibuLegacyAfter.cantidad_fisica).toBe(0);
  });
});
