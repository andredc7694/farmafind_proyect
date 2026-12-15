/** F02.2 (T020) — E2E navegador: proponer (O-1/O-2), revisor con 2FA + muestra + aprobar lote, búsqueda por marca/lab y axe. */
import { test, expect as baseExpect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createHmac } from 'node:crypto';

const expect = baseExpect.configure({ timeout: 20000 });
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5174';
test.use({ baseURL, serviceWorkers: 'block', screenshot: 'only-on-failure' });
test.describe.configure({ mode: 'serial', timeout: 120000 });

const env = name => { const v = process.env[name]; if (!v) throw new Error(`Falta ${name}`); return v; };
const owner = { email: env('F022_OWNER_EMAIL'), password: env('F022_OWNER_PASSWORD') };
const reviewer = { email: env('F022_REV_EMAIL'), password: env('F022_REV_PASSWORD') };
const tag = Date.now().toString(36);
const brandName = `MarcaE2E${tag}`;
const labName = `LabE2E${tag}`;
const csvBuffer = Buffer.from([
  'nombre_generico,concentracion,presentacion,forma_farmaceutica,laboratorio,marca,condicion_venta,precio_regular_sol,stock_disponible',
  `Paracetamol,500 mg,Caja x 10,Tableta,${labName},${brandName},Venta libre,12.50,35`,
  `Ceftriaxona,1 g,Caja x 1,Vial,LabVial${tag},,Venta con receta,16.00,15`,
].join('\n'), 'utf8');

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(secret) {
  let bits = 0, value = 0; const out = [];
  for (const ch of secret.replace(/\s+/g, '').toUpperCase()) {
    const idx = alphabet.indexOf(ch); if (idx < 0) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', Buffer.from(out)).update(counter).digest();
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

async function open(page, path) {
  await page.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  try { await page.goto(path); } catch { await page.goto(path); }
}

async function login(page, who, landing = page.getByRole('region', { name: 'Identidad de tu cuenta' })) {
  await open(page, '/identity');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await form.getByLabel('Usuario o correo electrónico').fill(who.email);
  await form.getByLabel('Contraseña').fill(who.password);
  await form.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(landing).toBeVisible();
}

/** Las propuestas ya no se crean desde la pantalla: se generan con las mismas rutas que usaba, para poder revisarlas. */
async function proposePending(page, csv) {
  return page.evaluate(async content => {
    const read = async response => { if (!response.ok) throw new Error(`${response.url} ${response.status}`); return response.json(); };
    const get = url => fetch(url, { credentials: 'same-origin' }).then(read);
    const pharmacy = (await get('/api/v1/me/memberships'))[0].pharmacyId;
    const { csrfToken } = await get('/api/v1/auth/csrf');
    const post = (url, body, headers = {}) => fetch(url, { method: 'POST', credentials: 'same-origin',
      headers: { 'X-CSRF-Token': csrfToken, ...headers }, body }).then(read);
    const file = new File([content], 'propuestas.csv', { type: 'text/csv' });
    const form = () => { const data = new FormData(); data.append('archivo', file); return data; };
    const analysis = await post(`/api/v1/farmacias/${pharmacy}/importaciones/analizar`, form());
    const candidate = analysis.candidatos[0];
    const preview = form();
    preview.append('mapeo', JSON.stringify(candidate.mapping));
    preview.append('seleccion', JSON.stringify({ sheet: candidate.sheet, headerRow: candidate.headerRow, digest: analysis.huella }));
    const result = await post(`/api/v1/farmacias/${pharmacy}/importaciones/vista-previa`, preview);
    const rows = content.trim().split('\n').slice(1).map(line => line.split(','));
    const forms = { Tableta: 'tableta', Vial: 'inyectable' };
    const items = rows.map(([nombre, concentracion, presentacion, forma, laboratorio, marca, clasificacion], index) => ({
      fila: index + 2, nombre, principioActivo: nombre, concentracion, presentacion, formaFarmaceutica: forms[forma],
      clasificacion, laboratorio, marca }));
    return post(`/api/v1/farmacias/${pharmacy}/catalogo/propuestas`,
      JSON.stringify({ importacionId: result.importacionId, items }), { 'Content-Type': 'application/json' });
  }, csv);
}

test('dueño: sube CSV con Vial e identidad, ve la vista previa directa y sus propuestas quedan registradas', async ({ page }) => {
  await login(page, owner);
  await open(page, '/farmacias/panel');
  await page.getByRole('navigation', { name: 'Secciones de la farmacia' }).getByRole('button', { name: 'Importar' }).click();
  await page.locator('#inventory-file').setInputFiles({ name: `f022-${tag}.csv`, mimeType: 'text/csv', buffer: csvBuffer });
  await expect(page.getByRole('heading', { name: 'Vista previa directa (sin cambios guardados todavía)' })).toBeVisible({ timeout: 25000 });
  await expect(page.getByRole('status', { name: 'Resumen de vista previa directa' }).locator('.ff-kpi', { hasText: 'Nuevos' })).toHaveText('2Nuevos');
  await expect(page.getByRole('button', { name: /Proponer los pendientes/i })).toHaveCount(0); // retirado por la spec 034
  const sent = await proposePending(page, csvBuffer.toString('utf8'));
  expect(sent.propuestas).toBe(2);
  await page.getByRole('button', { name: 'Mis propuestas' }).click();
  await expect(page.getByRole('heading', { name: 'Mis propuestas de catálogo' })).toBeVisible();
});

test('revisor de catálogo: ve aviso 2FA, activa 2FA en Mi perfil → Seguridad, revisa muestra, aprueba lote y pasa axe', async ({ page }) => {
  await login(page, reviewer, page.getByRole('heading', { name: 'Verificación en dos pasos' }));
  await open(page, '/admin/catalogo/propuestas');
  await expect(page.getByRole('link', { name: /Activa el segundo factor en Mi perfil → Seguridad/i })).toBeVisible();
  await page.getByRole('link', { name: /Activa el segundo factor en Mi perfil → Seguridad/i }).click();
  await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Secciones de Mi perfil' }).getByRole('button', { name: 'Seguridad' }).click();
  await page.getByRole('button', { name: /Configurar segundo factor|Activar segundo factor/i }).click();
  const secretEl = page.locator('code').first();
  await expect(secretEl).toBeVisible();
  const secret = (await secretEl.textContent()).trim();
  await page.getByLabel(/Primer código generado|Código de 6 dígitos/i).fill(totp(secret));
  await page.getByRole('button', { name: /^Activar$|Confirmar/i }).last().click();
  await expect(page.getByText('Segundo factor activo en esta sesión.')).toBeVisible();

  await open(page, '/admin/catalogo/propuestas');
  await page.getByRole('tab', { name: 'Propuestas históricas' }).click();
  await expect(page.getByText(/Quedan \d+/i)).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.filter(v => ['critical', 'serious'].includes(v.impact))).toEqual([]);

  await page.getByRole('button', { name: /Seleccionar página/i }).click();
  await page.getByRole('button', { name: /Revisar selección/i }).click();
  await expect(page.getByRole('heading', { name: /Muestra aleatoria de la selección/i })).toBeVisible();
  const correctButtons = page.getByRole('button', { name: /^Correcta$/i });
  const count = await correctButtons.count();
  for (let i = 0; i < count; i++) {
    await correctButtons.nth(i).click();
  }
  const approve = page.getByRole('button', { name: /Aprobar selección/i });
  await expect(approve).toBeEnabled();
  await approve.click();
  await page.getByRole('button', { name: 'Sí, aprobar' }).click();
  await expect(page.getByText(/Decisión aplicada:/i)).toBeVisible();
});

test('visitante: tras reimportar lo aprobado, busca por marca y por producto + laboratorio con mayúscula inicial', async ({ page }) => {
  await login(page, owner);
  await open(page, '/farmacias/panel');
  await page.getByRole('navigation', { name: 'Secciones de la farmacia' }).getByRole('button', { name: 'Importar' }).click();
  await page.locator('#inventory-file').setInputFiles({ name: `f022-${tag}-2.csv`, mimeType: 'text/csv', buffer: csvBuffer });
  await expect(page.getByRole('status', { name: 'Resumen de vista previa directa' }).locator('.ff-kpi', { hasText: 'Excluidas' })).toHaveText('0Excluidas', { timeout: 25000 });
  await page.getByRole('button', { name: 'Importar al inventario' }).click();
  await expect(page.getByText(/Importación directa completada/)).toBeVisible({ timeout: 20000 });

  await open(page, `/search?q=${encodeURIComponent(brandName.toLowerCase())}`);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.locator('.offer').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.offer').first()).toContainText(new RegExp(brandName, 'i'));
  await expect(page.locator('.offer').first()).toContainText(new RegExp(labName, 'i'));
  await open(page, `/search?q=${encodeURIComponent(`paracetamol ${labName.toLowerCase()}`)}`);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.locator('.offer').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.offer').first()).toContainText(new RegExp(labName, 'i'));
});
