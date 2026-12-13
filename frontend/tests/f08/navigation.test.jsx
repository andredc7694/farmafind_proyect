import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Home } from '../../src/app/Home.jsx';
import { Bootstrap } from '../../src/Bootstrap.jsx';
import { AppShell } from '../../src/app/AppShell.jsx';
import { pharmacyNavigation, publicNavigation } from '../../src/app/routes.js';

describe('navegación pública F08 / Spec 037 (D-03 A)', () => {
  it('presenta rutas públicas limpias sin bloque técnico en / y conserva /bootstrap aparte', () => {
    const html = renderToStaticMarkup(<AppShell path="/"><Home /></AppShell>);
    expect(html).toContain('Encuentra, compara y reserva');
    expect(html).toContain('<span>tus <em>medicamentos.</em></span>');
    expect(html).toContain('medicamentos.');
    expect(html).toContain('aria-label="Accesos rápidos"');
    expect(html).not.toContain('FarmaFind — Bootstrap');
    expect(html).not.toContain('Modo técnico: sin funcionalidades de negocio');
    expect(html).not.toContain('demostración local');
    for (const route of publicNavigation) expect(html).toContain(`href="${route.href}"`);
    expect(html).toContain('Saltar al contenido');
    expect(html).not.toContain('href="/inventory"');
    expect(html).not.toContain('href="/ubicacion"');

    const bootstrapHtml = renderToStaticMarkup(<Bootstrap />);
    expect(bootstrapHtml).toContain('FarmaFind — Bootstrap');
    expect(bootstrapHtml).toContain('Modo técnico: sin funcionalidades de negocio');
  });

  it('solo muestra ubicación administrativa con una capacidad GEO explícita', () => {
    expect(pharmacyNavigation([])).toEqual([]);
    expect(pharmacyNavigation([{ pharmacyId: 'alfa', delegationCodes: [] }])).toEqual([]);
    expect(pharmacyNavigation([{ pharmacyId: 'alfa', delegationCodes: ['inventory.read', 'GEO_LOCATION_PROPOSE'] }])
      .map(link => link.href)).toEqual(['/farmacias/panel']); // F07.1: la ubicación vive en «Mi farmacia» del panel
  });
});
