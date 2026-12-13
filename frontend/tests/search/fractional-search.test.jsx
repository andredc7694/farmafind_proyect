// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OfferCard } from '../../src/search/OfferCard.jsx';
import { AssistantCards } from '../../src/assistant/ChatBubble.jsx';

afterEach(cleanup);

describe('Spec 036c · T032 Búsqueda pública y FarmaIA con opciones reales y referencia (React)', () => {
  it('OfferCard muestra solo opciones publicadas en español sencillo y el precio unitario rotulado como referencia', () => {
    const offer = {
      medicamento: {
        id: 'med-1', nombreComercial: 'Paracetamol', principioActivo: 'paracetamol',
        concentracion: '500 mg', presentacion: 'tableta x 100', clasificacion: 'Venta libre',
        formaFarmaceutica: 'tableta', laboratorio: 'Genfar', marca: '',
      },
      farmacia: { id: 'ph-1', nombre: 'Botica Ahorro', direccion: 'Jr. Lima 100', ubicacion: null },
      precioReferencialCentavos: 2000,
      precioUnitarioRefCentavos: 20,
      etiquetaUnidadRef: 'tableta',
      opcionesVenta: [
        { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 100, precioCentavos: 2000, precioUnitarioRefCentavos: 20 },
        { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 100, precioUnitarioRefCentavos: 10 },
      ],
      disponibilidadReferencial: 'DISPONIBLE',
      ultimaRevision: '2026-12-09T12:00:00Z',
      distanciaKm: null,
    };
    render(<ul><OfferCard offer={offer} comparables={[]} gapCents={0} compared={false} compareDisabled={false} onCompare={() => {}} selected={false} onSelect={() => {}} /></ul>);

    expect(screen.getByText('Caja x100: S/ 20.00')).toBeTruthy();
    const box = screen.getByRole('button', { name: 'Caja x100: S/ 20.00' });
    const blister = screen.getByRole('button', { name: 'Blíster x10: S/ 1.00' });
    expect(blister.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Equivale a S/ 0.10 c/u (referencia)')).toBeTruthy();
    fireEvent.click(box);
    expect(box.getAttribute('aria-pressed')).toBe('true');
    expect(blister.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Equivale a S/ 0.20 c/u (referencia)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reservar' }).getAttribute('href')).toContain('saleLevel=ENVASE');
    expect(screen.queryByText(/Tableta:/i)).toBeNull();
  });

  it('AssistantCards en ChatBubble muestra opciones reales y equivalencia referencial', () => {
    const cards = [{
      etiqueta: 'Mismo principio activo y concentración',
      farmacia: { id: 'ph-1', nombre: 'Botica Ahorro', direccion: 'Jr. Lima 100' },
      producto: { id: 'med-1', nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100' },
      precioCentavos: 2000,
      precioUnitarioRefCentavos: 20,
      etiquetaUnidadRef: 'tableta',
      opcionesVenta: [
        { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 200, precioUnitarioRefCentavos: 20 },
      ],
      distanciaKm: 0.5,
      horarioHoy: 'Abierta hoy',
      reservarUrl: '/reservations?pharmacyId=ph-1&medicationId=med-1',
    }];
    render(<AssistantCards cards={cards} />);
    expect(screen.getByText('Blíster x10: S/ 2.00')).toBeTruthy();
    expect(screen.getByText('Equivale a S/ 0.20 c/u (referencia)')).toBeTruthy();
  });
});
