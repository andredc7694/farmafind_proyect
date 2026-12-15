/** F08.1 — recorridos de navegador de los cinco actores sobre un fixture TEST efímero con datos ficticios (T019). */
import { test, expect } from '@playwright/test';

// Por defecto la DEMO local (5173); E2E_BASE_URL permite apuntar a una copia temporal.
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
test.use({ baseURL, serviceWorkers: 'block', screenshot: 'only-on-failure' });
test.describe.configure({ mode: 'serial', timeout: 120000 });

const env = name => { const value = process.env[name]; if (!value) throw new Error(`Falta ${name}`); return value; };
const account = prefix => ({ email: env(`F081_${prefix}_EMAIL`), password: env(`F081_${prefix}_PASSWORD`) });
const owner = account('OWNER'); const ownerB = account('OWNER_B'); const worker = account('WORKER'); const reviewer = account('REVIEWER'); const client = account('CLIENT');
const alfaId = env('F081_ALFA_ID');
const betaId = env('F081_BETA_ID');

async function newPage(browser, options = {}) {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', ...options });
  const page = await context.newPage();
  await page.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
  return { context, page };
}
async function open(page, path) { try { await page.goto(path); } catch { await page.goto(path); } }
async function login(page, who) {
  await open(page, '/identity');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Iniciar sesión' }) });
  await form.getByLabel('Usuario o correo electrónico').fill(who.email);
  await form.getByLabel('Contraseña').fill(who.password);
  await form.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('region', { name: 'Identidad de tu cuenta' })).toBeVisible();
}
const status = (page, url) => page.evaluate(async target => (await fetch(target, { credentials: 'same-origin' })).status, url);
const menu = page => page.getByRole('navigation', { name: 'Navegación principal' });
const theme = page => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const openAccount = page => page.locator('.account-menu summary').click();
const chooseTheme = async (page, label) => { await page.locator('.theme-toggle').click(); await page.getByRole('menuitemradio', { name: label }).click(); };

