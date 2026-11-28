/**
 * F01.3 (spec 027): verificación de la migración f01/017_remove_avatar.sql.
 *   node scripts/f01/verify-017.mjs efimera      → crea una base TEST efímera desde F01_TEST_DATABASE_URL, aplica 001–016,
 *                                                  siembra perfiles con avatar, toma una foto completa del catálogo,
 *                                                  aplica 017, compara y borra la base. Nunca toca otra base.
 *   node scripts/f01/verify-017.mjs comprobar <base> → SOLO LECTURA (transacción READ ONLY) sobre una base TEST ya migrada
 *                                                  (p. ej. la DEMO después de aplicar 017). Necesita F01_TEST_DATABASE_URL
 *                                                  del mismo clúster para las credenciales del migrador.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { Client } from 'pg';
import { applyMigrationFiles } from '../../backend/dist/modules/usuarios/infrastructure/db/migrate.js';

const marked = /^farmafind_f01_test_[a-f0-9]{12}$/;
const admin = new URL(process.env.F01_TEST_DATABASE_URL ?? '');
assert(admin.hostname === '127.0.0.1' && marked.test(admin.pathname.slice(1)), 'F01_TEST_DATABASE_URL: base TEST marcada en loopback');
const urlFor = database => { const url = new URL(admin); url.pathname = `/${database}`; return url.toString(); };
const connect = async url => { const client = new Client({ connectionString: url }); await client.connect(); return client; };
const directory = new URL('../../backend/migrations/f01/', import.meta.url);
const files = readdirSync(directory).filter(name => name.endsWith('.sql')).sort()
  .map(filename => ({ filename, sql: readFileSync(new URL(filename, directory), 'utf8') }));
assert.equal(files.at(-1).filename, '017_remove_avatar.sql');

/** Foto del catálogo de todo lo que la migración NO debe cambiar (más el estado del perfil). */
async function snapshot(client) {
  const rows = async sql => (await client.query(sql)).rows;
  return {
    politicas: await rows(`SELECT schemaname, tablename, policyname, permissive, cmd, roles::text, qual, with_check FROM pg_policies ORDER BY 1,2,3`),
    rls: await rows(`SELECT c.oid::regclass::text t, relrowsecurity, relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND relkind IN ('r','p') ORDER BY 1`),
    funciones: await rows(`SELECT p.oid::regprocedure::text f, pg_get_userbyid(p.proowner) owner, p.prosecdef, p.provolatile,
      array_to_string(p.proconfig, ';') config, p.proacl::text acl FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') ORDER BY 1`),
    cuerpos: await rows(`SELECT p.oid::regprocedure::text f, md5(p.prosrc) src, pg_get_function_result(p.oid) result
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') ORDER BY 1`),
    permisosTabla: await rows(`SELECT table_schema, table_name, grantee, privilege_type FROM information_schema.table_privileges
      WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3,4`),
    permisosColumna: await rows(`SELECT table_schema, table_name, column_name, grantee, privilege_type FROM information_schema.column_privileges
      WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3,4,5`),
    columnas: await rows(`SELECT table_schema, table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
      WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3`),
    restricciones: await rows(`SELECT conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d FROM pg_constraint
      WHERE connamespace NOT IN ('pg_catalog'::regnamespace,'information_schema'::regnamespace) ORDER BY 1,2`),
    indices: await rows(`SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1,2,3`),
    disparadores: await rows(`SELECT tgrelid::regclass::text t, tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1,2`),
    vistas: await rows(`SELECT schemaname, viewname, md5(definition) d FROM pg_views WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1,2`),
    roles: await rows(`SELECT rolname, rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname ~ '^f0' ORDER BY 1`),
  };
}

const sinAvatar = list => list.filter(row => !JSON.stringify(row).toLowerCase().includes('avatar'));
const mismos = (label, before, after) => { assert.deepEqual(after, before, `Cambió ${label}`); console.log(`  igual: ${label} (${before.length})`); };
const profileFns = new Set(['f01.get_own_profile()', 'f01.update_own_profile(jsonb)']);

