import { test, expect } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL;
const email = process.env.F037_OWNER_EMAIL;
const password = process.env.F037_OWNER_PASSWORD;

test.use({ baseURL, ...(process.platform === 'win32' ? { channel: 'chrome' } : {}), viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });

test('Inventario usa cinco columnas sin desbordamiento a 1280 px y tarjetas bajo 1100 px', async ({ page }) => {
  if (!baseURL || !email || !password || new URL(baseURL).port !== '5174') {
    throw new Error('Esta prueba requiere la copia aislada en 5174 y credenciales F037_OWNER_*');
  }
  await page.goto('/identity');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await form.getByLabel('Usuario o correo electrónico').fill(email);
  await form.getByLabel('Contraseña').fill(password);
  await form.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Sesión activa' })).toBeVisible();
  await page.goto('/farmacias/panel?seccion=inventario');
  const table = page.getByRole('table', { name: 'Inventario de la farmacia activa' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveText(['Producto', 'Se vende por', 'Stock disponible', 'Estado', 'Acción']);
  await expect(table.getByRole('columnheader').first()).toHaveCSS('position', 'sticky');
  const widths = await page.evaluate(() => {
    const wrap = document.querySelector('.inv-table-wrap');
    const body = document.querySelector('.ff-sidebar-main__body');
    return { page: document.documentElement.scrollWidth, viewport: innerWidth, table: wrap.scrollWidth, wrap: wrap.clientWidth, body: body.clientWidth, main: document.querySelector('.ff-sidebar-main').clientWidth };
  });
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  expect(widths.table).toBeLessThanOrEqual(widths.wrap);
  expect(widths.body).toBe(widths.main);
  await page.setViewportSize({ width: 1099, height: 800 });
  await expect(table.locator('thead')).toHaveCSS('display', 'none');
  await expect(table.locator('tbody tr').first()).toHaveCSS('display', 'block');
});
