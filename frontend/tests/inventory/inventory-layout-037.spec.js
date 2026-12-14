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
  await expect(page.getByRole('region', { name: 'Identidad de tu cuenta' })).toBeVisible();
  await page.goto('/farmacias/panel?seccion=farmacia');
  await expect(page.getByRole('heading', { name: 'Mi farmacia' })).toBeVisible();
  await expect(page.getByText('Perfil privado de la farmacia')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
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
  const closeDrawer = page.getByRole('button', { name: 'Cerrar menú de Botica San Martín Huamanga' });
  const collapse = page.getByRole('button', { name: 'Contraer menú lateral' });
  await expect(closeDrawer).toBeHidden();
  await expect(collapse).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 500 });
  for (const theme of ['light', 'dark']) {
    for (const section of ['inventario', 'farmacia', 'personal']) {
      await page.goto(`/farmacias/panel?seccion=${section}`);
      if (section === 'inventario') await page.getByRole('table', { name: 'Inventario de la farmacia activa' }).waitFor();
      if (section === 'farmacia') {
        await page.locator('.opening-day').first().waitFor();
        const saturday = page.locator('.opening-day').nth(5);
        // La hora de apertura se fija aquí para no depender de los datos de partida.
        await saturday.locator('input[type="time"]').nth(0).fill('09:00');
        await saturday.locator('input[type="time"]').nth(1).fill('14:05');
        await expect(saturday.locator('.opening-day__total')).toHaveText('5 h 5 min');
        const hoursLayout = await saturday.evaluate(row => {
          const total = row.querySelector('.opening-day__total').getBoundingClientRect();
          const copy = row.querySelector('.opening-copy-day').getBoundingClientRect();
          const times = row.querySelector('.opening-day__times').getBoundingClientRect();
          const weekly = document.querySelector('.opening-weekly-summary > div:nth-of-type(6) strong');
          return { totalRight: total.right, copyLeft: copy.left, verticalOffset: Math.abs((total.top + total.bottom - times.top - times.bottom) / 2), weeklyWrap: getComputedStyle(weekly).whiteSpace };
        });
        expect(hoursLayout.totalRight).toBeLessThan(hoursLayout.copyLeft);
        expect(hoursLayout.verticalOffset).toBeLessThan(12);
        expect(hoursLayout.weeklyWrap).toBe('nowrap');
      }
      if (section === 'personal') await page.getByRole('table', { name: 'Personal de la farmacia' }).waitFor();
      await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
      await expect(collapse).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const positions = await page.evaluate(() => {
        const header = document.querySelector('.site-header').getBoundingClientRect();
        const sidebar = document.querySelector('.ff-sidebar').getBoundingClientRect();
        const footer = document.querySelector('.ff-sidebar__footer').getBoundingClientRect();
        return { scrollY, headerBottom: header.bottom, sidebarTop: sidebar.top, sidebarBottom: sidebar.bottom, footerBottom: footer.bottom, viewportHeight: innerHeight };
      });
      expect(positions.scrollY, `${section} debe permitir bajar por la página`).toBeGreaterThan(0);
      expect(positions.sidebarTop, `${section}: menú bajo la barra superior`).toBeGreaterThanOrEqual(positions.headerBottom - 2);
      expect(positions.footerBottom, `${section}: Contraer menú visible al final`).toBeLessThanOrEqual(positions.viewportHeight + 2);
      expect(positions.footerBottom, `${section}: Contraer menú dentro del menú`).toBeLessThanOrEqual(positions.sidebarBottom + 2);
      await expect(collapse).toBeInViewport();
    }
  }
  const navScroll = await page.evaluate(() => {
    const nav = document.querySelector('.ff-sidebar__nav');
    const footer = document.querySelector('.ff-sidebar__footer');
    nav.scrollTop = nav.scrollHeight;
    return { scrollable: nav.scrollHeight > nav.clientHeight, scrolled: nav.scrollTop > 0, footerBottom: footer.getBoundingClientRect().bottom };
  });
  expect(navScroll.scrollable).toBe(true);
  expect(navScroll.scrolled).toBe(true);
  expect(navScroll.footerBottom).toBeLessThanOrEqual(500);
  await collapse.click();
  await expect(page.getByRole('button', { name: 'Expandir menú lateral' })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.getByRole('button', { name: 'Expandir menú lateral' })).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  const menuTrigger = page.getByRole('button', { name: 'Abrir menú de Botica San Martín Huamanga' });
  await menuTrigger.click();
  await expect(closeDrawer).toBeVisible();
  await expect(page.getByRole('button', { name: 'Contraer menú' })).toBeHidden();
  const mobileSidebar = await page.locator('.ff-sidebar').evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return { top: bounds.top, bottom: bounds.bottom, height: innerHeight };
  });
  expect(mobileSidebar.top).toBe(0);
  expect(mobileSidebar.bottom).toBe(mobileSidebar.height);
  await closeDrawer.click();
  await expect(menuTrigger).toHaveAttribute('aria-expanded', 'false');
  await page.goto('/farmacias/panel?seccion=inventario');
  await expect(table).toBeVisible();
  await page.setViewportSize({ width: 1099, height: 800 });
  await expect(table.locator('thead')).toHaveCSS('display', 'none');
  await expect(table.locator('tbody tr').first()).toHaveCSS('display', 'block');
});
