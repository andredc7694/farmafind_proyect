import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { migrateTestDatabase } from '../../src/modules/usuarios/infrastructure/db/migrate.js';
import { createLocalIdentityApp } from '../../src/identity-app.js';
import type { AccountMessage } from '../../src/modules/usuarios/application/account-messages.js';
import { Argon2PasswordHasher } from '../../src/modules/usuarios/infrastructure/argon2-password.js';

const baseUrl = process.env.F01_TEST_DATABASE_URL;
const group = baseUrl ? describe : describe.skip;
const origin = 'http://127.0.0.1:5173';
const password = 'clave-ficticia-segura-123';
type Agent = ReturnType<typeof request.agent>;

group('F01 019: invitación a un correo sin cuenta (HTTP + PostgreSQL, aislamiento entre farmacias)', () => {
  const sent: AccountMessage[] = [];
  let admin: Client; let database: Client; let composed: Awaited<ReturnType<typeof createLocalIdentityApp>>;
  let server: ReturnType<typeof composed.app.listen>;
  let databaseName = ''; let authRole = ''; let tenantRole = '';
  let pharmacyA: string; let pharmacyB: string; let hash: string;
  const ids: Record<string, string> = {};

  async function createUser(label: string, email: string) {
    ids[label] = randomUUID();
    await database.query('INSERT INTO f01.usuario(id,email_canonico,password_hash) VALUES($1,$2,$3)', [ids[label], email, hash]);
  }
  async function makeOwner(label: string, email: string, pharmacy: string) {
    await createUser(label, email);
    const membership = (await database.query(`INSERT INTO f01.usuario_farmacia(usuario_id,farmacia_id,rol) VALUES($1,$2,'DUENO') RETURNING id`, [ids[label], pharmacy])).rows[0];
    await database.query(`INSERT INTO f01.delegacion(membresia_id,farmacia_id,capacidad,granted_by_usuario_id) VALUES($1,$2,'membership.manage',$3)`, [membership.id, pharmacy, ids[label]]);
  }

  beforeAll(async () => {
    const base = new URL(baseUrl!);
    if (!/^\/farmafind_f01_test_[a-f0-9]{12}$/.test(base.pathname)) throw new Error('F01.1: solo fixture TEST marcado');
    admin = new Client({ connectionString: baseUrl }); await admin.connect();
    const suffix = randomBytes(6).toString('hex');
    databaseName = `farmafind_f01_test_${suffix}`; authRole = `f011_a2_${suffix}`; tenantRole = `f011_t2_${suffix}`;
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    base.pathname = `/${databaseName}`;
    database = new Client({ connectionString: base.toString() }); await database.connect();
    await migrateTestDatabase(base.toString(), async url => { const c = new Client({ connectionString: url }); await c.connect(); return c; });
    const authPassword = randomBytes(32).toString('hex'); const tenantPassword = randomBytes(32).toString('hex');
    await admin.query(`CREATE ROLE "${authRole}" LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${authPassword}'`);
    await admin.query(`CREATE ROLE "${tenantRole}" LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${tenantPassword}'`);
    await admin.query(`GRANT f01_auth TO "${authRole}"`); await admin.query(`GRANT f01_runtime TO "${tenantRole}"`);
    const auth = new URL(base); auth.username = authRole; auth.password = authPassword;
    const tenant = new URL(base); tenant.username = tenantRole; tenant.password = tenantPassword;
    hash = await new Argon2PasswordHasher().hash(password);
    pharmacyA = randomUUID(); pharmacyB = randomUUID();
    await database.query('INSERT INTO f01.farmacia_referencia(id,nombre_publico) VALUES($1,$2),($3,$4)', [pharmacyA, 'Farmacia ficticia Alfa', pharmacyB, 'Farmacia ficticia Beta']);
    await makeOwner('ownerA', 'dueno-alfa@example.test', pharmacyA);
    await makeOwner('ownerB', 'dueno-beta@example.test', pharmacyB);
    for (const [label, email] of [['ana', 'ana@example.test'], ['beto', 'beto@example.test'], ['carla', 'carla@example.test'], ['otro', 'otro@example.test']]) await createUser(label, email);
    composed = await createLocalIdentityApp({ authDatabaseUrl: auth.toString(), tenantDatabaseUrl: tenant.toString(),
      csrfKey: Buffer.alloc(32, 51), abuseKey: Buffer.alloc(32, 52), allowedOrigin: origin, cookieSecure: false,
      accountMessages: { deliver: async (message: AccountMessage) => { sent.push(message); } } },
    url => new Pool({ connectionString: url, max: 6 }));
    server = composed.app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
    if (composed) await composed.close();
    if (database) await database.end();
    if (admin) {
      if (databaseName) await admin.query(`DROP DATABASE "${databaseName}"`);
      if (authRole) await admin.query(`DROP ROLE "${authRole}"`);
      if (tenantRole) await admin.query(`DROP ROLE "${tenantRole}"`);
      await admin.end();
    }
  });

  const csrf = async (agent: Agent) => (await agent.get('/api/v1/auth/csrf').expect(200)).body.csrfToken as string;
  async function login(email: string): Promise<Agent> {
    const agent = request.agent(server);
    const token = await csrf(agent);
    await agent.post('/api/v1/auth/login').set('Origin', origin).set('X-CSRF-Token', token).send({ email, password }).expect(200);
    return agent;
  }
  async function send(agent: Agent, method: 'post' | 'put' | 'delete' | 'patch', path: string, body?: unknown) {
    const token = await csrf(agent);
    const call = agent[method](`/api/v1${path}`).set('Origin', origin).set('X-CSRF-Token', token);
    return body === undefined ? call : call.send(body as object);
  }
  const countInvitations = async (where: string, values: unknown[]) =>
    (await database.query(`SELECT count(*)::int AS n FROM f01.invitacion_personal WHERE ${where}`, values)).rows[0].n as number;

  const invitee = 'nueva.persona@example.test';
  const invite = async (owner: Agent, pharmacy: string, email: string) =>
    send(owner, 'post', `/pharmacies/${pharmacy}/staff/invitations`, { email });
  const listOf = async (owner: Agent, pharmacy: string) =>
    (await owner.get(`/api/v1/pharmacies/${pharmacy}/staff/invitations`).expect(200)).body as { id: string; destination: string; state: string }[];
  let ownerA: Agent; let ownerB: Agent; let idA = ''; let idB = '';

  it('guarda la invitación sin cuenta, envía el correo sin tokens y la respuesta no revela cuentas', async () => {
    ownerA = await login('dueno-alfa@example.test'); ownerB = await login('dueno-beta@example.test');
    const missing = await invite(ownerA, pharmacyA, ' Nueva.Persona@Example.test ');
    const existing = await invite(ownerA, pharmacyA, 'ana@example.test');
    expect(missing.status).toBe(202); expect(missing.body).toEqual({ resultado: 'CREADA' });
    expect(existing.text).toBe(missing.text);
    await new Promise(resolve => setTimeout(resolve, 50));
    const mail = sent.find(message => message.to === invitee)!;
    expect(mail).toMatchObject({ kind: 'INVITACION_PERSONAL', code: '', pharmacyName: 'Farmacia ficticia Alfa', link: `${origin}/identity` });
    const stored = await database.query('SELECT usuario_destino_id, correo_destino FROM f01.invitacion_personal WHERE correo_destino=$1', [invitee]);
    expect(stored.rows).toEqual([{ usuario_destino_id: null, correo_destino: invitee }]);
  });

  it('cada farmacia ve solo las suyas, enmascaradas; Beta no ve ni revoca las de Alfa', async () => {
    expect((await invite(ownerB, pharmacyB, invitee)).body).toEqual({ resultado: 'CREADA' });
    const a = await listOf(ownerA, pharmacyA); const b = await listOf(ownerB, pharmacyB);
    expect(a).toHaveLength(2); expect(b).toHaveLength(1);
    expect(b[0].destination).toBe('n***@example.test');
    expect(JSON.stringify([a, b])).not.toContain(invitee);
    idA = a.find(item => item.destination === 'n***@example.test')!.id; idB = b[0].id;
    await ownerB.get(`/api/v1/pharmacies/${pharmacyA}/staff/invitations`).expect(404);
    expect((await send(ownerB, 'delete', `/pharmacies/${pharmacyB}/staff/invitations/${idA}`)).status).toBe(404);
    expect((await send(ownerB, 'delete', `/pharmacies/${pharmacyA}/staff/invitations/${idA}`)).status).toBe(404);
  });

  it('avisa lo que pasó: repetida, propia y ya miembro; y repetir no duplica', async () => {
    expect((await invite(ownerA, pharmacyA, invitee)).body).toEqual({ resultado: 'YA_PENDIENTE' });
    expect((await invite(ownerA, pharmacyA, 'dueno-alfa@example.test')).body).toEqual({ resultado: 'CORREO_PROPIO' });
    await database.query(`INSERT INTO f01.usuario_farmacia(usuario_id,farmacia_id,rol) VALUES($1,$2,'TRABAJADOR')`, [ids.beto, pharmacyA]);
    expect((await invite(ownerA, pharmacyA, 'beto@example.test')).body).toEqual({ resultado: 'YA_MIEMBRO' });
    expect(await countInvitations('correo_destino=$1 AND farmacia_id=$2', [invitee, pharmacyA])).toBe(1);
  });

  it('una cuenta con ese correo SIN verificar no la ve ni puede aceptarla; verificado, sí', async () => {
    const anonymous = request.agent(server);
    const token = await csrf(anonymous);
    await anonymous.post('/api/v1/auth/register').set('Origin', origin).set('X-CSRF-Token', token)
      .send({ email: invitee, password }).expect(202);
    const person = await login(invitee);
    expect((await person.get('/api/v1/me/invitations').expect(200)).body).toEqual([]);
    expect((await send(person, 'post', `/me/invitations/${idA}/accept`)).status).toBe(404);
    expect((await send(person, 'post', `/me/invitations/${idA}/decline`)).status).toBe(404);
    // Repetir la invitación cuando ya hay cuenta no crea una segunda fila.
    expect((await invite(ownerA, pharmacyA, invitee)).body).toEqual({ resultado: 'YA_PENDIENTE' });

    const other = await login('otro@example.test');
    expect((await send(other, 'post', `/me/invitations/${idA}/accept`)).status).toBe(404);

    await database.query('UPDATE f01.usuario SET email_verificado_at=now() WHERE email_canonico=$1', [invitee]);
    const mine = (await person.get('/api/v1/me/invitations').expect(200)).body as { id: string; pharmacyName: string }[];
    expect(mine.map(item => item.pharmacyName).sort()).toEqual(['Farmacia ficticia Alfa', 'Farmacia ficticia Beta']);
    expect((await send(person, 'post', `/me/invitations/${idA}/accept`)).status).toBe(204);
    const memberships = await database.query(`SELECT m.farmacia_id, m.rol FROM f01.usuario_farmacia m
      JOIN f01.usuario u ON u.id=m.usuario_id WHERE u.email_canonico=$1`, [invitee]);
    expect(memberships.rows).toEqual([{ farmacia_id: pharmacyA, rol: 'TRABAJADOR' }]);
    expect((await send(person, 'post', `/me/invitations/${idB}/decline`)).status).toBe(204);
    expect(await countInvitations('usuario_destino_id IS NULL AND correo_destino=$1', [invitee])).toBe(0);
  });

  it('una invitación sin cuenta se puede revocar y vence; el rol de la aplicación no puede crearla por SQL', async () => {
    await invite(ownerA, pharmacyA, 'revocada@example.test');
    const row = (await database.query('SELECT id FROM f01.invitacion_personal WHERE correo_destino=$1', ['revocada@example.test'])).rows[0];
    expect((await send(ownerA, 'delete', `/pharmacies/${pharmacyA}/staff/invitations/${row.id}`)).status).toBe(204);
    await invite(ownerA, pharmacyA, 'vencida@example.test');
    await database.query(`UPDATE f01.invitacion_personal SET creada_at=now()-interval '8 days',expira_at=now()-interval '1 day' WHERE correo_destino=$1`, ['vencida@example.test']);
    expect((await invite(ownerA, pharmacyA, 'vencida@example.test')).body).toEqual({ resultado: 'CREADA' });
    const grants = await database.query(`SELECT has_column_privilege('f01_runtime','f01.invitacion_personal','correo_destino','INSERT') AS insert_email,
      has_column_privilege('f01_runtime','f01.invitacion_personal','usuario_destino_id','UPDATE') AS update_user,
      (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='f01_policy_owner') AS privileged`);
    expect(grants.rows[0]).toEqual({ insert_email: false, update_user: false, privileged: false });
  });
});
