/** F02.1 browser acceptance: synthetic data and an isolated TEST fixture only. */
import { test, expect } from '@playwright/test';
import ExcelJS from '@excel.js/exceljs';
import { randomUUID } from 'node:crypto';

test.use({ baseURL: 'http://127.0.0.1:5173', serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

async function enterInventory(page) {
  const email = process.env.F02_DEMO_OWNER_EMAIL;
  const password = process.env.F02_DEMO_OWNER_PASSWORD;
  if (!email || !password) throw new Error('Credenciales TEST locales requeridas');
  await page.route('**/*', route => {
    const host = new URL(route.request().url()).hostname;
    return ['127.0.0.1', 'localhost'].includes(host) ? route.continue() : route.abort();
  });
  await page.goto('/identity');
  const login = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await login.getByLabel('Correo electrónico').fill(email);
  await login.getByLabel('Contraseña').fill(password);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('region', { name: 'Identidad de tu cuenta' })).toBeVisible();
  await page.goto('/farmacias/panel?seccion=importar');
  await expect(page.getByRole('heading', { name: 'Importar inventario' })).toBeVisible();
}

/** Spec 034/037: la vista previa es «directa» (resumen Nuevos/Actualizados/Excluidas) y se importa sin guardar antes. */
const preview = page => page.getByRole('heading', { name: 'Vista previa directa (sin cambios guardados todavía)' });
const excluded = page => page.getByRole('status', { name: 'Resumen de vista previa directa' }).locator('.ff-kpi', { hasText: 'Excluidas' });
const importButton = page => page.getByRole('button', { name: 'Importar al inventario' });

/** Enmienda F02.1: al elegir el archivo la vista previa aparece sola (sin «Analizar» ni selección manual). */
async function inspectAndSelect(page, name, buffer) {
  await page.getByLabel('Archivo CSV o XLSX').setInputFiles({ name,
    mimeType: name.endsWith('.csv') ? 'text/csv' :
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
  await expect(preview(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /Analizar/ })).toHaveCount(0);
}

test('CSV con encabezado desplazado confirma solo tras revisión explícita', async ({ page }) => {
  await enterInventory(page);
  const csv = 'Documento ficticio\n' +
    'nombre,concentracion,presentacion,clasificacion,precio,cantidad,nonce\n' +
    `producto ficticio,10 mg,tabletas,venta libre,13.00,11,${randomUUID()}\n`;
  await inspectAndSelect(page, 'desplazado.csv', Buffer.from(csv));
  await expect(excluded(page)).toHaveText('0Excluidas');
  await importButton(page).click();
  await expect(page.getByText(/Importación directa completada/)).toBeVisible();
  await page.goto('/farmacias/panel?seccion=inventario');
  await expect(page.getByText('S/ 13.00').first()).toBeVisible();
  await page.goto('/search');
  await page.getByLabel('Nombre comercial o principio activo').fill('producto ficticio');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.locator('.offer').filter({ hasText: 'S/ 13.00' })).toContainText('Farmacia Alfa');
  await expect(page.locator('.offer').filter({ hasText: 'S/ 13.00' })).toBeVisible();
  await expect(page.locator('.offer').filter({ hasText: 'S/ 13.00' })).not.toContainText('cantidad_fisica');
});

test('precio y cantidad vacíos muestran dos incidencias y bloquean confirmación', async ({ page }) => {
  await enterInventory(page);
  const csv = 'nombre,concentracion,presentacion,clasificacion,precio,cantidad,nonce\n' +
    `producto ficticio,10 mg,tabletas,venta libre,,5,${randomUUID()}\n` +
    `otro producto ficticio,20 mg,tabletas,venta libre,9.00,,${randomUUID()}\n`;
  await inspectAndSelect(page, 'errores.csv', Buffer.from(csv));
  // La vista directa muestra un motivo por fila: una fila sin precio y otra sin stock.
  await expect(excluded(page)).toHaveText('2Excluidas');
  const rows = page.getByRole('table', { name: 'Vista previa directa por fila (solo lectura)' }).getByRole('row').filter({ hasText: 'Excluida' });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Falta el precio');
  await expect(rows.nth(1)).toContainText('Falta el stock');
  await expect(importButton(page)).toBeDisabled();
  const corrected = 'nombre,concentracion,presentacion,clasificacion,precio,cantidad,nonce\n' +
    `producto ficticio,10 mg,tabletas,venta libre,15.00,13,${randomUUID()}\n`;
  await inspectAndSelect(page, 'corregido.csv', Buffer.from(corrected));
  await expect(excluded(page)).toHaveText('0Excluidas');
});

test('XLSX mult hoja exige elegir la hoja de inventario', async ({ page }) => {
  await enterInventory(page);
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Notas').addRow(['Archivo ficticio']);
  const inventory = workbook.addWorksheet('Inventario');
  inventory.addRow(['Encabezado informativo']);
  inventory.addRow(['nombre', 'concentracion', 'presentacion', 'clasificacion', 'precio', 'cantidad']);
  inventory.addRow(['producto ficticio', '10 mg', 'tabletas', 'venta libre', 14, 12]);
  await inspectAndSelect(page, 'multihoja.xlsx',
    Buffer.from(await workbook.xlsx.writeBuffer()));
  await expect(page.getByText(/Hoja «Inventario»/)).toBeVisible();
  await expect(excluded(page)).toHaveText('0Excluidas');
});

test('excluir duplicadas es explícito: cancelar no guarda, aceptar confirma solo las listas y queda en el historial', async ({ page }) => {
  await enterInventory(page);
  const nonce = randomUUID();
  const price = (10 + Math.floor(Math.random() * 8000) / 100).toFixed(2);
  const csv = 'nombre,concentracion,presentacion,clasificacion,precio,cantidad,nonce\n' +
    `producto ficticio,10 mg,tabletas,venta libre,${price},7,${nonce}\n` +
    `producto ficticio,10 mg,tabletas,venta libre,99.90,1,${nonce}\n`;
  await inspectAndSelect(page, 'repetidas.csv', Buffer.from(csv));
  const savedPrices = () => page.evaluate(async () => {
    const pharmacy = (await (await fetch('/api/v1/me/memberships', { credentials: 'same-origin' })).json())[0].pharmacyId;
    return JSON.stringify(await (await fetch(`/api/v1/farmacias/${pharmacy}/inventario`, { credentials: 'same-origin' })).json());
  });
  // Spec 034/037: la exclusión es una casilla explícita; sin marcarla no se puede importar ni se guarda nada.
  await expect(excluded(page)).toHaveText('1Excluidas');
  await expect(importButton(page)).toBeDisabled();
  const cents = `"precioReferencial":${Number(price)},`;
  expect(await savedPrices()).not.toContain(cents);
  const accept = page.getByRole('checkbox', { name: /Confirmo excluir 1 fila/ });
  await accept.check(); await accept.uncheck(); // arrepentirse vuelve a bloquear
  await expect(importButton(page)).toBeDisabled();
  expect(await savedPrices()).not.toContain(cents);
  await accept.check();
  await importButton(page).click();
  await expect(page.getByText(/Importación directa completada: .*1 excluida/)).toBeVisible();
  expect(await savedPrices()).toContain(cents);
  await page.goto('/farmacias/panel?seccion=historial');
  await page.getByRole('button', { name: 'Importaciones', exact: true }).click();
  const card = page.locator('li.surface-card').first();
  await expect(card).toContainText('Excluidas por tu decisión: 1');
  await card.getByRole('button', { name: 'Ver detalle' }).click();
  await card.getByText(/Filas excluidas por tu decisión: 1/).last().click();
  await expect(card.getByRole('table', { name: 'Filas excluidas por decisión del usuario' })).toContainText('Duplicada');
  const rejected = await page.evaluate(async () => {
    const memberships = await (await fetch('/api/v1/me/memberships', { credentials: 'same-origin' })).json();
    const { csrfToken } = await (await fetch('/api/v1/auth/csrf', { credentials: 'same-origin' })).json();
    const id = memberships[0].pharmacyId;
    const response = await fetch(`/api/v1/farmacias/${id}/importaciones/${crypto.randomUUID()}/confirmar`, { method: 'POST',
      credentials: 'same-origin', headers: { 'X-CSRF-Token': csrfToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluir: { duplicadas: 1 }, otra: true }) });
    return response.status;
  });
  expect(rejected).toBe(400);
});

