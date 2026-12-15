// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PublicSearch } from '../../src/search/PublicSearch.jsx';

vi.mock('../../src/geolocation/OpeningHours.jsx', () => ({
  usePublicOpeningHours: () => ({ a: [{dia: 7, cerrado:false, abre:'08:00', cierra:'20:00'}], b: [{dia:7,cerrado:true}] }),
  PublicOpeningHours: () => null,
}));
const makeOffer = (id, form, price) => ({ medicamento:{id, nombreComercial:`Producto ${id}`, principioActivo:'activo', concentracion:'500 mg', presentacion:'caja', formaFarmaceutica:form}, farmacia:{id, nombre:`Farmacia ${id}`, direccion:'Dirección', ubicacion:null}, precioReferencialCentavos:price*10, precioUnitarioRefCentavos:price, ultimaRevision:'2026-12-13T10:00:00Z', distanciaKm:null });
beforeEach(() => { window.history.replaceState(null,'','/search'); window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('Filtros locales de resultados', () => {
  it('filtra la página por forma, precio unitario y horario, sin volver a consultar la API', async () => {
    const search=vi.fn().mockResolvedValue({ofertas:[makeOffer('a','tableta',20),makeOffer('b','jarabe',80)],paginacion:{pagina:1,total:4,totalPaginas:2},aviso:'Referencial'});
    render(<PublicSearch client={{search}} now={new Date('2026-12-13T17:00:00Z')} />);
    fireEvent.change(screen.getByLabelText('Nombre comercial o principio activo'),{target:{value:'medicamento'}});
    fireEvent.click(screen.getByRole('button',{name:'Buscar'}));
    await screen.findByText('Farmacia a');
    const panel=screen.getByText('Filtros de búsqueda').closest('details');
    expect(within(panel).getByText(/solo a los resultados ya cargados/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button',{name:'Jarabe'}));
    expect(screen.queryByText('Farmacia a')).toBeNull(); expect(screen.getByText('Farmacia b')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button',{name:'Todas'}));
    // La barra trabaja sobre los precios presentes (índices). Arrastrar no filtra; soltar sí.
    fireEvent.input(within(panel).getByLabelText('Precio por unidad máximo'),{target:{value:'0'}});
    expect(screen.getByText('Farmacia b')).toBeTruthy();
    expect(within(panel).getByText('S/ 0.20 – S/ 0.20')).toBeTruthy();
    fireEvent.change(within(panel).getByLabelText('Precio por unidad máximo'),{target:{value:'0'}});
    expect(screen.getByText('Farmacia a')).toBeTruthy(); expect(screen.queryByText('Farmacia b')).toBeNull();
    fireEvent.change(within(panel).getByLabelText('Precio por unidad máximo'),{target:{value:'1'}});
    fireEvent.click(within(panel).getByLabelText('Solo farmacias abiertas'));
    expect(screen.getByText('Farmacia a')).toBeTruthy(); expect(screen.queryByText('Farmacia b')).toBeNull();
    expect(search).toHaveBeenCalledTimes(1);
  });
  it('en celular ofrece los filtros plegados antes de la lista y siguen filtrando', async () => {
    window.matchMedia = query => ({ matches: query === '(max-width: 900px)', addEventListener() {}, removeEventListener() {} });
    try {
      const search=vi.fn().mockResolvedValue({ofertas:[makeOffer('a','tableta',20),makeOffer('b','jarabe',80)],aviso:'Referencial'});
      const { container } = render(<PublicSearch client={{search}} />);
      fireEvent.change(screen.getByLabelText('Nombre comercial o principio activo'),{target:{value:'medicamento'}});
      fireEvent.click(screen.getByRole('button',{name:'Buscar'}));
      // El nombre también sale en la tabla oculta del gráfico (carga diferida): se busca el título de la tarjeta.
      const card = name => screen.queryByText(name, { selector: '.offer-pharmacy' });
      await screen.findByText('Farmacia a', { selector: '.offer-pharmacy' });
      const panels = screen.getAllByText('Filtros de búsqueda');
      expect(panels).toHaveLength(1);
      const panel = panels[0].closest('details');
      expect(panel.open).toBe(false);
      expect(panel.closest('.results-map-column')).toBeNull();
      expect(panel.compareDocumentPosition(container.querySelector('.results-list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.click(within(panel).getByRole('button',{name:'Jarabe'}));
      expect(card('Farmacia a')).toBeNull(); expect(card('Farmacia b')).toBeTruthy();
    } finally { delete window.matchMedia; }
  });
  it('omite controles sin datos y recupera la ubicación enviada por Inicio', async () => {
    window.history.replaceState(null,'','/search?auto=1&q=medicamento&lat=-13.159&lon=-74.224&origen=gps');
    const offer=makeOffer('a',null,20); delete offer.precioUnitarioRefCentavos;
    const search=vi.fn().mockResolvedValue({ofertas:[offer],aviso:'Referencial'});
    render(<PublicSearch client={{search}} />);
    await waitFor(()=>expect(search).toHaveBeenCalledWith(expect.objectContaining({latitud:-13.159,longitud:-74.224})));
    expect(window.location.search).not.toContain('lat=');
    expect(await screen.findByText('Farmacia a')).toBeTruthy();
    expect(screen.queryByText('Presentación')).toBeNull(); expect(screen.queryByRole('slider')).toBeNull();
  });
});