test('visitante: menú público mínimo, tema que se recuerda, búsqueda con sugerencias y comparables, y chat flotante', async ({ browser }) => {
  const { page, context } = await newPage(browser);
  await open(page, '/');
  for (const label of ['Inicio', 'Buscar medicamentos']) await expect(menu(page).getByRole('link', { name: label })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Farmacias cercanas' })).toHaveCount(0);
  await open(page, '/mapa'); // la ruta antigua lleva al mapa dentro de la búsqueda
  expect(new URL(page.url()).pathname).toBe('/search');
  expect(new URL(page.url()).searchParams.get('vista')).toBe('mapa');
  await open(page, '/');
  for (const label of ['Mis reservas', 'Panel de farmacia', 'Ubicación de farmacia', 'Revisar solicitudes']) await expect(menu(page).getByRole('link', { name: label })).toHaveCount(0);
  // Tema: se aplica al instante y se recuerda tras recargar (sin sesión: solo en el navegador).
  await chooseTheme(page, 'Oscuro');
  expect(await theme(page)).toBe('dark');
  await page.reload();
  expect(await theme(page)).toBe('dark'); await expect(page.locator('.theme-toggle')).toHaveAttribute('aria-label', /Tema: Oscuro/);
  // F08.2: el menú «Mi cuenta» ya no tiene selector de tema.
  await openAccount(page); await expect(page.locator('.account-menu').getByLabel('Tema')).toHaveCount(0); await openAccount(page);
  // Búsqueda con sugerencias: teclado para elegir, y buscar es una acción aparte.
  await open(page, '/search');
  const field = page.getByLabel('Nombre comercial o principio activo');
  await field.fill('paracetamol fic');
  await expect(page.getByRole('listbox', { name: 'Sugerencias' }).getByRole('option').first()).toBeVisible({ timeout: 10000 });
  await field.press('ArrowDown'); await field.press('Enter');
  await expect(field).toHaveValue(/paracetamol ficticio/);
  await expect(page.locator('.offer')).toHaveCount(0); // elegir una sugerencia no busca por sí sola
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.locator('.offer').first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/También en: Farmacia/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver farmacia' }).first()).toBeVisible(); // F03.1: mapa conectado a la lista
  expect(page.url()).toContain('q=paracetamol');
  // Chat flotante: preguntas sugeridas solo rellenan; enviar da una respuesta informativa; Escape minimiza.
  await page.getByRole('button', { name: /Preguntar a FarmaIA/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '¿Dónde está más barato…?' }).click();
  const box = dialog.getByLabel('Tu consulta');
  await expect(box).toHaveValue('¿Dónde está más barato '); // F06.2: preguntas rápidas nuevas
  await expect(dialog.locator('.chat-answer')).toHaveCount(0);
  await box.fill('hola'); await box.press('Shift+Enter'); // salto de línea, no envía
  await expect(box).toHaveValue('hola\n');
  await expect(dialog.locator('.chat-answer')).toHaveCount(0);
  await box.press('Enter'); // en computadora, Enter envía
  await expect(dialog.locator('.chat-answer')).toHaveCount(1, { timeout: 20000 });
  await expect(dialog.locator('.chat-answer').first()).toContainText('¡Hola!');
  await expect(box).toHaveValue('');
  await box.fill('Paracetamol'); await box.press('Enter');
  // F06.2: con varias presentaciones el asistente pregunta cuál, con botones.
  await expect(dialog.locator('.chat-answer').nth(1)).toContainText('Hay varias presentaciones', { timeout: 20000 });
  await dialog.locator('.chat-answer').nth(1).getByRole('button', { name: /500 mg/ }).click();
  const prices = dialog.locator('.chat-answer').nth(2);
  await expect(prices).toContainText(/Precios referenciales de «[^»]*paracetamol[^»]*»[\s\S]*S\/ \d+\.\d{2}[\s\S]*Reservar/i, { timeout: 20000 }); // la más barata primero
  await expect(prices).not.toContainText(/stock|cantidad/i);
  await box.fill('¿Qué dosis tomo?'); await box.press('Enter');
  await expect(dialog.locator('.chat-answer').nth(3)).toContainText('químico farmacéutico', { timeout: 20000 });
  await expect(dialog.getByText(/No da diagnósticos, tratamientos ni dosis/)).toHaveCount(1);
  const mine = await dialog.locator('.chat-user').first().boundingBox();
  const theirs = await dialog.locator('.chat-answer .chat-assistant').first().boundingBox();
  expect(mine.x).toBeGreaterThan(theirs.x); // usuario a la derecha, asistente a la izquierda
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Preguntar a FarmaIA \(4\)/ })).toBeFocused();
  // El asistente ya no está en el menú ni en el pie; sus rutas antiguas llevan a la búsqueda.
  await expect(menu(page).getByRole('link', { name: 'FarmaFind AI' })).toHaveCount(0);
  await expect(page.locator('footer').getByRole('link', { name: 'Asistente' })).toHaveCount(0);
  for (const old of ['/assistant', '/assistant/conversation']) { await open(page, old); expect(new URL(page.url()).pathname).toBe('/search'); }
  await page.locator('summary', { hasText: 'Filtros' }).click(); // F03.1: la casilla está en el panel plegado «Filtros»
  const remember = await page.getByRole('checkbox', { name: /Recordar estos filtros/ }).boundingBox();
  expect(remember.width).toBeLessThan(24); expect(remember.height).toBeLessThan(24); // sin el cuadro gris suelto
  await context.close();
});

test('pantalla táctil: Enter hace salto de línea y se envía con el botón', async ({ browser }) => {
  const { page, context } = await newPage(browser, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  await open(page, '/search');
  await page.getByRole('button', { name: /Preguntar a FarmaIA/ }).click();
  const dialog = page.getByRole('dialog'); const box = dialog.getByLabel('Tu consulta');
  await box.fill('hola'); await box.press('Enter');
  await expect(box).toHaveValue('hola\n');
  await expect(dialog.locator('.chat-answer')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await expect(dialog.locator('.chat-answer')).toHaveCount(1, { timeout: 20000 });
  const panel = await dialog.boundingBox();
  expect(panel.x).toBeGreaterThanOrEqual(0); expect(panel.x + panel.width).toBeLessThanOrEqual(391);
  expect(panel.y).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await context.close();
});

test('teclado y móvil: foco visible y ordenado en los flujos públicos, sin desplazamiento horizontal a 360 px', async ({ browser }) => {
  const { page, context } = await newPage(browser, { viewport: { width: 360, height: 740 } });
  for (const path of ['/', '/search', '/mapa', '/identity']) {
    await open(page, path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `desplazamiento horizontal en ${path}`).toBeLessThanOrEqual(1);
  }
  await open(page, '/search');
  await expect(page.getByLabel('Nombre comercial o principio activo')).toBeVisible(); // la página ya está dibujada
  await page.keyboard.press('Tab'); // primer destino: «Saltar al contenido»
  expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Saltar al contenido');
  const seen = [];
  for (let step = 0; step < 14; step++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const style = getComputedStyle(el); const rect = el.getBoundingClientRect();
      return { label: (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName).trim().slice(0, 40), outline: style.outlineStyle, width: parseFloat(style.outlineWidth), visible: rect.width > 0 && rect.height > 0, tabindex: el.tabIndex };
    });
    expect(info, `paso ${step}`).not.toBeNull();
    expect(info.visible, info.label).toBe(true);
    expect(info.outline !== 'none' && info.width >= 2, `foco no visible en «${info.label}»`).toBe(true);
    expect(info.tabindex, info.label).toBeGreaterThanOrEqual(0);
    seen.push(info.label);
  }
  expect(new Set(seen).size).toBeGreaterThan(8); // recorre controles distintos (sin trampa de foco)
  await context.close();
});

