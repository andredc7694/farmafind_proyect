/** F02.2 (spec 020): verificación con PostgreSQL REAL de los 4 SQL propuestos (aún sin aprobar), SOLO en bases efímeras.
 *  - `efimera`: crea una base TEST marcada en el clúster de pruebas (127.0.0.1:55431), aplica F01, F02, F03 y F07 de `main`,
 *    toma una foto del catálogo de la base, aplica f02_007 → f02_008 → f03_004 → f07_011 desde `specs/020-…/sql/`, compara y
 *    prueba identidad, validación fila por fila, propuestas Alfa/Beta, revisor con y sin segundo factor, vinculación D-09 y
 *    búsqueda. Borra la base al terminar.
 *  - `ensayo <base>`: sobre una COPIA ya restaurada (pg_restore) de la DEMO en una base efímera marcada: aplica las migraciones
 *    pendientes de `main`, toma conteos y claves, aplica los 4 SQL y compara (no borra la base: la borra quien la creó).
 *  Nunca farmafind_f01_test ni las bases de la DEMO. Solo datos ficticios. Requiere `npm --prefix backend run build`. */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { migrateTestDatabase } from '../../backend/dist/modules/usuarios/infrastructure/db/migrate.js';
import { migrateF02TestDatabase } from '../../backend/dist/modules/inventario/infrastructure/migrate.js';
import { migrateF03TestDatabase, migrateF07TestDatabase } from '../../backend/dist/modules/busqueda/infrastructure/migrate.js';

const { Client } = createRequire(new URL('../../backend/package.json', import.meta.url))('pg');
const FORBIDDEN = ['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60'];
const MARKER = 'FarmaFind F07 TEST efimera';
const SQL_DIR = new URL('../../specs/020-f022-identidad-producto-catalogo/sql/', import.meta.url);
export const DRAFTS = ['f02_007_product_identity.sql', 'f02_008_catalog_proposals.sql', 'f03_004_public_search_identity.sql',
  'f07_011_search_identity_location.sql'];
const secretFile = process.env.F022_SECRET_FILE ?? new URL('../../../f025-docker/postgres-password.txt', import.meta.url);
const secret = readFileSync(secretFile, 'utf8').trim();
const urlFor = name => { const url = new URL(`postgresql://127.0.0.1:55431/${name}`); url.username = 'f01_migrator'; url.password = secret; return url.toString(); };
const connect = async url => { const client = new Client({ connectionString: url }); await client.connect(); return client; };
const sha = text => createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex').toUpperCase();
const draftText = name => readFileSync(new URL(name, SQL_DIR), 'utf8');

let passed = 0;
const ok = (name, condition, detail) => {
  assert.ok(condition, `${name}${detail === undefined ? '' : ` · ${JSON.stringify(detail)}`}`); passed++; console.log(`  OK  ${name}`);
};
async function rejects(name, promise, code) {
  let got = null; try { await promise; } catch (error) { got = error.code ?? error.message; }
  ok(name, got === code, { esperado: code, obtenido: got });
}

