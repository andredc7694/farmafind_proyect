import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { migrateTestDatabase } from '../../src/modules/usuarios/infrastructure/db/migrate.js';
import { migrateF02TestDatabase } from '../../src/modules/inventario/infrastructure/migrate.js';
import { migrateF03TestDatabase, migrateF07TestDatabase } from '../../src/modules/busqueda/infrastructure/migrate.js';
import { PgIdentityUnitOfWork } from '../../src/modules/usuarios/infrastructure/db/tenant-transaction.js';

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F022_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const group = baseUrlText ? describe : describe.skip;
const hex = (size: number) => randomBytes(size).toString('hex');

group('F02.2 · migraciones, conservación de datos y matriz RLS Alfa/Beta', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let dbName = '';
  let roleName = '';
  let userAlfa = ''; let userBeta = ''; let revNoMfa = ''; let revMfa = ''; let revMemberAlfa = '';
  let phAlfa = ''; let phBeta = '';
  let secAlfa = ''; let secBeta = ''; let secRevNoMfa = ''; let secRevMfa = ''; let secRevMember = '';
  let revGrantId = '';
  let appliedF02: readonly string[] = [];
  let appliedF03: readonly string[] = [];
  let appliedF07: readonly string[] = [];

  async function connect(url: string) {
    const c = new Client({ connectionString: url });
    await c.connect();
    return c;
  }

  function uow() {
    return new PgIdentityUnitOfWork(pool);
  }

  async function asUser<T>(_userId: string, secretHex: string, pharmacyId: string | undefined, fn: (c: { query: Pool['query'] }) => Promise<T>) {
    return uow().runWithClient(secretHex, async (identity, client, actor) => {
      if (pharmacyId) await identity.useAuthorizedPharmacy(actor, pharmacyId);
      return fn(client as unknown as { query: Pool['query'] });
    });
  }

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    const targetName = url.pathname.slice(1);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(targetName)) {
      throw new Error('F02.2: solo clúster local TEST, nunca DEMO ni farmafind_f01_test');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    roleName = `f022_test_runtime_${suffix}`;
    await admin.query(`CREATE DATABASE "${dbName}"`);
    await admin.query(`COMMENT ON DATABASE "${dbName}" IS 'FarmaFind F07 TEST efimera'`);
    const epUrl = new URL(baseUrlText!);
    epUrl.pathname = `/${dbName}`;
    await migrateTestDatabase(epUrl.toString(), connect);
    appliedF02 = await migrateF02TestDatabase(epUrl.toString(), connect);
    appliedF03 = await migrateF03TestDatabase(epUrl.toString(), connect);
    appliedF07 = await migrateF07TestDatabase(epUrl.toString(), connect);
    db = await connect(epUrl.toString());

    userAlfa = randomUUID(); userBeta = randomUUID();
    revNoMfa = randomUUID(); revMfa = randomUUID(); revMemberAlfa = randomUUID();
    phAlfa = randomUUID(); phBeta = randomUUID();
    secAlfa = hex(32); secBeta = hex(32); secRevNoMfa = hex(32); secRevMfa = hex(32); secRevMember = hex(32);

    await db.query(`INSERT INTO f01.usuario(id,email_canonico,password_hash) VALUES
      ($1,'alfa@example.invalid','$argon2id$fixture'),
      ($2,'beta@example.invalid','$argon2id$fixture'),
      ($3,'rev-nomfa@example.invalid','$argon2id$fixture'),
      ($4,'rev-mfa@example.invalid','$argon2id$fixture'),
      ($5,'rev-member@example.invalid','$argon2id$fixture')`,
      [userAlfa, userBeta, revNoMfa, revMfa, revMemberAlfa]);
    await db.query(`INSERT INTO f01.farmacia_referencia(id,nombre_publico) VALUES
      ($1,'Alfa F022 TEST'),($2,'Beta F022 TEST')`, [phAlfa, phBeta]);

    for (const [u, ph, sec] of [[userAlfa, phAlfa, secAlfa], [userBeta, phBeta, secBeta]]) {
      const m = (await db.query(`INSERT INTO f01.usuario_farmacia(usuario_id,farmacia_id,rol)
        VALUES($1,$2,'DUENO') RETURNING id`, [u, ph])).rows[0].id;
      for (const cap of ['inventory.import.preview', 'inventory.import.confirm', 'inventory.read', 'inventory.history']) {
        await db.query(`INSERT INTO f01.delegacion(membresia_id,farmacia_id,capacidad,granted_by_usuario_id)
          VALUES($1,$2,$3,$4)`, [m, ph, cap, u]);
      }
      await db.query(`INSERT INTO f01.sesion(usuario_id,token_fingerprint,idle_expires_at,absolute_expires_at)
        VALUES($1,$2,now()+interval '1 hour',now()+interval '4 hours')`,
        [u, createHash('sha256').update(Buffer.from(sec, 'hex')).digest()]);
    }

    // Revisores de catálogo: rol plataforma + concesión.
    for (const [u, sec, mfa] of [[revNoMfa, secRevNoMfa, false], [revMfa, secRevMfa, true], [revMemberAlfa, secRevMember, true]] as const) {
      const approvalId = randomUUID();
      const approvalHash = hex(32);
      await db.query(`INSERT INTO f01.privileged_approval(id,operation,target_usuario_id,role_code,reason,expires_at,integrity_hash)
        VALUES($1,'GRANT_PLATFORM_ROLE',$2,'ADMINISTRADOR_PLATAFORMA','Revisor TEST efímero F02.2',now()+interval '1 day',$3)`,
        [approvalId, u, approvalHash]);
      await db.query(`INSERT INTO f01.platform_role_assignment(usuario_id,role_code,approval_id,estado)
        VALUES($1,'ADMINISTRADOR_PLATAFORMA',$2,'ACTIVA')`, [u, approvalId]);
      const g = (await db.query(`INSERT INTO f02.catalogo_revisor(actor_id,approval_id,approval_sha256,reason)
        VALUES($1,$2,$3,'Revisor TEST efímero F02.2') RETURNING id`, [u, randomUUID(), approvalHash])).rows[0].id;
      if (u === revMfa) revGrantId = g;
      await db.query(`INSERT INTO f01.sesion(usuario_id,token_fingerprint,idle_expires_at,absolute_expires_at,mfa_verificada_at)
        VALUES($1,$2,now()+interval '1 hour',now()+interval '4 hours',$3)`,
        [u, createHash('sha256').update(Buffer.from(sec, 'hex')).digest(), mfa ? new Date() : null]);
    }
    // revMemberAlfa es miembro de Alfa (no puede revisar propuestas de Alfa)
    await db.query(`INSERT INTO f01.usuario_farmacia(usuario_id,farmacia_id,rol) VALUES($1,$2,'TRABAJADOR')`,
      [revMemberAlfa, phAlfa]);

    // Inventario privado de Alfa para verificar que el revisor nunca lo lee
    const medLegacy = (await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES('paracetamol','paracetamol','500 mg','caja x 10','venta libre') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO f02.inventario(farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,cantidad_comprometida,ultima_revision_at)
      VALUES($1,$2,450,20,0,now())`, [phAlfa, medLegacy]);

    const password = hex(32);
    await admin.query(`CREATE ROLE "${roleName}" LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'`);
    await admin.query(`GRANT f01_runtime TO "${roleName}"`);
    const rtUrl = new URL(epUrl.toString());
    rtUrl.username = roleName; rtUrl.password = password;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 1 });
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

  it('T003 · aplica 007/008 de F02, 004 de F03 y 011 de F07 con hashes aprobados', () => {
    expect(appliedF02).toContain('007_product_identity.sql');
    expect(appliedF02).toContain('008_catalog_proposals.sql');
    expect(appliedF03).toContain('004_public_search_identity.sql');
    expect(appliedF07).toContain('011_search_identity_location.sql');
  });

  it('T004 · la unicidad nueva admite distinto laboratorio/marca/forma y rechaza duplicado exacto', async () => {
    const a = await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,forma_farmaceutica,clasificacion,laboratorio,marca)
      VALUES('paracetamol','paracetamol','500 mg','caja x 10','tableta','venta libre','genfar','') RETURNING id`);
    const b = await db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,forma_farmaceutica,clasificacion,laboratorio,marca)
      VALUES('paracetamol','paracetamol','500 mg','caja x 10','tableta','venta libre','bago','panadol') RETURNING id`);
    expect(a.rows[0].id).not.toBe(b.rows[0].id);
    await expect(db.query(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,forma_farmaceutica,clasificacion,laboratorio,marca)
      VALUES('paracetamol','paracetamol','500 mg','caja x 10','tableta','venta libre','genfar','')`))
      .rejects.toMatchObject({ code: '23505' });
  });

  it('T006 · propuestas Alfa/Beta con conexión reutilizada, validación fila por fila y D-09', async () => {
    // Alfa envía 2 válidas y 1 con forma inválida
    const subAlfa = await asUser(userAlfa, secAlfa, phAlfa, c => c.query(
      'SELECT * FROM f02.submit_catalog_proposals($1, NULL, $2::jsonb)',
      [phAlfa, JSON.stringify([
        { fila: 2, nombre: 'Ibuprofeno', principio_activo: 'ibuprofeno', concentracion: '400 mg', presentacion: 'caja x 20', forma: 'tableta', clasificacion: 'venta libre', laboratorio: 'Genfar', marca: '' },
        { fila: 3, nombre: 'Amoxicilina', principio_activo: 'amoxicilina', concentracion: '500 mg', presentacion: 'caja x 10', forma: 'capsula', clasificacion: 'con receta', laboratorio: 'Bago', marca: 'Amoxal' },
        { fila: 4, nombre: 'Mala Forma', principio_activo: 'x', concentracion: '10 mg', presentacion: 'caja x 1', forma: 'desconocida', clasificacion: 'venta libre', laboratorio: 'Lab', marca: '' },
      ])]));
    expect(subAlfa.rows[0]).toMatchObject({ propuestas: 2, vinculadas: 0, omitidas: 0, excluidas: 1 });
    expect(subAlfa.rows[0].detalle).toEqual([{ posicion: 3, fila: 4, motivo: 'PRINCIPIO_ACTIVO_REQUERIDO' }]);

    // Beta propone el mismo Ibuprofeno de Genfar
    const subBeta = await asUser(userBeta, secBeta, phBeta, c => c.query(
      'SELECT * FROM f02.submit_catalog_proposals($1, NULL, $2::jsonb)',
      [phBeta, JSON.stringify([
        { fila: 2, nombre: 'ibuprofeno', principio_activo: 'ibuprofeno', concentracion: '400 mg', presentacion: 'caja x 20', forma: 'tableta', clasificacion: 'venta libre', laboratorio: 'genfar', marca: '' },
      ])]));
    expect(subBeta.rows[0]).toMatchObject({ propuestas: 1, vinculadas: 0, omitidas: 0, excluidas: 0 });

    // Aislamiento Alfa/Beta en el mismo pool max:1
    const alfaRows = await asUser(userAlfa, secAlfa, phAlfa, c => c.query('SELECT id, farmacia_id FROM f02.propuesta_producto'));
    const betaRows = await asUser(userBeta, secBeta, phBeta, c => c.query('SELECT id, farmacia_id FROM f02.propuesta_producto'));
    expect(alfaRows.rows.every(r => r.farmacia_id === phAlfa)).toBe(true);
    expect(alfaRows.rows).toHaveLength(2);
    expect(betaRows.rows.every(r => r.farmacia_id === phBeta)).toBe(true);
    expect(betaRows.rows).toHaveLength(1);

    // Revisor sin MFA
    const noMfaAccess = await asUser(revNoMfa, secRevNoMfa, undefined, c => c.query('SELECT f02.catalog_review_access() AS a'));
    expect(noMfaAccess.rows[0].a).toBe('FALTA_SEGUNDO_FACTOR');
    const noMfaVisible = await asUser(revNoMfa, secRevNoMfa, undefined, c => c.query('SELECT id FROM f02.propuesta_producto'));
    expect(noMfaVisible.rows).toHaveLength(0);

    // Revisor miembro de Alfa solo ve Beta
    const memberVisible = await asUser(revMemberAlfa, secRevMember, undefined, c => c.query('SELECT farmacia_id FROM f02.propuesta_producto'));
    expect(memberVisible.rows.every(r => r.farmacia_id === phBeta)).toBe(true);

    // Revisor con MFA: LISTO, no lee inventario, aprueba Alfa en lote con muestra y D-09 vincula a Beta
    const mfaAccess = await asUser(revMfa, secRevMfa, undefined, c => c.query('SELECT f02.catalog_review_access() AS a'));
    expect(mfaAccess.rows[0].a).toBe('LISTO');
    const revInv = await asUser(revMfa, secRevMfa, undefined, c => c.query('SELECT id FROM f02.inventario'));
    expect(revInv.rows).toHaveLength(0);

    // Escritura directa del catálogo denegada
    await expect(asUser(revMfa, secRevMfa, undefined, c => c.query(
      `INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion) VALUES('x','xx','1','1','venta libre')`)))
      .rejects.toMatchObject({ code: '42501' });

    const alfaIds = alfaRows.rows.map(r => r.id);
    const revId = (await asUser(revMfa, secRevMfa, undefined, c => c.query(
      'SELECT f02.start_catalog_review($1::uuid[]) AS id', [alfaIds]))).rows[0].id;
    const sample = (await asUser(revMfa, secRevMfa, undefined, c => c.query(
      'SELECT propuesta_id FROM f02.revision_muestra WHERE revision_lote_id=$1', [revId]))).rows;
    expect(sample).toHaveLength(2);
    for (const row of sample) {
      await asUser(revMfa, secRevMfa, undefined, c => c.query(
        `SELECT f02.mark_catalog_sample($1,$2,'CORRECTA')`, [revId, row.propuesta_id]));
    }
    const decided = (await asUser(revMfa, secRevMfa, undefined, c => c.query(
      `SELECT * FROM f02.decide_catalog_proposals($1::uuid[],'APROBAR',NULL,NULL,$2)`, [alfaIds, revId]))).rows[0];
    expect(decided).toMatchObject({ aprobadas: 2, rechazadas: 0, vinculadas: 0, automaticas: 1 });

    // Beta quedó vinculada sola (D-09) sin ver nada de Alfa
    const betaAfter = (await asUser(userBeta, secBeta, phBeta, c => c.query(
      'SELECT estado, automatica, medicamento_id, farmacia_id FROM f02.propuesta_producto'))).rows;
    expect(betaAfter).toHaveLength(1);
    expect(betaAfter[0]).toMatchObject({ estado: 'YA_EXISTE', automatica: true, farmacia_id: phBeta });
    expect(betaAfter[0].medicamento_id).toBeTruthy();

    // Revocación inmediata del revisor
    await db.query(`UPDATE f02.catalogo_revisor SET estado='REVOCADA', revoked_at=now() WHERE id=$1`, [revGrantId]);
    const revokedAccess = await asUser(revMfa, secRevMfa, undefined, c => c.query('SELECT f02.catalog_review_access() AS a'));
    expect(revokedAccess.rows[0].a).toBe('SIN_PERMISO');
    const revokedRows = await asUser(revMfa, secRevMfa, undefined, c => c.query('SELECT id FROM f02.propuesta_producto'));
    expect(revokedRows.rows).toHaveLength(0);
  });
});