test('cliente: ve su cuenta y sus reservas, nunca paneles de farmacia, y su tema viaja con su perfil', async ({ browser }) => {
  const first = await newPage(browser);
  await login(first.page, client);
  await openAccount(first.page); // spec 037: «Mis reservas» vive en «Mi cuenta»
  await expect(menu(first.page).getByRole('link', { name: 'Mis reservas' })).toBeVisible();
  await expect(menu(first.page).getByRole('link', { name: 'Panel de farmacia' })).toHaveCount(0);
  await openAccount(first.page);
  await chooseTheme(first.page, 'Oscuro');
  await expect.poll(async () => (await first.page.evaluate(async () => (await (await fetch('/api/v1/me/profile', { credentials: 'same-origin' })).json()).theme))).toBe('OSCURO');
  await first.context.close();
  // Otro navegador (sin nada guardado): al iniciar sesión el perfil manda y el tema oscuro se aplica solo.
  const second = await newPage(browser);
  await login(second.page, client);
  await expect.poll(() => theme(second.page)).toBe('dark');
  await expect(second.page.locator('.theme-toggle')).toHaveAttribute('aria-label', /Tema: Oscuro/);
  // F082-FR-024: guardar «Mi perfil» sin selector no cambia el tema guardado.
  await second.page.goto('/mi-perfil');
  await second.page.getByLabel('Nombre', { exact: true }).fill('Cliente ficticio F08.2');
  await second.page.getByRole('button', { name: 'Guardar datos' }).click();
  await expect(second.page.getByText(/Tu nombre se actualizó\./)).toBeVisible();
  expect(await second.page.evaluate(async () => (await (await fetch('/api/v1/me/profile', { credentials: 'same-origin' })).json()).theme)).toBe('OSCURO');
  expect(await theme(second.page)).toBe('dark');
  expect(await status(second.page, `/api/v1/farmacias/${alfaId}/reservas/resumen`)).toBe(403);
  await second.context.close();
});

test('trabajador: usa lo que se le delegó (F01.2) y el servidor deniega lo demás aunque se escriba la ruta', async ({ browser }) => {
  const { page, context } = await newPage(browser);
  await login(page, worker);
  // Spec 037 FR-008: la barra pública tiene los mismos tres enlaces para todos; los accesos propios van en «Mi cuenta».
  await openAccount(page);
  await expect(menu(page).getByRole('link', { name: 'Panel de farmacia' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Buscar medicamentos' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Mis reservas' })).toHaveCount(0);
  await openAccount(page);
  await open(page, '/farmacias/panel');
  const sections = page.getByRole('navigation', { name: 'Secciones de la farmacia' });
  await expect(sections.getByRole('button')).toHaveText(['Resumen', 'Inventario', 'Reservas', 'Historial']);
  await expect(page.getByText('Productos en inventario')).toBeVisible();
  await expect(page.getByText('Pendientes de responder')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'No tienes autorización para ver estas cifras.' })).toHaveCount(0);
  expect(await status(page, `/api/v1/pharmacies/${alfaId}/staff`)).toBe(403);
  expect(await status(page, `/api/v1/farmacias/${alfaId}/reservas/resumen`)).toBe(200);
  expect(await status(page, `/api/v1/farmacias/${alfaId}/inventario/resumen`)).toBe(200);
  expect(await status(page, `/api/v1/farmacias/${betaId}/reservas/resumen`)).toBe(403);
  await context.close();
});

