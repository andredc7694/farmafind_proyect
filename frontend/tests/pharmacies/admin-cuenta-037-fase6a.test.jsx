// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CatalogReview } from '../../src/inventory/CatalogReview.jsx';
import { OwnReservations } from '../../src/reservations/OwnReservations.jsx';
import { MyInvitations } from '../../src/identity/MyInvitations.jsx';

afterEach(cleanup);

const proposal = (id, nombre) => ({
  id, farmaciaId: 'ph-1', farmaciaNombre: 'Farmacia Alfa', nombre, principioActivo: nombre,
  concentracion: '500 mg', presentacion: 'caja x 20', formaFarmaceutica: 'tableta', clasificacion: 'venta libre',
  laboratorio: 'Genfar', marca: '', aviso: null, medicamentoSugeridoId: 'med-' + id, estado: 'PROPUESTA', motivo: null,
});

function client() {
  const rows = [proposal('p1', 'naproxeno'), proposal('p2', 'ibuprofeno')];
  return {
    reviewAccess: vi.fn(async () => ({ estado: 'LISTO' })),
    listForReviewer: vi.fn(async () => ({
      propuestas: rows, seleccionablesIds: ['p1', 'p2', 'p3'],
      paginacion: { pagina: 1, tamano: 50, total: 3, totalPaginas: 2 },
      conteos: { pendientes: 3, decididasHoy: 0, quedan: 3, laboratorios: [], formas: [], porFarmacia: [] },
    })),
    startReview: vi.fn(async ids => ({ revisionId: 'rev-1', total: ids.length, expiresAt: '2026-12-13T18:00:00Z',
      muestra: [{ ...rows[0], resultado: 'CORRECTA' }] })),
    decide: vi.fn(async () => ({ aprobadas: 0, rechazadas: 0, vinculadas: 1, automaticas: 0 })),
    listAdminImports: vi.fn(async () => ({ items: [] })),
  };
}

async function openHistory(api) {
  render(<CatalogReview client={api} />);
  fireEvent.click(await screen.findByRole('tab', { name: 'Propuestas históricas' }));
  await screen.findByLabelText('Seleccionar naproxeno');
}

describe('Spec 037 · Fase 6a · acciones masivas del catálogo', () => {
  it('vincular en lote pide confirmación y no llama a la API si se vuelve atrás', async () => {
    const api = client();
    await openHistory(api);
    fireEvent.click(screen.getByLabelText('Seleccionar naproxeno'));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar selección (1)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular a sugeridos (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(api.decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Vincular a sugeridos (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, vincular' }));
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith(
      { propuestaIds: ['p1'], accion: 'VINCULAR', revisionId: 'rev-1' }));
  });

  it('cambiar la selección descarta la muestra y el rechazo por lote abiertos', async () => {
    const api = client();
    await openHistory(api);
    fireEvent.click(screen.getByLabelText('Seleccionar naproxeno'));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar selección (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar selección' }));
    await screen.findByText(/Muestra aleatoria de la selección/);
    fireEvent.click(screen.getByLabelText('Seleccionar ibuprofeno'));
    expect(screen.queryByText(/Muestra aleatoria de la selección/)).toBeNull();
    expect(screen.queryByLabelText(/Motivo del rechazo/)).toBeNull();
  });

  it('no ofrece vincular si parte de la selección no está en la página', async () => {
    const api = client();
    await openHistory(api);
    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar todo lo filtrado (3)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar selección (3)' }));
    await screen.findByRole('button', { name: 'Aprobar selección (3)' });
    expect(screen.queryByRole('button', { name: /Vincular a sugeridos/ })).toBeNull();
  });
});

describe('Spec 037 · Fase 6a · Cuenta', () => {
  it('Mis reservas solo anuncia vencimiento cuando la reserva sigue abierta o expiró', () => {
    const item = (id, state) => ({ id, state, quantity: 1, medication: state, pickupExpiresAt: '2026-12-13T14:00:00Z' });
    const { container } = render(<OwnReservations busy={false} onCancel={() => {}}
      items={[item('1', 'CANCELADA'), item('2', 'ENTREGADA')]} />);
    expect(container.textContent).not.toMatch(/venc/);
    cleanup();
    render(<OwnReservations busy={false} onCancel={() => {}} items={[item('3', 'EXPIRADA')]} />);
    expect(screen.getByText(/Esta reserva venció el/)).toBeTruthy();
  });

  it('un fallo al responder una invitación se anuncia como error, no como éxito', async () => {
    const pending = [{ id: 'i1', pharmacyName: 'Farmacia Alfa', expiresAt: '2026-12-20T00:00:00Z' }];
    const api = { accept: vi.fn(async () => { throw new Error('x'); }), decline: vi.fn(), listMine: vi.fn(async () => pending) };
    render(<MyInvitations api={api} initialInvitations={pending} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/No se pudo completar/);
    expect(alert.className).toContain('notice-error');
  });
});
