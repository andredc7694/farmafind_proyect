// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PublicSearch } from '../../src/search/PublicSearch.jsx';
import { OfferCard } from '../../src/search/OfferCard.jsx';

vi.mock('../../src/geolocation/OpeningHours.jsx', () => ({
  usePublicOpeningHours: () => ({}),
  PublicOpeningHours: () => null,
}));

const option = (nivel, etiqueta, units, cents) => ({ nivel, etiqueta, unidadesPorNivel: units, precioCentavos: cents });
const offer = (id, options, extra = {}) => ({
  medicamento: { id: `m-${id}`, nombreComercial: `Producto ${id}`, principioActivo: 'activo', concentracion: '5 mg', presentacion: 'caja x 30', formaFarmaceutica: 'tableta', laboratorio: 'Nova' },
  farmacia: { id: `f-${id}`, nombre: `Farmacia ${id}`, direccion: `Jr. ${id} 100`, ubicacion: null },
  precioReferencialCentavos: options[0].precioCentavos,
  precioUnitarioRefCentavos: options[0].precioCentavos / options[0].unidadesPorNivel,
  opcionesVenta: options,
  ultimaRevision: '2026-12-13T10:00:00Z',
  distanciaKm: null,
  ...extra,
});
const boxOnly = (id, cents) => offer(id, [option('ENVASE', 'caja', 10, cents)]);
const cardProps = { comparables: [], gapCents: 0, compared: false, compareDisabled: false, onCompare: () => {}, selected: false, onSelect: () => {} };

async function search(client) {
  render(<PublicSearch client={client} />);
  fireEvent.change(screen.getByLabelText('Nombre comercial o principio activo'), { target: { value: 'producto' } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
}
const pharmacy = name => screen.queryByText(name, { selector: '.offer-pharmacy' });

beforeEach(() => { window.history.replaceState(null, '', '/search'); window.localStorage.clear(); });
afterEach(cleanup);

describe('búsqueda v2 · tarjeta', () => {
  it('no repite el principio activo igual al nombre y avisa cuando solo hay una forma de compra', () => {
    const single = boxOnly('a', 870);
    single.medicamento.nombreComercial = 'Glibenclamida';
    single.medicamento.principioActivo = 'glibenclamida';
    const { container } = render(<ul><OfferCard {...cardProps} offer={single} /></ul>);
    expect(container.querySelector('.offer-presentation').textContent).toBe('5 mg · Tableta · Nova');
    expect(screen.getByText('Solo se vende por caja x10')).toBeTruthy();
    expect(screen.getByText('S/ 0.87 c/u')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reservar caja x10' }).getAttribute('href')).toContain('saleLevel=ENVASE');
  });

  it('al elegir otra forma cambian el precio, el precio por unidad y el nivel que se reserva', () => {
    const data = offer('a', [option('ENVASE', 'caja', 30, 870), option('UNIDAD', 'tableta', 1, 40)]);
    const { container } = render(<ul><OfferCard {...cardProps} offer={data} /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Tableta: S/ 0.40' }));
    expect(container.querySelector('.offer-price').textContent).toBe('S/ 0.40');
    expect(screen.getByText('precio por unidad')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reservar tableta' }).getAttribute('href')).toContain('saleLevel=UNIDAD');
  });

  it('«Cómo llegar» abre el mismo destino de OpenStreetMap solo al pulsar', () => {
    const data = boxOnly('a', 870);
    data.farmacia.ubicacion = { latitud: -13.16, longitud: -74.22 };
    render(<ul><OfferCard {...cardProps} offer={data} /></ul>);
    const link = screen.getByRole('link', { name: 'Cómo llegar (abre OpenStreetMap)' });
    expect(link.getAttribute('href')).toBe('https://www.openstreetmap.org/?mlat=-13.16&mlon=-74.22#map=16/-13.16/-74.22');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});

describe('búsqueda v2 · mostrar más', () => {
  it('añade la página siguiente de la API con la misma consulta y conserva lo marcado', async () => {
    const page = (offers, pagina) => ({ ofertas: offers, paginacion: { pagina, tamano: 2, total: 3, totalPaginas: 2 }, aviso: 'Referencial' });
    const api = { search: vi.fn().mockResolvedValueOnce(page([boxOnly('a', 100), boxOnly('b', 200)], 1)).mockResolvedValueOnce(page([boxOnly('c', 300)], 2)) };
    await search(api);
    await screen.findByText('Farmacia a', { selector: '.offer-pharmacy' });
    fireEvent.click(screen.getAllByLabelText('Comparar')[0]);
    fireEvent.change(screen.getByLabelText('Nombre comercial o principio activo'), { target: { value: 'otra cosa sin buscar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar 1 más (1 restante)' }));
    await waitFor(() => expect(pharmacy('Farmacia c')).toBeTruthy());
    expect(pharmacy('Farmacia a')).toBeTruthy();
    expect(api.search).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'producto', pagina: 2 }));
    expect(screen.getAllByLabelText('Comparar')[0].checked).toBe(true);
    expect(screen.queryByRole('button', { name: /^Mostrar/ })).toBeNull();
  });
});

describe('búsqueda v2 · comparación', () => {
  it('ordena por precio por unidad según la forma elegida, marca la más barata y devuelve el foco', async () => {
    const cheapBox = offer('a', [option('ENVASE', 'caja', 30, 900), option('UNIDAD', 'tableta', 1, 50)]);
    const api = { search: vi.fn().mockResolvedValue({ ofertas: [cheapBox, boxOnly('b', 400)], aviso: 'Referencial' }) };
    await search(api);
    await screen.findByText('Farmacia a', { selector: '.offer-pharmacy' });
    // En «a» se elige la tableta (S/ 0.50 c/u), así que «b» (S/ 0.40 c/u) pasa a ser la más barata.
    fireEvent.click(screen.getByRole('button', { name: 'Tableta: S/ 0.50' }));
    const boxes = screen.getAllByLabelText('Comparar');
    fireEvent.click(boxes[0]);
    const tray = screen.getByRole('region', { name: 'Comparación' });
    expect(within(tray).getByRole('button', { name: 'Ver comparación' }).disabled).toBe(true);
    fireEvent.click(boxes[1]);
    const open = within(tray).getByRole('button', { name: 'Ver comparación' });
    open.focus();
    fireEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Comparación de ofertas' });
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows[0].textContent).toContain('Farmacia b');
    expect(rows[0].textContent).toContain('Más barato por unidad');
    expect(rows[1].textContent).toContain('+S/ 0.10 c/u (+25 %)');
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Comparación de ofertas' })).toBeNull();
    expect(document.activeElement).toBe(open);
    fireEvent.click(open);
    fireEvent.click(screen.getByRole('dialog', { name: 'Comparación de ofertas' })); // clic fuera del contenido
    expect(screen.queryByRole('dialog', { name: 'Comparación de ofertas' })).toBeNull();
    fireEvent.click(within(tray).getByRole('button', { name: 'Quitar Producto a de Farmacia a' }));
    expect(within(tray).getByText(/Comparando 1/)).toBeTruthy();
    fireEvent.click(within(tray).getByRole('button', { name: 'Quitar todo' }));
    expect(screen.queryByRole('region', { name: 'Comparación' })).toBeNull();
  });
});