test('propietario: ocho secciones en orden, resumen de su farmacia, historial y personal; Beta no ve Alfa', async ({ browser }) => {
  const { page, context } = await newPage(browser);
  await login(page, owner);
  await open(page, '/farmacias/panel');
  await expect(menu(page).getByRole('link', { name: 'Mis reservas' })).toHaveCount(0);
  await openAccount(page); // «Mis reservas» es solo para clientes: el dueño no la ve ni en su menú
  await expect(menu(page).getByRole('link', { name: 'Panel de farmacia' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Mis reservas' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible(); await openAccount(page);
  const sections = page.getByRole('navigation', { name: 'Secciones de la farmacia' });
  await expect(sections.getByRole('button')).toHaveText(['Resumen', 'Mi farmacia', 'Inventario', 'Importar', 'Reservas', 'Historial', 'Personal', 'Configuración']);
  await expect(page.getByText('Pendientes de responder')).toBeVisible();
  await expect(page.getByText('Productos en inventario')).toBeVisible();
  await expect(page.locator('.summary-grid').first()).toContainText('0'); // aún sin reservas
  await sections.getByRole('button', { name: 'Historial' }).click();
  await expect(page.getByRole('form', { name: 'Filtros del historial' })).toBeVisible();
  await sections.getByRole('button', { name: 'Personal' }).click();
  await expect(page.getByRole('heading', { name: 'Personal de la farmacia' })).toBeVisible();
  await sections.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByLabel(/Plazo de recogida/)).toBeVisible();
  const other = await newPage(browser);
  await login(other.page, ownerB);
  await open(other.page, '/farmacias/panel');
  await expect(other.page.getByRole('heading', { name: 'Panel de farmacia' })).toBeVisible();
  await expect(other.page.getByText('Farmacia Alfa')).toHaveCount(0);
  for (const path of [`/api/v1/farmacias/${alfaId}/reservas/resumen`, `/api/v1/farmacias/${alfaId}/inventario/resumen`, `/api/v1/pharmacies/${alfaId}/staff`]) {
    expect(await status(other.page, path), path).not.toBe(200);
  }
  await other.context.close(); await context.close();
});

test('revisor de ubicaciones: ve solo lo suyo y el servidor deniega personal y reservas', async ({ browser }) => {
  const { page, context } = await newPage(browser);
  await login(page, reviewer);
  // F07.1: la ubicación vive en «Mi farmacia» dentro del panel; ya no hay enlace propio.
  await openAccount(page);
  await expect(menu(page).getByRole('link', { name: 'Panel de farmacia' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Ubicación de farmacia' })).toHaveCount(0);
  await openAccount(page);
  await open(page, '/farmacias/panel');
  await expect(page.getByRole('navigation', { name: 'Secciones de la farmacia' }).getByRole('button')).toHaveText(['Mi farmacia']);
  expect(await status(page, `/api/v1/pharmacies/${alfaId}/staff`)).toBe(403);
  expect(await status(page, `/api/v1/farmacias/${alfaId}/reservas/resumen`)).toBe(403);
  expect(await status(page, `/api/v1/farmacias/${alfaId}/inventario/resumen`)).not.toBe(200);
  await context.close();
});

test('propietario: elegir el punto con la ubicación del dispositivo (una vez, con permiso) o escribirlo; el mapa pide consentimiento', async ({ browser }) => {
  const { page, context } = await newPage(browser, { permissions: ['geolocation'], geolocation: { latitude: -12.0555, longitude: -77.0444 } });
  await login(page, owner);
  await open(page, '/farmacias/panel');
  await page.getByRole('navigation', { name: 'Secciones de la farmacia' }).getByRole('button', { name: 'Mi farmacia' }).click();
  await expect(page.getByRole('heading', { name: 'Dirección y ubicación en el mapa' })).toBeVisible();
  await page.getByRole('button', { name: 'Proponer cambio' }).click(); // con una ubicación publicada, el formulario se abre a pedido
  await page.getByLabel('Ciudad o distrito').fill('Lima');
  await page.getByLabel('Dirección pública').fill('Av. Alfa 100');
  await page.getByRole('button', { name: 'Continuar' }).click(); // paso 2: el punto en el mapa
  await expect(page.getByText(/verá tu dirección IP/)).toBeVisible();
  await expect(page.getByRole('application')).toHaveCount(0); // el mapa no se carga hasta consentir
  await page.getByRole('button', { name: 'Usar mi ubicación una vez' }).click();
  await expect(page.getByLabel('Latitud')).toHaveValue(/^-12\.055/);
  await expect(page.getByLabel('Longitud')).toHaveValue(/^-77\.044/);
  await expect(page.getByText(/No se guarda como rastro/)).toBeVisible();
  expect(await page.evaluate(() => Object.keys(window.localStorage))).not.toContain('ff-location');
  await page.getByRole('button', { name: 'Continuar' }).click(); // paso 3: confirmar y enviar
  await expect(page.getByLabel(/Confirmo que la dirección pública y el punto/)).toBeVisible();
  await context.close();
});