async function postChecks(client) {
  const one = async sql => (await client.query(sql)).rows[0];
  assert.equal((await one(`SELECT count(*)::int n FROM information_schema.columns WHERE column_name ILIKE '%avatar%'
    AND table_schema NOT IN ('pg_catalog','information_schema')`)).n, 0, 'queda una columna avatar');
  assert.equal((await one(`SELECT count(*)::int n FROM pg_constraint WHERE conname ILIKE '%avatar%'`)).n, 0, 'queda un CHECK del avatar');
  assert.equal((await one(`SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND (p.prosrc ~* 'avatar' OR pg_get_function_result(p.oid) ~* 'avatar')`)).n, 0,
  'queda una función con el avatar');
  const fn = await one(`SELECT pg_get_userbyid(proowner) owner, prosecdef, array_to_string(proconfig,';') config, proacl::text acl
    FROM pg_proc WHERE oid='f01.get_own_profile()'::regprocedure`);
  const upd = await one(`SELECT pg_get_userbyid(proowner) owner, prosecdef, array_to_string(proconfig,';') config, proacl::text acl
    FROM pg_proc WHERE oid='f01.update_own_profile(jsonb)'::regprocedure`);
  for (const value of [fn, upd]) {
    assert.equal(value.prosecdef, true); assert.equal(value.config, 'search_path=pg_catalog, f01');
    assert.equal(value.acl, `{${value.owner}=X/${value.owner},f01_auth=X/${value.owner}}`);
  }
  assert.equal(fn.owner, upd.owner);
  const update = await one(`SELECT string_agg(column_name, ',' ORDER BY column_name) c FROM information_schema.column_privileges
    WHERE table_schema='f01' AND table_name='perfil_usuario' AND grantee='f01_runtime' AND privilege_type='UPDATE'`);
  assert.equal(update.c, 'nombre,notif_reservas,notif_seguridad,telefono,tema,updated_at');
  assert.equal((await one(`SELECT count(*)::int n FROM pg_policies WHERE schemaname='f01' AND tablename='perfil_usuario'`)).n, 3);
  console.log('  comprobaciones posteriores: correctas (sin columna, CHECK ni funciones con avatar; dueño, SECURITY DEFINER,');
  console.log('  search_path y permisos de las dos funciones; UPDATE por columna sin avatar; 3 políticas de perfil)');
}

