/** F01.1 — recorridos de navegador sobre un fixture TEST efímero con datos ficticios (T053). */
import { test, expect as baseExpect } from '@playwright/test';
const expect = baseExpect.configure({ timeout: 20000 }); // Argon2id (64 MiB) es lento si el equipo está cargado
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Por defecto la DEMO local (5173); E2E_BASE_URL permite apuntar a una copia temporal.
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
test.use({ baseURL, serviceWorkers: 'block', screenshot: 'only-on-failure' });
test.describe.configure({ mode: 'serial', timeout: 90000 });

const env = name => { const value = process.env[name]; if (!value) throw new Error(`Falta ${name}`); return value; };
const owner = { email: env('F011_OWNER_EMAIL'), password: env('F011_OWNER_PASSWORD') };
const ownerB = { email: env('F011_OWNER_B_EMAIL'), password: env('F011_OWNER_B_PASSWORD') };
const client = { email: env('F011_CLIENT_EMAIL'), password: env('F011_CLIENT_PASSWORD') };
const admin = { email: env('F011_ADMIN_EMAIL'), password: env('F011_ADMIN_PASSWORD') };
const workerAlias = `alfa.caja${Date.now().toString(36)}`.slice(0, 20);
const workerPassword = 'Clave-Definitiva-Trabajador-1';
const newClientPassword = 'Clave-Restablecida-Cliente-2';
const state = {};

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Decode(text) {
  let bits = 0; let value = 0; const out = [];
  for (const char of text) { value = (value << 5) | alphabet.indexOf(char); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function totp(secret, stepOffset = 0) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + stepOffset));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest(); const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}
