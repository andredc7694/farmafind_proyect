// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Home } from '../../src/app/Home.jsx';
import { PublicSearch } from '../../src/search/PublicSearch.jsx';
import { NearbyPharmacies } from '../../src/geolocation/NearbyPharmacies.jsx';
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

describe('Spec 037 Fase 2 · Parte pública (T011–T017)', () => {
  it('Home: limpia textos demo/Bootstrap y muestra ilustración SVG propia', () => {
    const { container } = render(<Home />);
    expect(container.querySelector('svg.hero-svg')).toBeTruthy();
    expect(container.textContent).not.toMatch(/FarmaFind — Bootstrap|TEST\/DEMO|demostración local|ficticio/i);
  });

  it('OfferCard + PublicSearch: muestra ilustración SVG por forma, venta fraccionada y gráfico G-01 (D-05 A)', async () => {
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
    expect(screen.getByText('Equivale a S/ 0.35 c/u (referencia)')).toBeTruthy();
    expect(screen.getByText('Caja x100: S/ 35.00')).toBeTruthy();

    // Gráfico plegable G-01 en resultados (>= 2 ofertas)
    const collapsible = container.querySelector('details.search-price-chart');
    expect(collapsible).toBeTruthy();
    expect(collapsible.textContent).toContain('Comparar precios de referencia en gráfico (2)');

    // Gráfico G-01 dentro del panel de comparación (cargado bajo demanda con React.lazy)
    const checkboxes = screen.getAllByLabelText('Comparar');
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    const panel = screen.getByRole('region', { name: 'Comparación de ofertas' });
    expect((await within(panel).findAllByText('Comparador de precio por unidad (referencia)')).length).toBeGreaterThanOrEqual(1);
    expect(within(panel).getByRole('table')).toBeTruthy();
  });

  it('NearbyPharmacies: no muestra aviso TEST/DEMO', () => {
    const client = { searchCity: vi.fn(), searchNearby: vi.fn() };
    const { container } = render(<NearbyPharmacies client={client} getPosition={vi.fn()} />);
    expect(container.textContent).not.toMatch(/TEST\/DEMO|ficticio/i);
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
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaFind AI/ }));
    fireEvent.change(screen.getByLabelText('Tu consulta'), { target: { value: '¿Para qué sirve el paracetamol?' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Enviar' }).closest('form'));

    const article = await screen.findByRole('article', { name: 'Respuesta 1' });
    expect(within(article).getByText('Ficha revisada')).toBeTruthy();
    expect(within(article).getByText('Acude al médico')).toBeTruthy();
    expect(within(article).getByText('Opciones más baratas cerca')).toBeTruthy();
    expect(within(article).getByText('Blíster x10: S/ 4.50')).toBeTruthy();
    expect(within(article).getByText('Equivale a S/ 0.35 c/u (referencia)')).toBeTruthy();
    expect(container.querySelector('[data-dosage-kind="tablet"]')).toBeTruthy();
  });
});