async function ephemeral() {
  const database = `farmafind_f01_test_${randomBytes(6).toString('hex')}`;
  const base = await connect(admin.toString());
  await base.query(`CREATE DATABASE "${database}"`);
  await base.query(`COMMENT ON DATABASE "${database}" IS 'FarmaFind F07 TEST efimera'`);
  const client = await connect(urlFor(database));
  try {
    const previous = await applyMigrationFiles(client, files.slice(0, -1));
    assert.equal(previous.applied.at(-1), '016_profile.sql');
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const [i, id] of ids.entries()) await client.query('INSERT INTO f01.usuario(id,email_canonico,password_hash) VALUES($1,$2,$3)',
      [id, `perfil${i}@example.test`, '$argon2id$solo-prueba']);
    await client.query(`INSERT INTO f01.perfil_usuario(usuario_id,nombre,telefono,avatar_preset,tema,notif_reservas,notif_seguridad) VALUES
      ($1,'Ana Ficticia','+51 999 111 222',4,'OSCURO',false,true),($2,'Beto Ficticio',NULL,12,'CLARO',true,false),($3,NULL,NULL,NULL,'SISTEMA',true,true)`, ids);
    const datosAntes = (await client.query(`SELECT usuario_id,nombre,telefono,tema,notif_reservas,notif_seguridad,updated_at
      FROM f01.perfil_usuario ORDER BY usuario_id`)).rows;
    const conAvatar = (await client.query('SELECT count(avatar_preset)::int n FROM f01.perfil_usuario')).rows[0].n;
    const before = await snapshot(client);
    const result = await applyMigrationFiles(client, files);
    assert.deepEqual(result.applied, ['017_remove_avatar.sql']);
    const after = await snapshot(client);
    console.log(`Base efímera ${database}: 017 aplicada (con ${conAvatar} perfiles con avatar sembrados).`);
    mismos('políticas RLS', before.politicas, after.politicas);
    mismos('RLS/FORCE de las tablas', before.rls, after.rls);
    mismos('dueño, seguridad, search_path y permisos de todas las funciones', before.funciones, after.funciones);
    mismos('cuerpo y resultado de las demás funciones', before.cuerpos.filter(r => !profileFns.has(r.f)), after.cuerpos.filter(r => !profileFns.has(r.f)));
    mismos('permisos de tabla', before.permisosTabla, after.permisosTabla);
    mismos('permisos de columna (salvo avatar)', sinAvatar(before.permisosColumna), after.permisosColumna);
    mismos('columnas (salvo avatar)', sinAvatar(before.columnas), after.columnas);
    mismos('restricciones (salvo el CHECK del avatar)', sinAvatar(before.restricciones), after.restricciones);
    mismos('índices', before.indices, after.indices); mismos('disparadores', before.disparadores, after.disparadores);
    mismos('vistas', before.vistas, after.vistas); mismos('roles', before.roles, after.roles);
    assert.equal(before.columnas.length - after.columnas.length, 1, 'debe desaparecer exactamente una columna');
    assert.equal(before.restricciones.length - after.restricciones.length, 1, 'debe desaparecer exactamente un CHECK');
    const datosDespues = (await client.query(`SELECT usuario_id,nombre,telefono,tema,notif_reservas,notif_seguridad,updated_at
      FROM f01.perfil_usuario ORDER BY usuario_id`)).rows;
    mismos('resto de datos de los perfiles', datosAntes, datosDespues);
    await postChecks(client);
    const again = await applyMigrationFiles(client, files);
    assert.deepEqual(again.applied, []); console.log('  idempotente: una segunda pasada no aplica nada');
  } finally {
    await client.end();
    await base.query(`DROP DATABASE "${database}"`);
    await base.end();
    console.log(`Base efímera ${database} borrada.`);
  }
}

async function readOnly(database) {
  assert(marked.test(database ?? '') && database !== 'farmafind_f01_test', 'Base TEST marcada requerida');
  const client = await connect(urlFor(database));
  try {
    await client.query('BEGIN TRANSACTION READ ONLY');
    console.log(`Comprobación de ${database} (READ ONLY):`);
    assert.equal((await client.query(`SELECT count(*)::int n FROM f01.schema_migrations WHERE filename='017_remove_avatar.sql'`)).rows[0].n, 1, '017 no aplicada');
    await postChecks(client);
  } finally { await client.query('ROLLBACK').catch(() => undefined); await client.end(); }
}

