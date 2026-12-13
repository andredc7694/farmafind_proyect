// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformPharmacies } from '../src/pharmacies/PlatformPharmacies.jsx';
import { PharmacyPanel } from '../src/pharmacies/PharmacyPanel.jsx';

afterEach(() => cleanup());

const PHARMACY_ID = '11111111-2222-4333-8444-555555555555';

describe('F025-RF23 · Pantallas de suspensión y reactivación de farmacias', () => {
  it('muestra el gráfico y las tarjetas con estados recibidos', async () => {
    const client = { listPlatformPharmacies: vi.fn(async()=>[
      { id:'a',nombrePublico:'Alfa',estado:'ACTIVA' },
      { id:'b',nombrePublico:'Beta',estado:'INACTIVA' },
    ]), platformHistory:vi.fn(async()=>[]) };
    render(<PlatformPharmacies client={client}/>);
    const chart=await screen.findByRole('img',{name:/Farmacias por estado/});
    expect(chart.getAttribute('aria-label')).toMatch(/Activas 1.*Suspendidas 1/);
    expect(screen.getByRole('table',{name:'Estado de farmacias'})).toBeTruthy();
  });
  it('permite al administrador con 2FA suspender y reactivar con motivo obligatorio y ver auditoría', async () => {
    let currentState = 'ACTIVA';
    const history = [];
    const client = {
      listPlatformPharmacies: vi.fn(async () => [
        { id: PHARMACY_ID, nombrePublico: 'Farmacia Alfa', estado: currentState, canSuspend: true, canReactivate: true },
      ]),
      platformHistory: vi.fn(async () => [...history]),
      suspendPharmacy: vi.fn(async (_id, motivo) => {
        currentState = 'INACTIVA';
        history.unshift({
          id: 'a1',
          farmaciaId: PHARMACY_ID,
          accion: 'SUSPENDER',
          estadoAnterior: 'ACTIVA',
          estadoNuevo: 'INACTIVA',
          motivo,
          reservasCanceladas: 2,
          ocurridoEn: '2026-11-29T20:00:00.000Z',
        });
        return { auditoriaId: 'a1', estadoNuevo: 'INACTIVA', reservasCanceladas: 2 };
      }),
      reactivatePharmacy: vi.fn(async (_id, motivo) => {
        currentState = 'ACTIVA';
        history.unshift({
          id: 'a2',
          farmaciaId: PHARMACY_ID,
          accion: 'REACTIVAR',
          estadoAnterior: 'INACTIVA',
          estadoNuevo: 'ACTIVA',
          motivo,
          reservasCanceladas: 0,
          ocurridoEn: '2026-11-29T20:05:00.000Z',
        });
        return { auditoriaId: 'a2', estadoNuevo: 'ACTIVA' };
      }),
    };

    render(<PlatformPharmacies client={client} />);
    await waitFor(() => expect(screen.getByText('Farmacia Alfa')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Farmacia Alfa/i }));
    const suspendBtn = screen.getByRole('button', { name: /Suspender farmacia/i });
    expect(suspendBtn.hasAttribute('disabled')).toBe(true);

    fireEvent.change(screen.getByLabelText(/Motivo obligatorio/i), {
      target: { value: 'Suspensión preventiva por inspección' },
    });
    expect(suspendBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(suspendBtn);
    expect(client.suspendPharmacy).not.toHaveBeenCalled();
    const suspendDialog = screen.getByRole('dialog');
    expect(suspendDialog.className).toContain('confirm-dialog--danger');
    fireEvent.click(within(suspendDialog).getByRole('button', { name: 'Confirmar suspensión' }));

    await waitFor(() => expect(screen.getByText(/Reservas abiertas canceladas: 2/i)).toBeTruthy());
    expect(screen.getByText(/Suspensión preventiva por inspección/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Motivo obligatorio/i), {
      target: { value: 'Subsanación verificada correctamente' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Reactivar farmacia/i }));
    expect(client.reactivatePharmacy).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar reactivación' }));

    await waitFor(() => expect(screen.getByText(/Farmacia reactivada correctamente/i)).toBeTruthy());
    expect(client.suspendPharmacy).toHaveBeenCalledTimes(1);
    expect(client.reactivatePharmacy).toHaveBeenCalledTimes(1);
  });

  it('muestra solo el estado suspendido y la auditoría al dueño (sin secciones operativas)', async () => {
    const sessionClient = {
      session: vi.fn(async () => ({ userId: 'owner-1' })),
      memberships: vi.fn(async () => [
        {
          pharmacyId: PHARMACY_ID,
          pharmacyName: 'Farmacia Alfa',
          roleCode: 'DUENO',
          delegationCodes: ['inventory.read', 'reservation.read', 'pharmacy.profile.read', 'membership.manage'],
        },
      ]),
    };
    const suspensionClient = {
      ownerStatus: vi.fn(async () => ({
        farmaciaId: PHARMACY_ID,
        nombrePublico: 'Farmacia Alfa',
        estado: 'INACTIVA',
        historial: [
          {
            id: 'a1',
            farmaciaId: PHARMACY_ID,
            accion: 'SUSPENDER',
            estadoAnterior: 'ACTIVA',
            estadoNuevo: 'INACTIVA',
            motivo: 'Cierre sanitario temporal verificado',
            reservasCanceladas: 1,
            ocurridoEn: '2026-11-29T20:00:00.000Z',
          },
        ],
      })),
    };

    render(<PharmacyPanel sessionClient={sessionClient} suspensionClient={suspensionClient} />);
    await waitFor(() => expect(screen.getByText('Farmacia suspendida')).toBeTruthy());
    expect(screen.getByText(/Cierre sanitario temporal verificado/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Inventario' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reservas' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Personal' })).toBeNull();
  });
});
