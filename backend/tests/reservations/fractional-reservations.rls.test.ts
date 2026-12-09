import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgIdentityUnitOfWork } from '../../src/modules/usuarios/infrastructure/db/tenant-transaction.js';
import { PgReservationUnitOfWork } from '../../src/modules/reservas/infrastructure/reservation-unit-of-work.js';
import { CreateReservation } from '../../src/modules/reservas/application/create-reservation.js';
import { ListOwnReservations } from '../../src/modules/reservas/application/list-own-reservations.js';
import { ConfirmReservation } from '../../src/modules/reservas/application/confirm-reservation.js';
import { DeliverReservation } from '../../src/modules/reservas/application/deliver-reservation.js';
import { CancelReservation } from '../../src/modules/reservas/application/cancel-reservation.js';
import { PgExpirationWorker } from '../../src/modules/reservas/infrastructure/expiration-worker.js';

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F036C_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const group = baseUrlText ? describe : describe.skip;
const hex = (size: number) => randomBytes(size).toString('hex');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

group('Spec 036c · T021 reservas por nivel, inmutabilidad de precio, mínimo y concurrencia multinivel (PG efímero)', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let workerPool: Pool;
  let dbName = '';
  let runtimeRole = '';
  let workerRole = '';

  let phA = '';
  let duenoA = { id: '', secret: '' };
  let customer = { id: '', secret: '' };
  let medTab = '';
  let medJarabe = '';
  let medInactive = '';
  let medConc = '';

  async function connect(url: string) {
    const c = new Client({ connectionString: url });
    await c.connect();
    return c;
  }

  async function seedUser(alias: string, opts: { pharmacyId?: string; rol?: 'DUENO'; capabilities?: readonly string[] }) {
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
      for (const cap of opts.capabilities ?? []) {
        await db.query(
          `INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
           VALUES ($1, $2, $3, 'ACTIVA', $4)`,
          [m.rows[0].id, opts.pharmacyId, cap, id],
        );
      }
    }
    return { id, secret };
  }

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(url.pathname.slice(1))) {
      throw new Error('T021: solo clúster local TEST');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    runtimeRole = `f036c_res_rt_${suffix}`;
    workerRole = `f036c_res_wk_${suffix}`;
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
    const rtPass = hex(24), wkPass = hex(24);
    await db.query(`CREATE ROLE "${runtimeRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${rtPass}'`);
    await db.query(`GRANT f01_runtime TO "${runtimeRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${runtimeRole}"`);
    await db.query(`CREATE ROLE "${workerRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${wkPass}'`);
    await db.query(`GRANT f04_expiration_worker TO "${workerRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${workerRole}"`);

    const rtUrl = new URL(epUrl.toString()); rtUrl.username = runtimeRole; rtUrl.password = rtPass;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 25 });
    pool.on('error', () => {});
    const wkUrl = new URL(epUrl.toString()); wkUrl.username = workerRole; wkUrl.password = wkPass;
    workerPool = new Pool({ connectionString: wkUrl.toString(), max: 3 });
    workerPool.on('error', () => {});

    phA = randomUUID();
    await db.query(`INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES ($1, 'Botica T021', 'ACTIVA')`, [phA]);
    duenoA = await seedUser('dueno_t021', {
      pharmacyId: phA, rol: 'DUENO',
      capabilities: ['reservation.read', 'reservation.accept', 'reservation.deliver', 'reservation.settings'],
    });
    customer = await seedUser('cliente_t021', {});

    medTab = randomUUID(); medJarabe = randomUUID(); medInactive = randomUUID(); medConc = randomUUID();
    await db.query(
      `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado) VALUES
       ($1, 'paracetamol t021', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'no especificada', '', '', 'ACTIVO'),
       ($2, 'jarabe t021', 'ambroxol', '15 mg/5 ml', 'frasco x 120 ml', 'jarabe', 'no especificada', '', '', 'ACTIVO'),
       ($3, 'inactivo t021', 'ibuprofeno', '400 mg', 'tableta x 20', 'tableta', 'no especificada', '', '', 'INACTIVO'),
       ($4, 'concurrencia t021', 'naproxeno', '550 mg', 'tableta x 100', 'tableta', 'no especificada', '', '', 'ACTIVO')`,
      [medTab, medJarabe, medInactive, medConc],
    );
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at) VALUES
       ($1, $2, 8000, 100, 10, 1000, 260, 500, 0, now()),
       ($1, $3, 2200, 1, NULL, NULL, NULL, 10, 0, now()),
       ($1, $4, 1500, 20, NULL, NULL, 260, 200, 0, now()),
       ($1, $5, 9000, 100, 10, 1100, 250, 160, 0, now())`,
      [phA, medTab, medJarabe, medInactive, medConc],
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

  function services(clock = { now: () => new Date() }) {
    const uow = new PgReservationUnitOfWork(new PgIdentityUnitOfWork(pool));
    return {
      create: new CreateReservation(uow, clock, 20),
      own: new ListOwnReservations(uow),
      confirm: new ConfirmReservation(uow, clock),
      deliver: new DeliverReservation(uow, clock),
      cancel: new CancelReservation(uow, clock),
    };
  }

  it('reserva por FRACCION y UNIDAD, congela precio ante cambio posterior, distingue saleLevel en idempotencia y entrega/cancela en unidades_base', async () => {
    const svc = services();
    const idemFrac = `idem-frac-${hex(8)}`;
    const { reservation: rFrac, replay } = await svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medTab, quantity: 2, saleLevel: 'FRACCION', idempotencyKey: idemFrac,
    });
    expect(replay).toBe(false);
    expect(rFrac.saleLevel).toBe('FRACCION');
    expect(rFrac.saleLevelLabel).toBe('blíster');
    expect(rFrac.baseUnitFactor).toBe(10);
    expect(rFrac.baseUnits).toBe(20);
    expect(rFrac.unitPriceCents).toBe(1000);
    expect(rFrac.totalPriceCents).toBe(2000);

    // Repetición idempotente con mismo saleLevel -> replay=true; distinto saleLevel -> conflicto!
    const again = await svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medTab, quantity: 2, saleLevel: 'FRACCION', idempotencyKey: idemFrac,
    });
    expect(again.replay).toBe(true);
    expect(again.reservation.id).toBe(rFrac.id);
    await expect(svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medTab, quantity: 2, saleLevel: 'UNIDAD', idempotencyKey: idemFrac,
    })).rejects.toThrow(/Idempotencia/i);

    // Cambiar precio en inventario NO altera el precio congelado de la reserva existente
    await db.query(`UPDATE f02.inventario SET precio_fraccion_centavos = 1500 WHERE farmacia_id=$1 AND medicamento_id=$2`, [phA, medTab]);
    const ownDetail = await svc.own.detail(customer.secret, rFrac.id);
    expect(ownDetail?.unitPriceCents).toBe(1000);
    expect(ownDetail?.totalPriceCents).toBe(2000);

    // Confirmar y entregar rFrac -> descuenta exactamente 20 unidades base (500 -> 480, comprometido 20 -> 0)
    await svc.confirm.execute(duenoA.secret, phA, rFrac.id, `conf-${hex(8)}`);
    await svc.deliver.execute(duenoA.secret, phA, rFrac.id, `del-${hex(8)}`);
    const invAfterDeliver = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phA, medTab],
    );
    expect(Number(invAfterDeliver.rows[0].cantidad_fisica)).toBe(480);
    expect(Number(invAfterDeliver.rows[0].cantidad_comprometida)).toBe(0);

    // Reserva por UNIDAD (3 tabletas = 3 base) y cancelación -> libera 3 exactas
    const { reservation: rUnit } = await svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medTab, quantity: 3, saleLevel: 'UNIDAD', idempotencyKey: `unit-${hex(8)}`,
    });
    expect(rUnit.baseUnits).toBe(3);
    expect(rUnit.totalPriceCents).toBe(780);
    await svc.cancel.execute(customer.secret, rUnit.id, `canc-${hex(8)}`);
    const invAfterCancel = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phA, medTab],
    );
    expect(Number(invAfterCancel.rows[0].cantidad_fisica)).toBe(480);
    expect(Number(invAfterCancel.rows[0].cantidad_comprometida)).toBe(0);
  });

  it('rechaza nivel bajo mínimo de farmacia (D-04 = A), forma no fraccionable y producto INACTIVO; worker expira en unidades_base', async () => {
    const svc = services();

    // 1) Subir mínimo de farmacia a S/ 3.00 -> precio_unidad 260 queda bloqueado para reservar por UNIDAD
    await db.query(
      `INSERT INTO f02.configuracion_venta_farmacia(farmacia_id, precio_minimo_unidad_centavos, actualizado_por)
       VALUES ($1, 300, $2) ON CONFLICT (farmacia_id) DO UPDATE SET precio_minimo_unidad_centavos = 300`,
      [phA, duenoA.id],
    );
    await expect(svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medTab, quantity: 1, saleLevel: 'UNIDAD', idempotencyKey: `min-${hex(8)}`,
    })).rejects.toThrow(/Sin disponibilidad/i);

    // 2) Jarabe no permite FRACCION ni UNIDAD
    await expect(svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medJarabe, quantity: 1, saleLevel: 'FRACCION', idempotencyKey: `jar1-${hex(8)}`,
    })).rejects.toThrow(/Sin disponibilidad/i);
    await expect(svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medJarabe, quantity: 1, saleLevel: 'UNIDAD', idempotencyKey: `jar2-${hex(8)}`,
    })).rejects.toThrow(/Sin disponibilidad/i);

    // 3) Producto INACTIVO rechazado incluso por ENVASE
    await expect(svc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medInactive, quantity: 1, saleLevel: 'ENVASE', idempotencyKey: `inact-${hex(8)}`,
    })).rejects.toThrow(/Sin disponibilidad/i);

    // 4) Expiración libera unidades_base exactas (2 blísters = 20 base)
    const pastClock = { now: () => new Date(Date.now() - 30 * 60 * 1000) };
    const pastSvc = services(pastClock);
    await pastSvc.create.execute(customer.secret, {
      pharmacyId: phA, medicationId: medTab, quantity: 2, saleLevel: 'FRACCION', idempotencyKey: `exp-${hex(8)}`,
    });
    const worker = new PgExpirationWorker(workerPool as never);
    expect(await worker.run(new Date(), 10)).toBe(1);
    const inv = await db.query(
      `SELECT cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phA, medTab],
    );
    expect(Number(inv.rows[0].cantidad_comprometida)).toBe(0);
  });

  it('concurrencia multinivel (100 solicitudes paralelas ENVASE + FRACCION + UNIDAD sobre 160u): 0 sobreasignación y 0 stock negativo', async () => {
    // Restaurar mínimo a 250 para habilitar UNIDAD (250)
    await db.query(`UPDATE f02.configuracion_venta_farmacia SET precio_minimo_unidad_centavos = 250 WHERE farmacia_id=$1`, [phA]);
    const svc = services();
    const levels: readonly ('ENVASE' | 'FRACCION' | 'UNIDAD')[] = [
      ...Array.from({ length: 10 }, () => 'ENVASE' as const),
      ...Array.from({ length: 30 }, () => 'FRACCION' as const),
      ...Array.from({ length: 60 }, () => 'UNIDAD' as const),
    ];
    const results = await Promise.allSettled(
      levels.map((saleLevel, i) =>
        svc.create.execute(customer.secret, {
          pharmacyId: phA, medicationId: medConc, quantity: 1, saleLevel, idempotencyKey: `conc-${i}-${hex(6)}`,
        }),
      ),
    );
    expect(results.filter(r => r.status === 'fulfilled').length).toBeGreaterThan(0);

    const inv = await db.query(
      `SELECT cantidad_fisica, cantidad_comprometida FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2`,
      [phA, medConc],
    );
    const fisica = Number(inv.rows[0].cantidad_fisica);
    const comp = Number(inv.rows[0].cantidad_comprometida);
    expect(fisica).toBe(160);
    expect(comp).toBeGreaterThan(0);
    expect(comp).toBeLessThanOrEqual(160);

    const sum = await db.query(
      `SELECT COALESCE(SUM(unidades_base), 0)::int AS total FROM f04.reserva WHERE farmacia_id=$1 AND medicamento_id=$2 AND estado IN ('PENDIENTE','CONFIRMADA')`,
      [phA, medConc],
    );
    expect(Number(sum.rows[0].total)).toBe(comp);
  }, 30_000);
});
