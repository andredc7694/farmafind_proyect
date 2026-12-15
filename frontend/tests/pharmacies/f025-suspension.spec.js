/** F025-RF23 — E2E navegador: suspensión y reactivación de farmacias (3001/5174 + Redis de pruebas). */
import { test, expect as baseExpect } from '@playwright/test';
import { createHmac } from 'node:crypto';

const expect = baseExpect.configure({ timeout: 25000 });
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5174';
test.use({ baseURL, serviceWorkers: 'block', screenshot: 'only-on-failure' });
test.describe.configure({ mode: 'serial', timeout: 120000 });

const env = name => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name}`);
  return value;
};

const admin = { email: env('F025_SUSP_ADMIN_EMAIL'), password: env('F025_SUSP_ADMIN_PASSWORD') };
const owner = { email: env('F025_SUSP_OWNER_EMAIL'), password: env('F025_SUSP_OWNER_PASSWORD') };
const pharmacyName = env('F025_SUSP_PHARMACY_NAME');

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(secret) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of secret.replace(/\s+/g, '').toUpperCase()) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', Buffer.from(out)).update(counter).digest();
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

async function open(page, path) {
  await page.route('**/*', route =>
    ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort()
  );
  try {
    await page.goto(path);
  } catch {
    await page.goto(path);
  }
}

async function login(page, who, mfaSecret = null) {
  await open(page, '/identity');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await form.getByLabel('Usuario o correo electrónico').fill(who.email);
  await form.getByLabel('Contraseña').fill(who.password);
  await form.getByRole('button', { name: 'Iniciar sesión' }).click();
  if (mfaSecret) {
    await expect(page.getByLabel('Código de verificación')).toBeVisible();
    await page.getByLabel('Código de verificación').fill(totp(mfaSecret));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  if (who === admin && !mfaSecret) {
    // Rol de plataforma sin segundo factor: el alta se exige al entrar.
    await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
    return;
  }
  await expect(page.getByRole('region', { name: 'Identidad de tu cuenta' })).toBeVisible();
}

const state = { adminSecret: null };
const suspendReason = 'Incumplimiento reiterado en inspeccion sanitaria E2E';
const reactivateReason = 'Subsanacion documentada y aprobada en inspeccion E2E';

test('admin con 2FA suspende farmacia activa y cancela sus reservas abiertas', async ({ page }) => {
  await login(page, admin);
  // Activar 2FA en la pantalla que aparece al entrar.
  const secretEl = page.locator('code').first();
  await expect(secretEl).toBeVisible();
  state.adminSecret = (await secretEl.textContent()).trim();
  await page.getByLabel(/Primer código generado|Código de 6 dígitos/i).fill(totp(state.adminSecret));
  await page.getByRole('button', { name: /^Activar$|Confirmar/i }).last().click();
  await expect(page.getByRole('region', { name: 'Identidad de tu cuenta' })).toBeVisible();

  await open(page, '/admin/farmacias/estado');
  await expect(page.getByRole('heading', { name: 'Gestión de estado de farmacias' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(pharmacyName) }).click();
  await page.getByLabel(/Motivo obligatorio/i).fill(suspendReason);
  await page.getByRole('button', { name: 'Suspender farmacia' }).click();
  await page.getByRole('button', { name: 'Confirmar suspensión' }).click();

  await expect(page.getByText('Farmacia suspendida. Reservas abiertas canceladas: 1.')).toBeVisible();
  await expect(page.getByText(suspendReason)).toBeVisible();
});

test('dueño de farmacia suspendida solo ve estado y auditoría, sin pestañas operativas ni identidad del admin', async ({ page }) => {
  await login(page, owner);
  await open(page, '/farmacias/panel');
  await expect(page.getByRole('heading', { name: 'Farmacia suspendida' })).toBeVisible();
  await expect(page.getByText(suspendReason)).toBeVisible();
  await expect(page.getByText(/reservas canceladas: 1/i)).toBeVisible();
  // Sin pestañas operativas ni identidad del administrador
  await expect(page.getByRole('navigation', { name: 'Secciones de la farmacia' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Inventario' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reservas' })).toHaveCount(0);
  await expect(page.getByText(admin.email)).toHaveCount(0);
});

test('admin con 2FA reactiva la farmacia suspendida y vuelve a estado Activa', async ({ page }) => {
  expect(state.adminSecret).toBeTruthy();
  await login(page, admin, state.adminSecret);
  await open(page, '/admin/farmacias/estado');
  await expect(page.getByRole('heading', { name: 'Gestión de estado de farmacias' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(pharmacyName) }).click();
  await page.getByLabel(/Motivo obligatorio/i).fill(reactivateReason);
  await page.getByRole('button', { name: 'Reactivar farmacia' }).click();
  await page.getByRole('button', { name: 'Confirmar reactivación' }).click();

  await expect(page.getByText('Farmacia reactivada correctamente.')).toBeVisible();
  await expect(page.getByText(reactivateReason)).toBeVisible();
});
