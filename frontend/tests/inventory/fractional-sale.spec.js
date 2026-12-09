/** Spec 036c (T034) E2E aislado (3001/5174 + Redis propio): mínimo, edición manual, búsqueda, FarmaIA, reserva por blíster y entrega. */
import { test, expect } from '@playwright/test';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';
const OWNER_EMAIL = process.env.F036_OWNER_EMAIL;
const OWNER_PASS = process.env.F036_OWNER_PASSWORD;
const CLIENT_EMAIL = process.env.F036_CLIENT_EMAIL;
const CLIENT_PASS = process.env.F036_CLIENT_PASSWORD;

async function login(page, email, password) {
  await page.goto(`${BASE}/identity`);
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await form.getByLabel('Correo electrónico').fill(email);
  await form.getByLabel('Contraseña').fill(password);
  await form.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Sesión activa' })).toBeVisible({ timeout: 15000 });
}

async function selectPharmacy(page, name = 'Botica Fraccionada E2E') {
  await page.getByRole('button', { name }).click({ timeout: 15000 });
}

async function logout(page) {
  await page.goto(`${BASE}/identity`);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click({ timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 15000 });
}

test('Spec 036c · flujo completo: inventario desglosado, mínimo, búsqueda pública, FarmaIA, reserva por blíster y entrega', async ({ page }) => {
  test.setTimeout(90000);
  // 1) Dueño: ver inventario desglosado, bajar mínimo a S/ 1.00 (publica unidad S/ 1.50) y editar stock manual a 24 cajas + 5 tabletas
  await login(page, OWNER_EMAIL, OWNER_PASS);
  await selectPharmacy(page);
  await page.goto(`${BASE}/inventory`);
  await selectPharmacy(page);
  await expect(page.getByText('23 cajas + 7 tabletas').first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Bajo mínimo \(no publicada\)/)).toBeVisible();

  const minInput = page.getByLabel(/Mínimo por unidad \(S\/\)/i);
  await minInput.fill('1.00');
  await page.getByRole('button', { name: /Guardar mínimo/i }).click();
  await expect(page.getByText(/Mínimo por unidad guardado: S\/ 1\.00/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/Bajo mínimo \(no publicada\)/)).toHaveCount(0);

  // Abrir detalle del producto y editar manualmente a 24 cajas + 5 tabletas
  await page.getByRole('button', { name: /Ver Paracetamol 500 mg/i }).click();
  await page.getByRole('button', { name: /Actualizar precio o stock/i }).click();
  await page.getByLabel(/Envases completos/i).fill('24');
  await page.getByLabel(/Unidades sueltas/i).fill('5');
  await page.getByLabel(/Motivo de revisión/i).fill('Ajuste E2E Spec 036c');
  await page.getByRole('button', { name: /Guardar revisión/i }).click();
  await expect(page.getByText('24 cajas + 5 tabletas').first()).toBeVisible({ timeout: 10000 });

  await logout(page);

  // 2) Búsqueda pública: opciones reales en español sencillo + precio unitario de referencia + 0 stock privado
  await page.goto(`${BASE}/search`);
  await page.getByLabel(/Nombre comercial o principio activo/i).fill('paracetamol');
  await page.getByRole('button', { name: /^Buscar$/i }).click();
  await expect(page.getByText('Caja x100: S/ 40.00')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Blíster x10: S/ 5.00')).toBeVisible();
  await expect(page.getByText('Tableta: S/ 1.50')).toBeVisible();
  await expect(page.getByText('Equivale a S/ 0.40 c/u (referencia)')).toBeVisible();
  await expect(page.getByText('24 cajas + 5 tabletas')).toHaveCount(0);

  // 3) FarmaIA: comparación muestra opciones reales y equivalencia referencial
  await page.locator('.chat-toggle').click();
  await page.getByLabel(/Tu consulta/i).fill('precio de paracetamol 500 mg tableta');
  await page.getByRole('button', { name: /^Enviar$/i }).click();
  await expect(page.locator('.chat-cards').getByText(/Blíster x10: S\/ 5\.00/)).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.chat-cards').getByText(/Equivale a S\/ 0\.40 c\/u \(referencia\)/)).toBeVisible();

  // Cerrar burbuja y obtener enlace de reserva
  await page.keyboard.press('Escape');
  const reserveHref = await page.locator('.offer-actions a.button-link').first().getAttribute('href');
  expect(reserveHref).toMatch(/\/reservations\?pharmacyId=.*medicationId=/);

  // 4) Cliente inicia sesión, abre oferta, reserva 2 blísters (20 unidades base, S/ 10.00)
  await login(page, CLIENT_EMAIL, CLIENT_PASS);
  await page.goto(`${BASE}${reserveHref}`);
  const levelSelect = page.getByLabel(/Presentación o nivel de venta/i);
  await expect(levelSelect).toBeVisible({ timeout: 15000 });
  await levelSelect.selectOption('FRACCION');
  await page.getByLabel(/^Cantidad$/i).fill('2');
  await expect(page.getByText(/Total por 2:.*S\/ 10\.00/)).toBeVisible();
  await page.getByRole('button', { name: /Solicitar reserva/i }).click();
  await expect(page.getByText('2 blíster (x10) · Total: S/ 10.00')).toBeVisible({ timeout: 15000 });

  await logout(page);

  // 5) Dueño confirma y entrega la reserva -> inventario descuenta exactamente 20 unidades base (2405 -> 2385 = 23 cajas + 85 tabletas)
  await login(page, OWNER_EMAIL, OWNER_PASS);
  await selectPharmacy(page);
  await page.goto(`${BASE}/reservations`);
  await selectPharmacy(page);
  await expect(page.getByText(/2 blíster \(x10\) · Total: S\/ 10\.00/)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: /^Confirmar$/i }).click();
  await expect(page.getByText(/Reserva confirmada/i)).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: /^Entregar$/i }).click();
  await expect(page.getByText(/Entrega registrada/i)).toBeVisible({ timeout: 10000 });

  await page.goto(`${BASE}/inventory`);
  await selectPharmacy(page);
  await expect(page.getByText('23 cajas + 85 tabletas').first()).toBeVisible({ timeout: 15000 });
});