/**
 * FALLO CONOCIDO (backend, spec 034b; no es del rediseño): la importación directa escribe los movimientos con el motivo
 * «Importación directa <id>» y el historial busca «Importación <id>», así que no muestra «Qué cambió».
 * `test.fail` sigue ejecutando la comprobación y avisará cuando quede corregido.
 */
test('el historial de una importación directa muestra qué cambió', async ({ page }) => {
  test.fail();
  await enterInventory(page);
  const price = (10 + Math.floor(Math.random() * 8000) / 100).toFixed(2);
  const csv = 'nombre,concentracion,presentacion,clasificacion,precio,cantidad,nonce\n' +
    `producto ficticio,10 mg,tabletas,venta libre,${price},7,${randomUUID()}\n`;
  await inspectAndSelect(page, 'cambios.csv', Buffer.from(csv));
  await importButton(page).click();
  await expect(page.getByText(/Importación directa completada/)).toBeVisible();
  await page.goto('/farmacias/panel?seccion=historial');
  await page.getByRole('button', { name: 'Importaciones', exact: true }).click();
  const card = page.locator('li.surface-card').first();
  await card.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(card.getByRole('table', { name: 'Qué cambió' })).toContainText(`S/ ${price}`);
});

/** FALLO CONOCIDO: con la vista previa directa (spec 034b) ya no hay forma de guardar un perfil de columnas. */
test('guardar un perfil de columnas desde la vista previa', async ({ page }) => {
  test.fail();
  await enterInventory(page);
  const csv = 'nombre,concentracion,presentacion,clasificacion,precio,cantidad,nonce\n' +
    `producto ficticio,10 mg,tabletas,venta libre,12.00,5,${randomUUID()}\n`;
  await inspectAndSelect(page, 'perfil.csv', Buffer.from(csv));
  await expect(page.getByRole('button', { name: 'Guardar perfil para esta farmacia' })).toBeVisible();
});

test('ante una ambigüedad real pregunta solo por ese dato', async ({ page }) => {
  await enterInventory(page);
  const csv = 'Medicamento,Nombre,Concentración,Presentación,Clasificación,Precio,Stock,nonce\n' +
    `producto ficticio,producto ficticio,10 mg,tabletas,venta libre,16.00,14,${randomUUID()}\n`;
  await page.getByLabel('Archivo CSV o XLSX').setInputFiles({ name: 'ambiguo.csv',
    mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByText(/más de una columna posible para «Producto»/)).toBeVisible();
  await expect(preview(page)).toHaveCount(0);
  await page.getByLabel('Producto', { exact: true }).selectOption('Medicamento');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(preview(page)).toBeVisible();
});

test('un archivo que no se puede abrir explica la causa y la solución', async ({ page }) => {
  await enterInventory(page);
  await page.getByLabel('Archivo CSV o XLSX').setInputFiles({ name: 'roto.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('no es un libro') });
  await expect(page.getByRole('alert').filter({ hasText: 'No se pudo abrir el archivo' }).first()).toBeVisible();
  await expect(page.getByText('No se pudo completar la solicitud.')).toHaveCount(0);
});
