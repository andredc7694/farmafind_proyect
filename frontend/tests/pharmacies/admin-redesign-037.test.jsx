// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CatalogReview } from '../../src/inventory/CatalogReview.jsx';

afterEach(cleanup);

const proposal = (id, nombre) => ({
  id, loteId: 'l1', farmaciaId: 'ph-1', farmaciaNombre: 'Farmacia Alfa', nombre, principioActivo: nombre,
  concentracion: '500 mg', presentacion: 'caja x 20', formaFarmaceutica: 'tableta', clasificacion: 'venta libre',
  laboratorio: 'Genfar', marca: '', aviso: null, medicamentoSugeridoId: null, estado: 'PROPUESTA', motivo: null,
});

function reviewClient() {
  return {
    reviewAccess: vi.fn(async () => ({ estado: 'LISTO' })),
    listForReviewer: vi.fn(async () => ({
      propuestas: [proposal('p1', 'naproxeno')],
      paginacion: { pagina: 1, tamano: 50, total: 1, totalPaginas: 1 },
      conteos: { pendientes: 7, decididasHoy: 0, quedan: 7, laboratorios: ['Genfar'], formas: ['tableta'],
        porFarmacia: [{ farmaciaId: 'ph-1', nombre: 'Farmacia Alfa', pendientes: 5 }, { farmaciaId: 'ph-2', nombre: 'Botica Beta', pendientes: 2 }] },
      seleccionablesIds: ['p1'],
    })),
    decide: vi.fn(async () => ({ aprobadas: 0, rechazadas: 1, vinculadas: 0, automaticas: 0 })),
    listAdminImports: vi.fn(async () => ({
      items: [{
        importacionId: 'imp-1', farmaciaNombre: 'Botica Salud', usuarioEtiqueta: 'Ana', fecha: '2026-12-08T15:00:00.000Z',
        agregados: 12, actualizados: 4, excluidas: 1,
        productosNuevos: [{ id: 'med-1', nombre: 'producto erroneo', concentracion: '', presentacion: 'caja x 10', estado: 'ACTIVO' }],
      }],
    })),
    deactivateProduct: vi.fn(async () => ({ estado: 'INACTIVO', yaDesactivado: false, desactivadoAt: '2026-12-08T15:05:00.000Z' })),
  };
}

const dialog = () => screen.getByRole('dialog');
const typeReason = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

const openHistory = async () => fireEvent.click(await screen.findByRole('tab', { name: 'Propuestas históricas' }));

describe('Spec 037 · T040 · gráficos G-09 y confirmaciones destructivas del catálogo', () => {
  it('abre primero «Importaciones» y conserva «Propuestas históricas»', async () => {
    render(<CatalogReview client={reviewClient()} />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(tab => [tab.textContent, tab.getAttribute('aria-selected')]))
      .toEqual([['Importaciones', 'true'], ['Propuestas históricas', 'false']]);
  });

  it('G-09a muestra los pendientes por farmacia con los conteos recibidos', async () => {
    render(<CatalogReview client={reviewClient()} />);
    await openHistory();
    const chart = await screen.findByRole('figure', { name: 'Pendientes por farmacia' });
    expect(within(chart).getByRole('row', { name: 'Farmacia Alfa 5' })).toBeTruthy();
    expect(within(chart).getByRole('row', { name: 'Botica Beta 2' })).toBeTruthy();
  });

  it('G-09b muestra solo conteos de importación, sin precios ni stock', async () => {
    render(<CatalogReview client={reviewClient()} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Importaciones' }));
    const chart = await screen.findByRole('figure', { name: 'Actividad de importaciones' });
    expect(within(chart).getByRole('row', { name: /Botica Salud .* 12 4 1/ })).toBeTruthy();
    expect(chart.textContent).not.toMatch(/precio|stock|S\//i);
  });

  it('rechazar una ficha no llama a la API hasta aceptar el diálogo', async () => {
    const client = reviewClient();
    render(<CatalogReview client={client} />);
    await openHistory();
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalle de Naproxeno/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    typeReason(/Motivo del rechazo/i, 'Falta la concentración correcta');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar rechazo' }));
    expect(dialog().textContent).toContain('Rechazar ficha');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Volver' }));
    expect(client.decide).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar rechazo' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Sí, rechazar' }));
    await waitFor(() => expect(client.decide).toHaveBeenCalledWith(
      { propuestaIds: ['p1'], accion: 'RECHAZAR', motivo: 'Falta la concentración correcta' }));
  });

  it('rechazar un lote no llama a la API hasta aceptar el diálogo', async () => {
    const client = reviewClient();
    render(<CatalogReview client={client} />);
    await openHistory();
    fireEvent.click(await screen.findByLabelText(/Seleccionar naproxeno/i));
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar selección' }));
    typeReason(/Motivo del rechazo/i, 'Datos incompletos en el lote');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar rechazo' }));
    expect(dialog().textContent).toContain('Rechazar lote');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Volver' }));
    expect(client.decide).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar rechazo' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Sí, rechazar' }));
    await waitFor(() => expect(client.decide).toHaveBeenCalledTimes(1));
  });

  it('desactivar un producto no llama a la API hasta aceptar el diálogo', async () => {
    const client = reviewClient();
    render(<CatalogReview client={client} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Importaciones' }));
    fireEvent.click(await screen.findByRole('button', { name: /Ver detalle de Botica Salud/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar producto' }));
    typeReason(/Motivo de desactivación/i, 'Producto duplicado');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Volver' }));
    expect(client.deactivateProduct).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