async function mailFor(to, kind) {
  for (let attempt = 0; attempt < 60; attempt++) {
    let text = ''; try { text = readFileSync(`${env('F011_MAILBOX_DIR')}/mailbox.jsonl`, 'utf8'); } catch { /* aún sin mensajes */ }
    const found = text.split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(entry => entry.to === to && entry.kind === kind);
    if (found.length) return found[found.length - 1];
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`No llegó ${kind} para ${to}`);
}
async function open(page) {
  await page.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  // El servidor de desarrollo puede reiniciar la página al optimizar dependencias: un reintento acotado.
  try { await page.goto('/identity'); } catch { await page.goto('/identity'); }
}
async function login(page, identifier, password) {
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await form.getByLabel('Usuario o correo electrónico').fill(identifier);
  await form.getByLabel('Contraseña').fill(password);
  await form.getByRole('button', { name: 'Iniciar sesión' }).click();
}
const signedIn = page => expect(page.getByRole('region', { name: 'Identidad de tu cuenta' })).toBeVisible();
// Spec 037: «Personal» vive en el panel de farmacia y el alta se hace en el diálogo «Agregar persona».
async function openStaff(page) {
  await signedIn(page);
  await page.goto('/farmacias/panel?seccion=personal');
  await expect(page.getByRole('heading', { name: 'Personal de la farmacia' })).toBeVisible();
}
async function signOut(page) {
  await page.locator('summary', { hasText: 'Mi cuenta' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => status(page, '/api/v1/me/memberships')).toBe(401);
}
const status = (page, url) => page.evaluate(async target => (await fetch(target, { credentials: 'same-origin' })).status, url);

test('propietario Alfa crea un trabajador con alias; la clave temporal se ve una sola vez', async ({ page }) => {
  await open(page); await login(page, owner.email, owner.password);
  await openStaff(page);
  await page.getByRole('button', { name: 'Agregar persona' }).click();
  await page.getByLabel('Usuario (alias) del trabajador').fill(workerAlias);
  await page.getByLabel('Nombre para mostrar').fill('Caja uno ficticia');
  await page.getByLabel('Ver inventario').first().check();
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  const key = page.getByLabel('Contraseña temporal', { exact: true });
  await expect(key).toBeVisible();
  state.temporaryKey = (await key.textContent()).trim();
  expect(state.temporaryKey).toMatch(/^[0-9A-Z]{8}(-[0-9A-Z]{8}){3}$/);
  await page.getByRole('button', { name: 'Ya la entregué; ocultar' }).click();
  await expect(page.getByLabel('Contraseña temporal', { exact: true })).toHaveCount(0);
  await expect(page.getByText(workerAlias).first()).toBeVisible();
  await expect(page.getByText(state.temporaryKey)).toHaveCount(0);
  // Aislamiento: el propietario de Beta no ve a ese trabajador ni puede consultar Alfa.
  state.alfaId = await page.evaluate(async () => (await (await fetch('/api/v1/me/memberships', { credentials: 'same-origin' })).json())[0].pharmacyId);
  const other = await page.context().browser().newContext({ baseURL, serviceWorkers: 'block' });
  const second = await other.newPage(); await open(second); await login(second, ownerB.email, ownerB.password);
  await openStaff(second);
  await expect(second.getByText('Farmacia Beta').filter({ visible: true }).first()).toBeVisible();
  await expect(second.getByText(workerAlias)).toHaveCount(0);
  expect(await status(second, `/api/v1/pharmacies/${state.alfaId}/staff`)).toBe(404);
  await other.close();
});

test('primer ingreso del trabajador: clave temporal → cambio obligatorio → acceso; la temporal no se reutiliza', async ({ page }) => {
  await open(page); await login(page, workerAlias, state.temporaryKey);
  await expect(page.getByRole('heading', { name: 'Define tu contraseña definitiva' })).toBeVisible();
  expect(await status(page, '/api/v1/me/memberships')).toBe(403); // sesión restringida: nada más
  await page.getByLabel('Contraseña nueva (mínimo 12 caracteres)').fill(workerPassword);
  await page.getByLabel('Repite la contraseña nueva').fill(workerPassword);
  await page.getByRole('button', { name: 'Guardar contraseña y continuar' }).click();
  await signedIn(page);
  await page.goto('/farmacias/panel');
  await expect(page.getByRole('heading', { name: 'Panel de farmacia' })).toBeVisible();
  await expect(page.getByText('Farmacia Alfa').filter({ visible: true }).first()).toBeVisible();
  await signOut(page);
  await open(page);
  await login(page, workerAlias, state.temporaryKey); // la clave temporal ya no sirve
  await expect(page.getByRole('alert')).toContainText('No se pudo completar la solicitud');
  await login(page, workerAlias, workerPassword);
  await signedIn(page);
});

test('invitación a una cuenta existente: aceptar da acceso; revocar lo retira de inmediato', async ({ page }) => {
  await open(page); await login(page, owner.email, owner.password);
  await openStaff(page);
  await page.getByRole('button', { name: 'Agregar persona' }).click();
  await page.getByRole('tab', { name: 'Invitar por correo' }).click();
  await page.getByLabel('Correo de la persona').fill(client.email);
  await page.getByRole('button', { name: 'Enviar invitación' }).click();
  await expect(page.getByText('No se confirma si la cuenta existe.')).toBeVisible();
  const customer = await page.context().browser().newContext({ baseURL, serviceWorkers: 'block' });
  const guest = await customer.newPage(); await open(guest); await login(guest, client.email, client.password);
  await signedIn(guest);
  await guest.getByRole('navigation', { name: 'Secciones de Mi perfil' }).getByRole('button', { name: /Mis invitaciones/ }).click();
  await expect(guest.getByRole('heading', { name: 'Mis invitaciones' })).toBeVisible();
  await expect(guest.getByText('Farmacia Alfa')).toBeVisible();
  await guest.getByRole('button', { name: 'Aceptar' }).click();
  await expect(guest.getByText('Ya formas parte de la farmacia.')).toBeVisible();
  await expect(guest.getByRole('navigation', { name: 'Secciones de Mi perfil' }).getByRole('link', { name: 'Panel de farmacia' })).toBeVisible();
  // El propietario revoca desde la pantalla; el invitado pierde el acceso sin volver a iniciar sesión.
  await page.reload();
  const staff = page.locator('section[aria-labelledby="staff-admin-title"]');
  await expect(staff.getByRole('heading', { name: 'Personal de la farmacia' })).toBeVisible();
  // La persona invitada no tiene alias: entra con su correo (el trabajador creado arriba sí tiene alias).
  const invited = staff.getByRole('row').filter({ hasText: 'Entra con su correo' });
  await invited.first().locator('summary').click();
  await invited.first().getByRole('button', { name: 'Revocar acceso' }).click();
  await page.getByRole('button', { name: 'Confirmar revocación' }).click();
  await expect(invited.filter({ hasText: 'REVOCADA' })).toHaveCount(1);
  // Al perder su última membresía se cierran todas sus sesiones (decisión A): la sesión del invitado ya no sirve.
  expect(await status(guest, '/api/v1/me/memberships')).toBe(401);
  await customer.close();
});

test('recuperación: «Olvidé mi clave» → código por el simulador → clave nueva → acceso', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click();
  await page.getByLabel('Correo electrónico de tu cuenta').fill(client.email);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await expect(page.getByRole('status')).toContainText('Si existe una cuenta');
  const message = await mailFor(client.email, 'RESTABLECER_CLAVE');
  await page.getByLabel('Código recibido').fill(message.code);
  await page.getByLabel('Contraseña nueva (mínimo 12 caracteres)').fill(newClientPassword);
  await page.getByLabel('Repite la contraseña nueva').fill(newClientPassword);
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByRole('heading', { name: 'Contraseña restablecida' })).toBeVisible();
  await page.getByRole('button', { name: 'Ir a iniciar sesión' }).click();
  await login(page, client.email, client.password);
  await expect(page.getByRole('alert')).toContainText('No se pudo completar la solicitud'); // la clave anterior ya no sirve
  await login(page, client.email, newClientPassword);
  await signedIn(page);
});

