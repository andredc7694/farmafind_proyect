// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Home } from '../../src/app/Home.jsx';
import { redirectLegacyMapPath } from '../../src/app/routes.js';
import { PublicSearch } from '../../src/search/PublicSearch.jsx';
import { OfferCard } from '../../src/search/OfferCard.jsx';
import { ChatBubble } from '../../src/assistant/ChatBubble.jsx';
import { inferDosageForm, parseStructuredReply } from '../../src/assistant/chat-response-parser.js';
import { publishSearchContext } from '../../src/search/search-context.js';

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/search');
  publishSearchContext({});
});
afterEach(() => {
  cleanup();
  document.body.removeAttribute('data-chat');
});

const fractionalOffer = (pharmacyId, name, envaseCents, unitRefCents, form = 'tableta') => ({
  medicamento: {
    id: 'm1',
    nombreComercial: 'Paracetamol',
    principioActivo: 'paracetamol',
    concentracion: '500 mg',
    presentacion: 'tableta x 100',
    formaFarmaceutica: form,
    laboratorio: 'Genfar',
  },
  farmacia: {
    id: pharmacyId,
    nombre: name,
    direccion: `Jr. ${name} 100`,
    ubicacion: { latitud: -13.1631, longitud: -74.2236 },
  },
  precioReferencialCentavos: envaseCents,
  precioUnitarioRefCentavos: unitRefCents,
  opcionesVenta: [
    { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 100, precioCentavos: envaseCents },
    { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: Math.round(envaseCents / 8) },
    { nivel: 'UNIDAD', etiqueta: 'tableta', unidadesPorNivel: 1, precioCentavos: 200 },
  ],
  disponibilidadReferencial: 'DISPONIBLE',
  ultimaRevision: '2026-12-12T10:00:00.000Z',
  distanciaKm: 0.6,
});

const sampleWeek = [
  { dia: 1, cerrado: false, abre: '08:00', cierra: '20:00' },
  { dia: 2, cerrado: false, abre: '08:00', cierra: '20:00' },
  { dia: 3, cerrado: false, abre: '08:00', cierra: '20:00' },
  { dia: 4, cerrado: false, abre: '08:00', cierra: '20:00' },
  { dia: 5, cerrado: false, abre: '08:00', cierra: '20:00' },
  { dia: 6, cerrado: false, abre: '09:00', cierra: '14:00' },
  { dia: 7, cerrado: true, abre: null, cierra: null },
];

