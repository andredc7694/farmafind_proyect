// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CreateReservation } from '../../src/reservations/CreateReservation.jsx';
import { OwnReservations } from '../../src/reservations/OwnReservations.jsx';
import { PharmacyReservations } from '../../src/reservations/PharmacyReservations.jsx';

afterEach(cleanup);

const PH_ID = '11111111-1111-4111-8111-111111111111';
const MED_ID = '22222222-2222-4222-8222-222222222222';

describe('Spec 036c · T032 Reservas por nivel de venta (React)', () => {
  it('preselecciona el nivel elegido desde búsqueda y envía ese nivel', async () => {
    const onCreate = vi.fn();
    const loadOfferOptions = vi.fn().mockResolvedValue({ opcionesVenta: [
      { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 100, precioCentavos: 4000 },
      { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 500 },
    ] });
    render(<CreateReservation pharmacyId={PH_ID} medicationId={MED_ID} initialSaleLevel="FRACCION" loadOfferOptions={loadOfferOptions} onCreate={onCreate} busy={false} />);
    const option = await screen.findByRole('button', { name: /Blíster/ });
    expect(option.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Solicitar reserva/i }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith(MED_ID, 1, undefined, 'FRACCION'));
  });
  it('CreateReservation carga opciones reales desde /opciones, calcula total del momento y envía saleLevel', async () => {
    const loadOfferOptions = vi.fn().mockResolvedValue({
      medicamento: { id: MED_ID, nombreComercial: 'Paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100' },
      opcionesVenta: [
        { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 100, precioCentavos: 4000, precioUnitarioRefCentavos: 40 },
        { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 500, precioUnitarioRefCentavos: 50 },
        { nivel: 'UNIDAD', etiqueta: 'tableta', unidadesPorNivel: 1, precioCentavos: 250, precioUnitarioRefCentavos: 250 },
      ],
    });
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<CreateReservation pharmacyId={PH_ID} medicationId={MED_ID} loadOfferOptions={loadOfferOptions} onCreate={onCreate} busy={false} />);

    const levels = await screen.findByRole('group', { name: /Presentación o nivel de venta/i });
    const blister = screen.getByRole('button', { name: /Blíster/ });
    expect(levels.querySelector('select')).toBeNull();
    fireEvent.click(blister);
    expect(blister.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText(/Cantidad/i), { target: { value: '2' } });
    expect(screen.getByText(/S\/ 10\.00/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Solicitar reserva/i }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith(MED_ID, 2, undefined, 'FRACCION'));
  });

  it('OwnReservations y PharmacyReservations muestran nivel, cantidad y total congelado', async () => {
    const items = [{
      id: 'res-1', state: 'PENDIENTE', medication: 'paracetamol 500 mg tableta x 100',
      quantity: 2, saleLevel: 'FRACCION', saleLevelLabel: 'blíster', baseUnitFactor: 10, baseUnits: 20,
      unitPriceCents: 500, totalPriceCents: 1000, pickupExpiresAt: null, pickupPreference: null,
    }];
    render(<OwnReservations items={items} busy={false} onCancel={() => {}} />);
    expect(screen.getByText('2 blíster (x10) · Total: S/ 10.00')).toBeTruthy();

    cleanup();
    const client = {
      settings: vi.fn().mockResolvedValue({ pickupWindowHours: 4 }),
      queue: vi.fn().mockResolvedValue(items),
    };
    render(<PharmacyReservations client={client} pharmacyId={PH_ID} capabilities={['reservation.read', 'reservation.accept']} />);
    expect(await screen.findByText(/2 blíster \(x10\) · Total: S\/ 10\.00/)).toBeTruthy();
  });
});
