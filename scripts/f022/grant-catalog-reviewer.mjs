/** F02.2 (spec 020) T007: concede «Revisar catálogo» (f02.catalogo_revisor) al revisor TEST de la DEMO manual.
 *  PREPARADO, NO EJECUTADO: requiere la autorización expresa de Andre (Puerta 5) y que la DEMO ya tenga f02/008.
 *  - Sin `--ejecutar`: SIMULACIÓN en una transacción de solo lectura (dice qué haría; no escribe nada).
 *  - Con `--ejecutar`: además exige F025_DEMO_SLOT=manual y --autorizado-por-andre=AAAA-MM-DD.
 *  Solo en la base TEST marcada del clúster F02.5; nunca farmafind_f01_test. Idempotente: si ya hay una concesión
 *  activa no agrega otra. No crea usuarios ni roles, no activa el segundo factor (lo hace el revisor en /mi-perfil)
 *  y no toca farmacias, inventario, reservas ni propuestas. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { assertF025ConnectedTarget } from '../f025/test-env.mjs';
import { localStateName } from '../f025/demo-slot.mjs';

const execute = process.argv.includes('--ejecutar');
const authorizedOn = process.argv.find(value => value.startsWith('--autorizado-por-andre='))?.split('=')[1];
if (execute) {
  assert.equal(process.env.F025_DEMO_SLOT, 'manual', 'Solo para la DEMO manual (F025_DEMO_SLOT=manual)');
  assert.match(authorizedOn ?? '', /^\d{4}-\d{2}-\d{2}$/, 'Falta --autorizado-por-andre=AAAA-MM-DD');
}
const dir = new URL('../../.cache/f025-docker/', import.meta.url);
const state = JSON.parse(readFileSync(new URL(localStateName('demo.local.json'), dir), 'utf8'));
assert.equal(state.kind, 'F025_TEST_DEMO_ONLY');
assert.notEqual(state.database, 'farmafind_f01_test');
const credential = JSON.parse(readFileSync(new URL(localStateName('credentials.local.json'), dir), 'utf8'));
const secret = readFileSync(new URL('postgres-password.txt', dir), 'utf8').trim();
const url = new URL(`postgresql://127.0.0.1:55431/${state.database}`);
url.username = 'f01_migrator'; url.password = secret;
const db = new Client({ connectionString: url.toString() }); await db.connect();
try {
  await assertF025ConnectedTarget(db, state.database);
  await db.query(execute ? 'BEGIN' : 'BEGIN READ ONLY');
  try {
    const ready = (await db.query(`SELECT to_regclass('f02.catalogo_revisor') IS NOT NULL AS ok,
      EXISTS (SELECT 1 FROM f02.schema_migrations WHERE filename='008_catalog_proposals.sql') AS migrated`)).rows[0];
    assert(ready.ok && ready.migrated, 'La base no tiene f02/008 (propuestas de catálogo); no se concede nada');
    const actor = (await db.query('SELECT id FROM f01.usuario WHERE email_canonico=$1 AND estado=\'ACTIVO\'',
      [credential.reviewer.email])).rows[0]?.id;
    assert(actor, 'Revisor TEST no existe o no está activo');
    const role = (await db.query(`SELECT count(*)::int AS n FROM f01.platform_role_assignment
      WHERE usuario_id=$1 AND role_code='ADMINISTRADOR_PLATAFORMA' AND estado='ACTIVA'`, [actor])).rows[0].n;
    assert.equal(role, 1, 'El revisor TEST no tiene ADMINISTRADOR_PLATAFORMA activo');
    const memberships = (await db.query('SELECT count(*)::int AS n FROM f01.usuario_farmacia WHERE usuario_id=$1', [actor])).rows[0].n;
    const mfa = (await db.query(`SELECT estado FROM f01.mfa_totp WHERE usuario_id=$1`, [actor])).rows[0]?.estado ?? 'SIN_ALTA';
    const existing = (await db.query(`SELECT id,approval_id,granted_at FROM f02.catalogo_revisor
      WHERE actor_id=$1 AND estado='ACTIVA'`, [actor])).rows[0];
    let grant = existing;
    if (!existing && execute) {
      const approval = (await db.query('SELECT integrity_hash FROM f01.privileged_approval WHERE id=$1',
        [state.reviewerApproval])).rows[0];
      assert(approval, 'Expediente BOOT-01 TEST ausente');
      grant = (await db.query(`INSERT INTO f02.catalogo_revisor(actor_id,approval_id,approval_sha256,reason)
        VALUES($1,$2,$3,$4) RETURNING id,approval_id,granted_at`, [actor, randomUUID(), approval.integrity_hash,
        `Revisión de catálogo DEMO TEST F02.2 (T007), autorizada por Andre el ${authorizedOn}`])).rows[0];
    }
    await db.query(execute ? 'COMMIT' : 'ROLLBACK');
    console.log(JSON.stringify({ modo: execute ? 'EJECUCION' : 'SIMULACION (solo lectura, nada escrito)',
      result: existing ? 'YA_EXISTIA' : execute ? 'CONCEDIDA' : 'SE_CONCEDERIA', grantId: grant?.id ?? null,
      reviewerMemberships: memberships, segundoFactor: mfa,
      aviso: mfa === 'ACTIVO' ? null : 'El revisor debe activar el segundo factor en /mi-perfil → «Seguridad» antes de poder revisar' }));
  } catch (error) { await db.query('ROLLBACK'); throw error; }
} finally { await db.end(); }