describe('Spec 037 Fase 2 · Parte pública y Mapa integrado en /search (T011–T017)', () => {
  it('Home: limpia textos demo/Bootstrap, muestra SVG propio y enlaza a /search?vista=mapa', () => {
    const { container } = render(<Home />);
    expect(container.querySelector('svg.hero-svg')).toBeTruthy();
    expect(container.textContent).not.toMatch(/FarmaFind — Bootstrap|TEST\/DEMO|demostración local|ficticio/i);
    const links = [...container.querySelectorAll('a[href]')].map(el => el.getAttribute('href'));
    expect(links).not.toContain('/search/mapa');
    expect(links.filter(href => href === '/search?vista=mapa').length).toBeGreaterThanOrEqual(2);
  });

  it('Redirección de rutas legadas: /search/mapa y /mapa redirigen a /search?vista=mapa preservando parámetros', () => {
    expect(redirectLegacyMapPath('/search/mapa', '', '')).toBe('/search?vista=mapa');
    expect(redirectLegacyMapPath('/mapa', '', '')).toBe('/search?vista=mapa');
    expect(redirectLegacyMapPath('/search/mapa', '?q=paracetamol', '#top')).toBe('/search?q=paracetamol&vista=mapa#top');
    expect(redirectLegacyMapPath('/search', '', '')).toBeNull();
  });

  it('OfferCard + PublicSearch: ilustración SVG por forma, venta fraccionada, comparación, horario semanal y OpenStreetMap', async () => {
    const data = {
      consulta: 'paracetamol',
      ofertas: [
        fractionalOffer('f1', 'Botica San Martín', 3500, 35, 'tableta'),
        fractionalOffer('f2', 'Botica Santa Clara', 4200, 42, 'jarabe'),
      ],
      paginacion: { pagina: 1, tamano: 20, total: 2, totalPaginas: 1 },
      aviso: 'Precio y disponibilidad referenciales.',
    };
    const api = { search: vi.fn().mockResolvedValue(data), suggest: vi.fn().mockResolvedValue([]) };
    const { container } = render(<PublicSearch client={api} />);

    fireEvent.change(screen.getByLabelText('Nombre comercial o principio activo'), { target: { value: 'paracetamol' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(await screen.findByText('Botica San Martín')).toBeTruthy();
    expect(container.querySelector('[data-dosage-kind="tablet"]')).toBeTruthy();
    expect(container.querySelector('[data-dosage-kind="bottle"]')).toBeTruthy();
    expect(screen.getByText('S/ 0.35 c/u')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Caja x100: S/ 35.00' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Cómo llegar (abre OpenStreetMap)' })).toHaveLength(2);

    // Spec 037 (búsqueda v2): el gráfico plegado que repetía los nombres de farmacia se retiró.
    expect(container.querySelector('details.search-price-chart')).toBeNull();

    const checkboxes = screen.getAllByLabelText('Comparar');
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    const tray = screen.getByRole('region', { name: 'Comparación' });
    fireEvent.click(within(tray).getByRole('button', { name: 'Ver comparación' }));
    const compareDialog = screen.getByRole('dialog', { name: 'Comparación de ofertas' });
    expect(within(compareDialog).getAllByRole('listitem')).toHaveLength(2);
  });

  it('OfferCard con horario semanal: despliega los 7 días además del estado de hoy', () => {
    render(
      <ul>
        <OfferCard
          offer={fractionalOffer('f1', 'Botica San Martín', 3500, 35, 'tableta')}
          days={sampleWeek}
          comparables={[]}
          gapCents={0}
          compared={false}
          onCompare={() => {}}
          selected={false}
          onSelect={() => {}}
          showMapButton
          now={new Date('2026-12-12T15:00:00Z')}
        />
      </ul>,
    );
    expect(screen.getByText(/Lunes: 08:00 a 20:00/)).toBeTruthy();
    expect(screen.getByText(/Domingo: Cerrado/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cómo llegar (abre OpenStreetMap)' }).getAttribute('href')).toContain('mlat=-13.1631');
  });

  it('PublicSearch vista Mapa sin medicamento: usa endpoints F07, ofrece radio 5/10/20 km (sin lat/lon manuales), distancia lineal y OpenStreetMap', async () => {
    window.history.replaceState(null, '', '/search?vista=mapa');
    const geoClient = {
      searchCity: vi.fn(),
      searchNearby: vi.fn().mockResolvedValue({
        farmacias: [{
          farmaciaId: 'f1',
          nombre: 'Botica San Martín Huamanga',
          direccion: 'Jr. 28 de Julio 250, Ayacucho',
          ubicacionVerificada: true,
          latitud: -13.1631,
          longitud: -74.2236,
          distanciaLinealKm: 0.45,
          ofertas: [],
        }],
        pagina: 1,
        aviso: 'Información pública referencial.',
      }),
    };
    const fakeLeaflet = {
      map: vi.fn(() => ({ setView() { return this; }, remove() {} })),
      tileLayer: vi.fn(() => ({ on() { return this; }, addTo() { return this; } })),
      circleMarker: vi.fn(() => ({ addTo() { return this; }, bindPopup() { return this; } })),
    };

    render(<PublicSearch client={{ search: vi.fn(), suggest: vi.fn() }} geoClient={geoClient} loadLeaflet={async () => fakeLeaflet} />);

    // Sin campos manuales de latitud ni longitud y con consentimiento visible
    expect(screen.queryByLabelText(/Latitud/i)).toBeNull();
    expect(screen.queryByLabelText(/Longitud/i)).toBeNull();
    expect(screen.getByText(/solo para esta consulta/i)).toBeTruthy();
    expect(screen.getByText(/distancia es lineal estimada/i)).toBeTruthy();

    // Radio 5 / 10 / 20 km con 10 km por defecto
    const radiusGroup = screen.getByRole('group', { name: 'Radio de búsqueda' });
    expect(within(radiusGroup).getByRole('button', { name: '5 km' }).getAttribute('aria-pressed')).toBe('false');
    expect(within(radiusGroup).getByRole('button', { name: '10 km' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(radiusGroup).getByRole('button', { name: '20 km' }).getAttribute('aria-pressed')).toBe('false');

    // Al elegir Ayacucho consulta F07 con radio 10 km por defecto
    fireEvent.click(screen.getByRole('button', { name: 'Ver farmacias en Ayacucho' }));
    await waitFor(() => expect(geoClient.searchNearby).toHaveBeenCalledWith(expect.objectContaining({ radiusKm: 10 })));
    expect(await screen.findByText('Botica San Martín Huamanga')).toBeTruthy();
    expect(screen.getByText(/Distancia lineal estimada: 0\.45 km/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ver destino en OpenStreetMap/ })).toBeTruthy();

    // Cambiar radio a 20 km vuelve a consultar F07 con 20 km
    fireEvent.click(within(radiusGroup).getByRole('button', { name: '20 km' }));
    await waitFor(() => expect(geoClient.searchNearby).toHaveBeenCalledWith(expect.objectContaining({ radiusKm: 20 })));
  });

  it('FarmaIA: renderiza respuesta ordenada (Ficha revisada -> uso habitual -> Acude al médico -> tarjetas con SVG)', async () => {
    const parsed = parseStructuredReply({
      respuesta: 'Para qué se usa: analgésico general.\nAcude al médico si la fiebre dura más de 3 días.',
      fuentes: [{ tipo: 'FICHA', titulo: 'Paracetamol', referencia: 'ficha:1', revisadoPor: 'Q.F. Carlos', revisadoEl: '2026-12-08' }],
    });
    expect(parsed.reviewedSource?.revisadoPor).toBe('Q.F. Carlos');
    expect(parsed.mainText).toContain('Para qué se usa');
    expect(parsed.medicalAlerts).toHaveLength(1);
    expect(inferDosageForm({ presentacion: 'blister x 10 tabletas' })).toBe('tableta');
    expect(inferDosageForm({ presentacion: 'frasco x 120 ml jarabe' })).toBe('jarabe');

    const client = {
      query: vi.fn().mockResolvedValue({
        version: '2.2',
        estado: 'INFORMATIVA',
        respuesta: 'Paracetamol — Uso habitual: alivio temporal.\nAcude al médico si los síntomas empeoran.',
        aviso: 'Información educativa.',
        contexto: { medicamento: 'paracetamol' },
        tarjetas: [{
          etiqueta: 'Más barato cerca',
          farmacia: { id: 'f1', nombre: 'Botica Huamanga', direccion: 'Jr. 28 de Julio 250' },
          producto: { id: 'm1', nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100', formaFarmaceutica: 'tableta' },
          precioCentavos: 3500,
          precioUnitarioRefCentavos: 35,
          opcionesVenta: [{ nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 450 }],
          distanciaKm: 0.4,
          horarioHoy: 'Abierto hasta 21:00',
          reservarUrl: '/reservations?pharmacyId=f1&medicationId=m1',
        }],
        fuentes: [{ tipo: 'FICHA', titulo: 'Paracetamol', referencia: 'ficha:paracetamol', revisadoPor: 'Q.F. Carlos', revisadoEl: '2026-12-08' }],
      }),
    };

    const { container } = render(<ChatBubble client={client} path="/search" />);
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));
    fireEvent.change(screen.getByLabelText('Tu consulta'), { target: { value: '¿Para qué sirve el paracetamol?' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Enviar' }).closest('form'));

    const article = await screen.findByRole('article', { name: 'Respuesta 1' });
    expect(within(article).getByText('Ficha revisada')).toBeTruthy();
    fireEvent.click(within(article).getByRole('button', { name: 'Ver ficha completa' }));
    expect(within(article).getByText('Acude al médico')).toBeTruthy();
    expect(within(article).getByText('Más económico cerca de ti')).toBeTruthy();
    expect(within(article).getByText('Blíster x10: S/ 4.50')).toBeTruthy();
    expect(within(article).getByText('Equivale a S/ 0.35 c/u (referencia)')).toBeTruthy();
    expect(container.querySelector('[data-dosage-kind="tablet"]')).toBeTruthy();
  });
});