/** Foto del catálogo de la base (lo que los SQL no deben cambiar salvo lo previsto). */
async function snapshot(client) {
  const rows = async sql => (await client.query(sql)).rows.map(row => JSON.stringify(row));
  return {
    politicas: await rows(`SELECT schemaname, tablename, policyname, permissive, cmd, roles::text, qual, with_check FROM pg_policies ORDER BY 1,2,3`),
    rls: await rows(`SELECT c.oid::regclass::text t, relrowsecurity, relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND relkind IN ('r','p') ORDER BY 1`),
    funciones: await rows(`SELECT p.oid::regprocedure::text f, pg_get_userbyid(p.proowner) owner, p.prosecdef, p.provolatile,
      array_to_string(p.proconfig, ';') config, p.proacl::text acl, md5(p.prosrc) src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') ORDER BY 1`),
    permisosTabla: await rows(`SELECT table_schema, table_name, grantee, privilege_type FROM information_schema.table_privileges
      WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3,4`),
    permisosColumna: await rows(`SELECT table_schema, table_name, column_name, grantee, privilege_type FROM information_schema.column_privileges
      WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3,4,5`),
    restricciones: await rows(`SELECT conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d FROM pg_constraint
      WHERE connamespace NOT IN ('pg_catalog'::regnamespace,'information_schema'::regnamespace) ORDER BY 1,2`),
    indices: await rows(`SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3`),
    disparadores: await rows(`SELECT tgrelid::regclass::text t, tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1,2`),
  };
}
const NEW_TABLES = /f02\.(catalogo_revisor|propuesta_lote|propuesta_producto|revision_lote|revision_muestra|catalogo_auditoria)\b|"tablename":"(catalogo_revisor|propuesta_lote|propuesta_producto|revision_lote|revision_muestra|catalogo_auditoria)"|"table_name":"(catalogo_revisor|propuesta_lote|propuesta_producto|revision_lote|revision_muestra|catalogo_auditoria)"/;
/** Compara las fotos: todo lo anterior sigue igual salvo dos restricciones reemplazadas a propósito; lo nuevo es solo lo previsto. */
function compareSnapshots(before, after) {
  const replaced = new Set(['medicamento_referencia_unica', 'importacion_incidencia_campo_destino_check']);
  // Único cambio admitido en funciones existentes: f022_catalog recibe EXECUTE sobre f02.can_inventory_action (lo usa
  // submit_catalog_proposals). Se quita esa entrada del ACL antes de comparar; el resto (dueño, cuerpo, permisos) debe ser igual.
  const withoutCatalogGrant = row => row.replace(/,f022_catalog=X\/[a-z0-9_]+/, '');
  for (const key of Object.keys(before)) {
    const kept = key === 'restricciones' ? before[key].filter(row => !replaced.has(JSON.parse(row).conname))
      : key === 'indices' ? before[key].filter(row => JSON.parse(row).indexname !== 'medicamento_referencia_unica') : before[key];
    const target = key === 'funciones' ? after[key].map(withoutCatalogGrant) : after[key];
    const missing = kept.filter(row => !target.includes(row));
    ok(`foto · ${key}: lo existente sigue igual (${kept.length})`, missing.length === 0, missing.slice(0, 3));
  }
  const added = key => after[key].filter(row => !before[key].includes(row));
  const unexpectedPolicies = added('politicas').filter(row => !/"policyname":"f022_/.test(row));
  ok('foto · solo se agregan políticas f022_* (para f022_catalog o lectura de f01_runtime)', unexpectedPolicies.length === 0, unexpectedPolicies);
  const newFns = added('funciones').map(row => JSON.parse(row).f).filter(f => f !== 'f02.can_inventory_action(uuid,text)').sort();
  ok('foto · funciones nuevas: solo las 7 previstas (ninguna existente cambia)', newFns.join() === ['f02.can_review_catalog(uuid)', 'f02.catalog_actor()',
    'f02.catalog_review_access()', 'f02.decide_catalog_proposals(uuid[],text,text,uuid,uuid)', 'f02.mark_catalog_sample(uuid,uuid,text)',
    'f02.start_catalog_review(uuid[])', 'f02.submit_catalog_proposals(uuid,uuid,jsonb)',
    'f03.search_public_offers_identity(text[],text[],bigint,bigint,integer)'].sort().join(), newFns);
  const tableGrants = added('permisosTabla').filter(row => !NEW_TABLES.test(row));
  const allowed = ['"table_name":"medicamento","grantee":"f022_catalog","privilege_type":"INSERT"', '"table_name":"medicamento","grantee":"f022_catalog","privilege_type":"SELECT"'];
  const extra = tableGrants.filter(row => !allowed.some(text => row.includes(text)));
  ok('foto · en tablas existentes, el único permiso de tabla nuevo es SELECT/INSERT del catálogo para f022_catalog', extra.length === 0, extra);
  const runtimeWrites = added('permisosTabla').concat(added('permisosColumna'))
    .filter(row => /"grantee":"f01_runtime"/.test(row) && !/"privilege_type":"SELECT"/.test(row));
  ok('foto · f01_runtime no recibe ningún permiso de escritura', runtimeWrites.length === 0, runtimeWrites);
}

async function applyDrafts(client) {
  const hashes = {};
  for (const name of DRAFTS) {
    const text = draftText(name); hashes[name] = sha(text);
    await client.query('BEGIN');
    try { await client.query(text); await client.query('COMMIT'); } catch (error) { await client.query('ROLLBACK'); throw new Error(`${name}: ${error.message}`); }
  }
  return hashes;
}

/** Ejecuta `work` como f01_runtime (sin bypass de RLS) con el contexto que fija la aplicación, en una transacción que se deshace
 *  o se confirma. Siempre en la MISMA conexión (reutilizada entre actores), como el pool de la aplicación. */
async function as(client, actor, farmacia, work, { commit = false } = {}) {
  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE f01_runtime');
    await client.query(`SELECT set_config('app.session_fingerprint',$1,true), set_config('app.actor_user_id',$2,true),
      set_config('app.farmacia_id',$3,true)`, [actor?.fingerprint ?? '', actor?.id ?? '', farmacia ?? '']);
    const result = await work();
    await client.query(commit ? 'COMMIT' : 'ROLLBACK');
    return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

async function ephemeral() {
  const database = `farmafind_f01_test_${randomBytes(6).toString('hex')}`;
  assert(!FORBIDDEN.includes(database));
  const admin = await connect(urlFor('farmafind_f025_cluster'));
  let db;
  try {
    assert.equal((await admin.query('SELECT current_database() AS d')).rows[0].d, 'farmafind_f025_cluster');
    await admin.query(`CREATE DATABASE "${database}"`);
    await admin.query(`COMMENT ON DATABASE "${database}" IS '${MARKER}'`);
    await admin.query(`REVOKE CONNECT ON DATABASE "${database}" FROM PUBLIC`);
    console.log(`Base efímera ${database}`);
    const url = urlFor(database);
    await migrateTestDatabase(url, connect); await migrateF02TestDatabase(url, connect);
    await migrateF03TestDatabase(url, connect); await migrateF07TestDatabase(url, connect);
    db = await connect(url);
    const q = async (sql, values = []) => (await db.query(sql, values)).rows;

    // ---- Datos ficticios previos (como la DEMO: catálogo sin laboratorio, inventario, importación) ----
    const user = async (email, platform = false) => {
      const id = (await q(`INSERT INTO f01.usuario(email_canonico,password_hash) VALUES($1,'$argon2id$solo-prueba') RETURNING id`, [email]))[0].id;
      const secretHex = randomBytes(32).toString('hex');
      const fingerprint = createHash('sha256').update(Buffer.from(secretHex, 'hex')).digest('hex');
      const session = (await q(`INSERT INTO f01.sesion(usuario_id,token_fingerprint,idle_expires_at,absolute_expires_at)
        VALUES($1,decode($2,'hex'),now()+interval '1 hour',now()+interval '4 hours') RETURNING id`, [id, fingerprint]))[0].id;
      if (platform) {
        const approval = randomUUID();
        await q(`INSERT INTO f01.privileged_approval(id,operation,target_usuario_id,role_code,reason,expires_at,integrity_hash)
          VALUES($1,'GRANT_PLATFORM_ROLE',$2,'ADMINISTRADOR_PLATAFORMA','Revisor ficticio de prueba',now()+interval '1 day',$3)`,
        [approval, id, randomBytes(32).toString('hex')]);
        await q(`INSERT INTO f01.platform_role_assignment(usuario_id,role_code,approval_id) VALUES($1,'ADMINISTRADOR_PLATAFORMA',$2)`, [id, approval]);
      }
      return { id, fingerprint, session };
    };
    const member = async (u, farmacia, rol, capabilities) => {
      const membership = (await q(`INSERT INTO f01.usuario_farmacia(usuario_id,farmacia_id,rol) VALUES($1,$2,$3) RETURNING id`, [u.id, farmacia, rol]))[0].id;
      for (const capability of capabilities) await q(`INSERT INTO f01.delegacion(membresia_id,farmacia_id,capacidad,granted_by_usuario_id)
        VALUES($1,$2,$3,$4)`, [membership, farmacia, capability, u.id]);
    };
    const alfa = (await q(`INSERT INTO f01.farmacia_referencia(nombre_publico) VALUES('Farmacia Alfa Ficticia') RETURNING id`))[0].id;
    const beta = (await q(`INSERT INTO f01.farmacia_referencia(nombre_publico) VALUES('Farmacia Beta Ficticia') RETURNING id`))[0].id;
    for (const [id, key] of [[alfa, 'alfa'], [beta, 'beta']])
      await q(`INSERT INTO f03.farmacia_publica(farmacia_id,direccion_texto,latitud,longitud) VALUES($1,$2,-13.16,-74.22)`, [id, `Jr. Ficticio ${key}`]);
    const ownerA = await user('dueno-alfa@example.invalid'); const ownerB = await user('dueno-beta@example.invalid');
    const workerA = await user('trabajador-alfa@example.invalid');
    const reviewer = await user('revisor-catalogo@example.invalid', true);
    const reviewerMember = await user('revisor-miembro@example.invalid', true);
    const all = ['inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history'];
    await member(ownerA, alfa, 'DUENO', all); await member(ownerB, beta, 'DUENO', all);
    await member(workerA, alfa, 'TRABAJADOR', ['inventory.read', 'inventory.import.preview']);
    await member(reviewerMember, alfa, 'TRABAJADOR', ['inventory.read']);
    const para = (await q(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES('paracetamol','paracetamol','500 mg','tabletas x 10','venta libre') RETURNING id`))[0].id;
    const amox = (await q(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES('amoxicilina','amoxicilina','500 mg','caja x 30','venta con receta') RETURNING id`))[0].id;
    for (const [farmacia, med, price] of [[alfa, para, 250], [alfa, amox, 3500], [beta, para, 270]])
      await q(`INSERT INTO f02.inventario(farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,cantidad_comprometida,ultima_revision_at)
        VALUES($1,$2,$3,10,0,now())`, [farmacia, med, price]);
    const keysSql = `SELECT (SELECT json_agg(x ORDER BY x) FROM (SELECT id::text||'|'||nombre||'|'||concentracion||'|'||presentacion||'|'||clasificacion x FROM f02.medicamento) m) med,
      (SELECT json_agg(x ORDER BY x) FROM (SELECT id::text||'|'||farmacia_id||'|'||medicamento_id||'|'||precio_centavos||'|'||cantidad_fisica x FROM f02.inventario) i) inv`;
    const keysBefore = (await q(keysSql))[0];
    const termsBefore = await q(`SELECT medicamento_id, farmacia_id, precio_centavos FROM f03.search_public_offers_terms('{paracetamol}','{}',NULL,NULL,200) ORDER BY 1,2`);
    const before = await snapshot(db);

    // ---- Aplicar los 4 SQL ----
    const hashes = await applyDrafts(db);
    console.log('SQL aplicados en orden:', JSON.stringify(hashes));
    const after = await snapshot(db);
    compareSnapshots(before, after);
    ok('datos · catálogo e inventario idénticos (ids, textos, precios y cantidades)', JSON.stringify((await q(keysSql))[0]) === JSON.stringify(keysBefore));
    ok('datos · los productos existentes quedan con forma, laboratorio y marca vacíos',
      (await q(`SELECT count(*)::int n FROM f02.medicamento WHERE forma_farmaceutica<>'' OR laboratorio<>'' OR marca<>''`))[0].n === 0);
    ok('búsqueda · la función de F03.2 da exactamente lo mismo que antes',
      JSON.stringify(await q(`SELECT medicamento_id, farmacia_id, precio_centavos FROM f03.search_public_offers_terms('{paracetamol}','{}',NULL,NULL,200) ORDER BY 1,2`)) === JSON.stringify(termsBefore));
    const role = (await q(`SELECT rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname='f022_catalog'`))[0];
    ok('seguridad · f022_catalog: sin login, sin superusuario y sin BYPASSRLS', role && !role.rolsuper && !role.rolbypassrls && !role.rolcanlogin, role);
    const forced = await q(`SELECT relname FROM pg_class WHERE relnamespace='f02'::regnamespace AND relname IN ('catalogo_revisor','propuesta_lote',
      'propuesta_producto','revision_lote','revision_muestra','catalogo_auditoria') AND relrowsecurity AND relforcerowsecurity`);
    ok('seguridad · las 6 tablas nuevas tienen RLS + FORCE', forced.length === 6, forced);
    ok('seguridad · ningún rol de la aplicación (todos los f0* salvo f01_migrator, el administrador del clúster de pruebas) tiene BYPASSRLS ni superusuario',
      (await q(`SELECT count(*)::int n FROM pg_roles WHERE rolname ~ '^f0' AND rolname<>'f01_migrator' AND (rolbypassrls OR rolsuper)`))[0].n === 0);

    // ---- Identidad (f02/007) ----
    const insertMed = (lab, forma = 'tableta', marca = '') => q(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion,
      forma_farmaceutica,laboratorio,marca) VALUES('ibuprofeno','ibuprofeno','400 mg','caja x 100','venta libre',$1,$2,$3) RETURNING id`, [forma, lab, marca]);
    await insertMed('genfar'); await insertMed('portugal');
    ok('identidad · el mismo producto con distinto laboratorio se admite', (await q(`SELECT count(*)::int n FROM f02.medicamento WHERE nombre='ibuprofeno'`))[0].n === 2);
    await rejects('identidad · la identidad completa repetida se rechaza', insertMed('genfar'), '23505');
    await rejects('identidad · forma fuera de la lista se rechaza', insertMed('otro', 'pastilla'), '23514');
    await rejects('identidad · laboratorio sin normalizar (mayúsculas) se rechaza', insertMed('Genfar Peru'), '23514');
    const constraints = (await q(`SELECT string_agg(conname, ',' ORDER BY conname) c FROM pg_constraint WHERE conrelid='f02.medicamento'::regclass AND contype='u'`))[0].c;
    ok('identidad · la unicidad vieja ya no existe y la nueva sí', constraints === 'medicamento_identidad_unica', constraints);
    await rejects('seguridad · f01_runtime no puede escribir el catálogo', as(db, ownerA, alfa, () => q(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES('x','x','1 mg','x','venta libre')`)), '42501');
    await rejects('seguridad · f01_runtime no puede cambiar el catálogo', as(db, ownerA, alfa, () => q(`UPDATE f02.medicamento SET laboratorio='x'`)), '42501');

    // ---- Propuestas con validación fila por fila (f02/008) ----
    const item = (fila, nombre, extra = {}) => ({ fila, nombre, principio_activo: nombre, concentracion: '250 mg', presentacion: 'caja x 20',
      forma: 'tableta', clasificacion: 'venta libre', laboratorio: 'Sierra  Farma', marca: '', ...extra });
    const batch = [
      item(2, 'Naproxeno'),
      item(3, 'Naproxeno', { laboratorio: 'Laboratorio Bago', codigo: 'MED-00003' }),
      item(4, 'Clotrimazol', { forma: 'pastilla' }),
      item(5, 'Loratadina', { principio_activo: '' }),
      item(6, 'Omeprazol', { forma: 'Cápsula' }),
      item(7, '\tDiclofenaco  Sódico ', { forma: ' Ungüento ' }),
      item('abc', 'Cetirizina'),
      'no soy una fila',
      { fila: 10, nombre: 'ibuprofeno', principio_activo: 'ibuprofeno', concentracion: '400 mg', presentacion: 'caja x 100', forma: 'tableta',
        clasificacion: 'venta libre', laboratorio: 'genfar' },
      item(11, 'Metformina', { sugerido: randomUUID() }),
      item(12, 'Losartan', { codigo: 'X'.repeat(61) }),
    ];
    const r1 = await as(db, ownerA, alfa, async () => (await q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [alfa, JSON.stringify(batch)]))[0], { commit: true });
    ok('propuestas · un lote con 6 filas malas NO se cae: guarda las buenas', r1.propuestas === 4 && r1.vinculadas === 1 && r1.excluidas === 6, r1);
    const motivos = r1.detalle.map(d => `${d.posicion}:${d.fila ?? '-'}:${d.motivo}`).join(' ');
    ok('propuestas · cada fila excluida trae su motivo', motivos === '3:4:FORMA_NO_VALIDA 4:5:PRINCIPIO_ACTIVO_REQUERIDO 7:-:FILA_NO_VALIDA 8:-:FILA_NO_VALIDA 10:11:SUGERIDO_NO_VALIDO 11:12:CODIGO_NO_VALIDO', motivos);
    const saved = await q(`SELECT nombre, forma_farmaceutica f, laboratorio l, estado, automatica FROM f02.propuesta_producto ORDER BY numero_fila`);
    ok('propuestas · forma con tilde/mayúscula se acepta normalizada y el texto se limpia (tabuladores y espacios)',
      saved.some(s => s.nombre === 'omeprazol' && s.f === 'capsula') && saved.some(s => s.nombre === 'diclofenaco sódico' && s.f === 'unguento')
      && saved.some(s => s.l === 'sierra farma'), saved);
    ok('propuestas · la identidad ya aprobada se vincula sola (D-09) sin pasar por el revisor', saved.some(s => s.nombre === 'ibuprofeno' && s.estado === 'YA_EXISTE' && s.automatica));
    ok('propuestas · el lote registra 6 excluidas', (await q(`SELECT excluidas FROM f02.propuesta_lote WHERE id=$1`, [r1.lote_id]))[0].excluidas === 6);
    const r2 = await as(db, ownerA, alfa, async () => (await q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [alfa, JSON.stringify(batch.slice(0, 2))]))[0], { commit: true });
    ok('propuestas · repetir una propuesta abierta se omite (no duplica)', r2.propuestas === 0 && r2.omitidas === 2, r2);
    const allBad = await as(db, ownerA, alfa, async () => (await q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [alfa, JSON.stringify([item(2, 'X', { forma: 'polvo mágico' })])]))[0]);
    ok('propuestas · un lote con todas las filas malas responde sin error (0 guardadas, 1 excluida)', allBad.propuestas === 0 && allBad.excluidas === 1, allBad);
    await rejects('propuestas · sin «confirmar importaciones» no se puede proponer', as(db, workerA, alfa, () => q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [alfa, JSON.stringify([item(2, 'X')])])), '42501');
    await rejects('aislamiento · Beta no puede proponer en nombre de Alfa', as(db, ownerB, alfa, () => q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [alfa, JSON.stringify([item(2, 'X')])])), '42501');
    await rejects('aislamiento · Beta no puede proponer para Alfa ni con su propio contexto', as(db, ownerB, beta, () => q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [alfa, JSON.stringify([item(2, 'X')])])), '42501');
    await rejects('seguridad · f01_runtime no puede insertar propuestas directamente', as(db, ownerA, alfa, () => q(`INSERT INTO f02.propuesta_producto(lote_id,farmacia_id,solicitante_id,nombre,principio_activo,concentracion,presentacion,clasificacion)
      VALUES($1,$2,$3,'x','xx','1','x','x')`, [r1.lote_id, alfa, ownerA.id])), '42501');
    ok('aislamiento · Alfa ve sus propuestas', (await as(db, ownerA, alfa, () => q(`SELECT id FROM f02.propuesta_producto`))).length === 5);
    ok('aislamiento · Beta (misma conexión reutilizada) no ve ninguna propuesta ni lote de Alfa',
      (await as(db, ownerB, beta, () => q(`SELECT id FROM f02.propuesta_producto UNION ALL SELECT id FROM f02.propuesta_lote`))).length === 0);
    ok('aislamiento · un trabajador de Alfa con vista previa ve las propuestas de su farmacia', (await as(db, workerA, alfa, () => q(`SELECT id FROM f02.propuesta_producto`))).length === 5);
    // Beta propone una identidad igual a una de Alfa (abierta): queda propuesta, no se vincula hasta que se apruebe.
    const rb = await as(db, ownerB, beta, async () => (await q(`SELECT * FROM f02.submit_catalog_proposals($1,NULL,$2::jsonb)`, [beta, JSON.stringify([item(2, 'Naproxeno')])]))[0], { commit: true });
    ok('propuestas · Beta propone la misma identidad que Alfa y queda abierta', rb.propuestas === 1 && rb.vinculadas === 0, rb);

    // ---- Revisor de catálogo y segundo factor ----
    const access = u => as(db, u, null, async () => (await q(`SELECT f02.catalog_review_access() a`))[0].a);
    const openIds = (await q(`SELECT id FROM f02.propuesta_producto WHERE farmacia_id=$1 AND estado='PROPUESTA' AND aviso IS NULL ORDER BY numero_fila`, [alfa])).map(r => r.id);
    ok('revisor · sin concesión: estado SIN_PERMISO', await access(reviewer) === 'SIN_PERMISO');
    ok('revisor · un dueño de farmacia: estado SIN_PERMISO', await access(ownerA) === 'SIN_PERMISO');
    await rejects('revisor · sin concesión no puede abrir una revisión', as(db, reviewer, null, () => q(`SELECT f02.start_catalog_review($1::uuid[])`, [openIds])), '42501');
    for (const u of [reviewer, reviewerMember])
      await q(`INSERT INTO f02.catalogo_revisor(actor_id,approval_id,approval_sha256,reason) VALUES($1,$2,$3,'Revisor de catálogo ficticio')`, [u.id, randomUUID(), randomBytes(32).toString('hex')]);
    ok('revisor · con concesión pero sin segundo factor en la sesión: FALTA_SEGUNDO_FACTOR', await access(reviewer) === 'FALTA_SEGUNDO_FACTOR');
    await rejects('revisor · sin segundo factor no puede abrir una revisión', as(db, reviewer, null, () => q(`SELECT f02.start_catalog_review($1::uuid[])`, [openIds])), '42501');
    ok('revisor · sin segundo factor no ve propuestas', (await as(db, reviewer, null, () => q(`SELECT id FROM f02.propuesta_producto`))).length === 0);
    await q(`UPDATE f01.sesion SET mfa_verificada_at=now() WHERE id IN ($1,$2)`, [reviewer.session, reviewerMember.session]);
    ok('revisor · con segundo factor verificado: LISTO', await access(reviewer) === 'LISTO');
    ok('revisor · ve las propuestas de las farmacias que revisa', (await as(db, reviewer, null, () => q(`SELECT id FROM f02.propuesta_producto`))).length === 6);
    ok('revisor · no ve inventario, precios ni importaciones', (await as(db, reviewer, null, () => q(`SELECT id FROM f02.inventario UNION ALL SELECT id FROM f02.importacion`))).length === 0);
    ok('revisor · un revisor que es miembro de Alfa no ve las propuestas de Alfa', (await as(db, reviewerMember, null, () => q(`SELECT id FROM f02.propuesta_producto WHERE farmacia_id=$1`, [alfa]))).length === 0);
    await rejects('revisor · un revisor miembro de Alfa no puede revisar a Alfa', as(db, reviewerMember, null, () => q(`SELECT f02.start_catalog_review($1::uuid[])`, [openIds])), '22023');
    const revision = await as(db, reviewer, null, async () => (await q(`SELECT f02.start_catalog_review($1::uuid[]) r`, [openIds]))[0].r, { commit: true });
    const sample = (await q(`SELECT propuesta_id FROM f02.revision_muestra WHERE revision_lote_id=$1`, [revision])).map(r => r.propuesta_id);
    ok(`revisor · muestra elegida por el servidor (${sample.length} de ${openIds.length}: todas si son menos de 10)`, sample.length === openIds.length);
    await rejects('revisor · no se aprueba en lote con la muestra sin revisar', as(db, reviewer, null, () => q(`SELECT * FROM f02.decide_catalog_proposals($1::uuid[],'APROBAR',NULL,NULL,$2)`, [openIds, revision])), '22023');
    for (const id of sample) await as(db, reviewer, null, () => q(`SELECT f02.mark_catalog_sample($1,$2,'CORRECTA')`, [revision, id]), { commit: true });
    const decided = await as(db, reviewer, null, async () => (await q(`SELECT * FROM f02.decide_catalog_proposals($1::uuid[],'APROBAR',NULL,NULL,$2)`, [openIds, revision]))[0], { commit: true });
    ok('revisor · aprueba en lote y la propuesta igual de Beta se vincula sola', decided.aprobadas === openIds.length && decided.automaticas === 1, decided);
    await rejects('revisor · una revisión usada no se reutiliza', as(db, reviewer, null, () => q(`SELECT * FROM f02.decide_catalog_proposals($1::uuid[],'APROBAR',NULL,NULL,$2)`, [openIds, revision])), '22023');
    const created = await q(`SELECT nombre, laboratorio, forma_farmaceutica FROM f02.medicamento WHERE nombre='naproxeno' ORDER BY laboratorio`);
    ok('revisor · el catálogo recibe los dos naproxenos (distinto laboratorio)', created.map(c => c.laboratorio).join() === 'laboratorio bago,sierra farma', created);
    const betaView = await as(db, ownerB, beta, () => q(`SELECT estado, automatica, medicamento_id IS NOT NULL med, farmacia_id FROM f02.propuesta_producto`));
    ok('D-09 · Beta ve solo su propuesta, vinculada al producto público', betaView.length === 1 && betaView[0].estado === 'YA_EXISTE' && betaView[0].automatica && betaView[0].med && betaView[0].farmacia_id === beta, betaView);
    ok('D-09 · Beta no ve auditoría, propuestas, lotes ni inventario de Alfa', (await as(db, ownerB, beta, () => q(`SELECT id FROM f02.catalogo_auditoria
      UNION ALL SELECT id FROM f02.propuesta_lote WHERE farmacia_id<>$1 UNION ALL SELECT id FROM f02.inventario WHERE farmacia_id<>$1`, [beta]))).length === 0);
    const pending = (await q(`SELECT id FROM f02.propuesta_producto WHERE estado='PROPUESTA' LIMIT 1`)).map(r => r.id);
    await rejects('revisor · rechazar sin motivo no se permite', as(db, reviewer, null, () => q(`SELECT * FROM f02.decide_catalog_proposals($1::uuid[],'RECHAZAR',NULL,NULL,NULL)`, [pending])), '22023');
    await q(`UPDATE f02.catalogo_revisor SET estado='REVOCADA', revoked_at=now() WHERE actor_id=$1`, [reviewer.id]);
    ok('revisor · la revocación vale de inmediato (SIN_PERMISO y sin propuestas visibles)', await access(reviewer) === 'SIN_PERMISO'
      && (await as(db, reviewer, null, () => q(`SELECT id FROM f02.propuesta_producto`))).length === 0);

    // ---- Búsqueda con laboratorio, marca y forma (f03/004 + f07/011) ----
    const brand = (await q(`INSERT INTO f02.medicamento(nombre,principio_activo,concentracion,presentacion,clasificacion,forma_farmaceutica,laboratorio,marca)
      VALUES('naproxeno','naproxeno','550 mg','caja x 10','venta libre','tableta','sierra farma','apronax') RETURNING id`))[0].id;
    await q(`INSERT INTO f02.inventario(farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,cantidad_comprometida,ultima_revision_at) VALUES($1,$2,990,5,0,now())`, [alfa, brand]);
    const search = words => as(db, null, null, () => q(`SELECT * FROM f03.search_public_offers_identity($1::text[],'{}',NULL,NULL,200)`, [words]));
    const byBrand = await search(['apronax']);
    ok('búsqueda · la marca basta para encontrar y devuelve laboratorio, marca y forma', byBrand.length === 1 && byBrand[0].marca === 'apronax'
      && byBrand[0].laboratorio === 'sierra farma' && byBrand[0].forma_farmaceutica === 'tableta', byBrand);
    ok('búsqueda · el laboratorio solo no basta (D-12)', (await search(['sierra'])).length === 0);
    ok('búsqueda · laboratorio suma coincidencias junto al nombre', (await search(['naproxeno', 'sierra'])).find(r => r.marca === 'apronax')?.coincidencias === 2);
    ok('búsqueda · sin ubicación verificada no hay coordenadas (F07)', byBrand[0].farmacia_latitud === null);
    await q(`UPDATE f03.farmacia_publica SET estado_ubicacion='PUBLICADA_VERIFICADA', ciudad='ayacucho', propuesta_por=$2, revisada_por=$3,
      fecha_verificacion=now() WHERE farmacia_id=$1`, [alfa, ownerA.id, reviewer.id]);
    ok('búsqueda · con ubicación verificada sí hay coordenadas', (await search(['apronax']))[0].farmacia_latitud !== null);
    console.log(`\nVerificación en base efímera: ${passed} comprobaciones correctas.`);
  } finally {
    if (db) await db.end();
    await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()`, [database]);
    const marker = (await admin.query(`SELECT shobj_description(oid,'pg_database') m FROM pg_database WHERE datname=$1`, [database])).rows[0]?.m;
    if (marker === MARKER) { await admin.query(`DROP DATABASE "${database}"`); console.log(`Base efímera ${database} borrada.`); }
    await admin.end();
  }
}

/** Ensayo sobre una copia restaurada de la DEMO (base efímera marcada, creada y borrada por quien la restauró). */
async function rehearsal(database) {
  assert.match(database ?? '', /^farmafind_f01_test_[a-f0-9]{12}$/); assert(!FORBIDDEN.includes(database), 'Base protegida: solo copias');
  const url = urlFor(database);
  const check = await connect(url);
  const marker = (await check.query(`SELECT shobj_description(oid,'pg_database') m FROM pg_database WHERE datname=current_database()`)).rows[0].m;
  await check.end();
  assert.equal(marker, MARKER, 'La copia debe estar marcada como TEST efímera');
  const pending = { f01: (await migrateTestDatabase(url, connect)).applied, f02: await migrateF02TestDatabase(url, connect),
    f03: await migrateF03TestDatabase(url, connect), f07: await migrateF07TestDatabase(url, connect) };
  console.log('Migraciones de main pendientes en la copia, aplicadas antes:', JSON.stringify(pending));
  const db = await connect(url);
  try {
    const q = async (sql, values = []) => (await db.query(sql, values)).rows;
    const tables = (await q(`SELECT n.nspname||'.'||c.relname t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE c.relkind='r' AND n.nspname ~ '^f0' ORDER BY 1`)).map(r => r.t);
    const counts = async () => { const out = {}; for (const t of tables) out[t] = (await q(`SELECT count(*)::int n FROM ${t}`))[0].n; return out; };
    const keys = async () => ({
      medicamento: (await q(`SELECT md5(string_agg(id::text||nombre||concentracion||presentacion||clasificacion||coalesce(principio_activo,''), ',' ORDER BY id)) h FROM f02.medicamento`))[0].h,
      inventario: (await q(`SELECT md5(string_agg(id::text||farmacia_id||medicamento_id||precio_centavos||cantidad_fisica||cantidad_comprometida, ',' ORDER BY id)) h FROM f02.inventario`))[0].h,
      movimientos: (await q(`SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) h FROM f02.movimiento t`))[0].h,
      reservas: (await q(`SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) h FROM f04.reserva t`))[0].h,
      importaciones: (await q(`SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) h FROM f02.importacion t`))[0].h,
      filasImportacion: (await q(`SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) h FROM f02.importacion_fila t`))[0].h,
    });
    const countsBefore = await counts(); const keysBefore = await keys();
    const hashes = await applyDrafts(db);
    console.log('SQL aplicados sobre la copia:', JSON.stringify(hashes));
    const countsAfter = await counts(); const keysAfter = await keys();
    const changed = tables.filter(t => countsBefore[t] !== countsAfter[t]);
    ok(`copia · conteos iguales en las ${tables.length} tablas existentes (${Object.values(countsBefore).reduce((a, b) => a + b, 0)} filas)`, changed.length === 0, changed);
    for (const [key, value] of Object.entries(keysBefore)) ok(`copia · claves y valores iguales: ${key}`, keysAfter[key] === value, key);
    const empty = (await q(`SELECT count(*)::int n, count(*) FILTER (WHERE forma_farmaceutica='' AND laboratorio='' AND marca='')::int vacios FROM f02.medicamento`))[0];
    ok(`copia · ${empty.n} productos, todos con forma, laboratorio y marca vacíos`, empty.n === empty.vacios, empty);
    const sample = (await q(`SELECT nombre FROM f02.medicamento WHERE principio_activo IS NOT NULL ORDER BY nombre LIMIT 1`))[0]?.nombre;
    if (sample) {
      const word = sample.split(' ')[0];
      const terms = await as(db, null, null, () => q(`SELECT count(*)::int n FROM f03.search_public_offers_terms($1::text[],'{}',NULL,NULL,200)`, [[word]]));
      const identity = await as(db, null, null, () => q(`SELECT count(*)::int n FROM f03.search_public_offers_identity($1::text[],'{}',NULL,NULL,200)`, [[word]]));
      ok(`copia · la búsqueda nueva da los mismos resultados que la actual («${word}»: ${terms[0].n})`, terms[0].n === identity[0].n, { terms, identity });
    }
    console.log(`\nEnsayo sobre la copia: ${passed} comprobaciones correctas.`);
  } finally { await db.end(); }
}

const mode = process.argv[2];
if (mode === 'efimera') await ephemeral();
else if (mode === 'ensayo') await rehearsal(process.argv[3]);
else if (mode === 'hashes') for (const name of DRAFTS) console.log(sha(draftText(name)), name);
else throw new Error('Uso: node scripts/f022/verify-sql.mjs efimera | ensayo <copia> | hashes');