test('administrador general: alta del segundo factor, inicio con código y /platform solo tras verificar', async ({ page }) => {
  await open(page); await login(page, admin.email, admin.password);
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible(); // puerta de seguridad al entrar
  expect(await status(page, '/api/v1/platform/role-assignments')).toBe(403); // sin factor verificado
  // F08.2 (D-01 A, D-03 B): la tarjeta «Seguridad» de /mi-perfil solo aparece a revisores de la plataforma. Este
  // administrador general no tiene capacidades de revisión, así que no la ve: el alta se hace por la API (el servidor
  // decide igual que antes) y la verificación al iniciar sesión se sigue haciendo en pantalla.
  await page.goto('/mi-perfil');
  await expect(page.getByRole('heading', { name: 'Datos personales' })).toBeVisible();
  // Con rol de plataforma, «Mi perfil → Seguridad» ofrece el segundo factor.
  await page.getByRole('navigation', { name: 'Secciones de Mi perfil' }).getByRole('button', { name: 'Seguridad' }).click();
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
  const mfaCall = (path, body) => page.evaluate(async ([target, payload]) => {
    const csrf = (await (await fetch('/api/v1/auth/csrf', { credentials: 'same-origin' })).json()).csrfToken;
    const response = await fetch(target, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: payload ? JSON.stringify(payload) : undefined });
    return { status: response.status, body: response.status === 201 ? await response.json() : null };
  }, [path, body]);
  const enrolled = await mfaCall('/api/v1/me/mfa/enroll');
  expect(enrolled.status).toBe(201);
  const secret = enrolled.body.secret;
  expect((await mfaCall('/api/v1/me/mfa/activate', { code: totp(secret) })).status).toBe(204);
  await page.goto('/identity');
  await signedIn(page);
  expect(await status(page, '/api/v1/platform/role-assignments')).toBe(200);
  await signOut(page);
  await open(page);
  await login(page, admin.email, admin.password);
  await expect(page.getByRole('heading', { name: 'Segundo factor' })).toBeVisible();
  expect(await status(page, '/api/v1/platform/role-assignments')).toBe(403);
  await page.getByLabel('Código de verificación').fill('000000');
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByRole('alert')).toContainText('El código no es válido');
  await page.getByLabel('Código de verificación').fill(totp(secret, 1)); // el paso del alta ya está consumido
  await page.getByRole('button', { name: 'Verificar' }).click();
  await signedIn(page);
  expect(await status(page, '/api/v1/platform/role-assignments')).toBe(200);
});

test('perfil: editar datos, cambiar la clave y ver las sesiones propias', async ({ page }) => {
  await open(page); await login(page, client.email, newClientPassword);
  // F08.2 / spec 037: un solo «Mi perfil» en /mi-perfil; /identity lleva allí.
  await expect(page).toHaveURL(/\/mi-perfil$/);
  await page.getByLabel('Nombre', { exact: true }).fill('Cliente ficticio');
  await expect(page.getByRole('main').getByLabel('Tema')).toHaveCount(0);
  await page.getByRole('button', { name: 'Guardar datos' }).click();
  await expect(page.getByText(/Tu nombre se actualizó\./)).toBeVisible();
  await expect(page.getByText(/rol|permiso/i)).toHaveCount(0);
  const sections = page.getByRole('navigation', { name: 'Secciones de Mi perfil' });
  await sections.getByRole('button', { name: /Sesiones/ }).click();
  await expect(page.getByRole('region', { name: 'Sesiones' }).getByText('Esta sesión', { exact: true })).toBeVisible();
  await sections.getByRole('button', { name: 'Seguridad' }).click();
  // Un cliente (sin rol de plataforma ni revisión) no ve la tarjeta del segundo factor.
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toHaveCount(0);
  await page.getByLabel('Contraseña actual', { exact: true }).fill(newClientPassword);
  await page.getByLabel('Contraseña nueva (mínimo 12 caracteres)').fill('Clave-Perfil-Cliente-3');
  await page.getByLabel('Repite la contraseña nueva').fill('Clave-Perfil-Cliente-3');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByText(/Tu contraseña se cambió y se cerraron las demás sesiones\./)).toBeVisible();
  await expect(page.getByText('Clave-Perfil-Cliente-3')).toHaveCount(0);
});