/** Ensayo sobre una COPIA restaurada (pg_restore) de una base con datos: aplica las migraciones F01 pendientes y compara. */
async function rehearsal(database) {
  assert(marked.test(database ?? ''), 'Base TEST marcada requerida');
  for (const forbidden of ['farmafind_f01_test', ...(process.env.F013_PROTECTED ?? '').split(',').filter(Boolean)]) {
    assert.notEqual(database, forbidden, `${database} está protegida: el ensayo solo se hace sobre una copia`);
  }
  const client = await connect(urlFor(database));
  try {
    const conAvatar = (await client.query('SELECT count(avatar_preset)::int n, count(*)::int total FROM f01.perfil_usuario')).rows[0];
    const datosAntes = (await client.query(`SELECT usuario_id,nombre,telefono,tema,notif_reservas,notif_seguridad,updated_at
      FROM f01.perfil_usuario ORDER BY usuario_id`)).rows;
    const before = await snapshot(client);
    const result = await applyMigrationFiles(client, files);
    assert.deepEqual(result.applied, ['017_remove_avatar.sql'], 'solo debe faltar la 017');
    const after = await snapshot(client);
    console.log(`Ensayo en ${database}: 017 aplicada (${conAvatar.total} perfiles, ${conAvatar.n} con avatar que se pierden).`);
    mismos('políticas RLS', before.politicas, after.politicas); mismos('RLS/FORCE de las tablas', before.rls, after.rls);
    mismos('dueño, seguridad, search_path y permisos de todas las funciones', before.funciones, after.funciones);
    mismos('cuerpo y resultado de las demás funciones', before.cuerpos.filter(r => !profileFns.has(r.f)), after.cuerpos.filter(r => !profileFns.has(r.f)));
    mismos('permisos de tabla', before.permisosTabla, after.permisosTabla);
    mismos('permisos de columna (salvo avatar)', sinAvatar(before.permisosColumna), after.permisosColumna);
    mismos('columnas (salvo avatar)', sinAvatar(before.columnas), after.columnas);
    mismos('restricciones (salvo el CHECK del avatar)', sinAvatar(before.restricciones), after.restricciones);
    mismos('índices', before.indices, after.indices); mismos('disparadores', before.disparadores, after.disparadores);
    mismos('vistas', before.vistas, after.vistas); mismos('roles', before.roles, after.roles);
    mismos('resto de datos de los perfiles', datosAntes, (await client.query(`SELECT usuario_id,nombre,telefono,tema,notif_reservas,
      notif_seguridad,updated_at FROM f01.perfil_usuario ORDER BY usuario_id`)).rows);
    await postChecks(client);
  } finally { await client.end(); }
}

/** Prueba la reversión en una base efímera: 001–016 → foto → 017 → reversión → la foto (sin datos) debe ser idéntica. */
async function revertTest() {
  const revert = readFileSync(new URL('../../specs/027-f013-eliminar-avatar/sql/017_revert_avatar.sql', import.meta.url), 'utf8');
  const database = `farmafind_f01_test_${randomBytes(6).toString('hex')}`;
  const base = await connect(admin.toString());
  await base.query(`CREATE DATABASE "${database}"`);
  await base.query(`COMMENT ON DATABASE "${database}" IS 'FarmaFind F07 TEST efimera'`);
  const client = await connect(urlFor(database));
  try {
    await applyMigrationFiles(client, files.slice(0, -1));
    const before = await snapshot(client);
    const tracked = (await client.query('SELECT filename FROM f01.schema_migrations ORDER BY 1')).rows;
    await applyMigrationFiles(client, files);
    await client.query(revert);
    const after = await snapshot(client);
    console.log(`Reversión probada en ${database}:`);
    for (const key of Object.keys(before)) {
      const norm = list => key === 'columnas' ? list.map(({ table_schema, table_name, column_name, data_type, is_nullable, column_default }) =>
        ({ table_schema, table_name, column_name, data_type, is_nullable, column_default })) : list;
      mismos(key, norm(before[key]), norm(after[key]));
    }
    mismos('migraciones registradas', tracked, (await client.query('SELECT filename FROM f01.schema_migrations ORDER BY 1')).rows);
  } finally {
    await client.end(); await base.query(`DROP DATABASE "${database}"`); await base.end();
    console.log(`Base efímera ${database} borrada.`);
  }
}

const mode = process.argv[2];
if (mode === 'revertir-efimera') await revertTest();
else if (mode === 'efimera') await ephemeral();
else if (mode === 'comprobar') await readOnly(process.argv[3]);
else if (mode === 'ensayo') await rehearsal(process.argv[3]);
else throw new Error('Uso: node scripts/f01/verify-017.mjs efimera | comprobar <base> | ensayo <copia>');
