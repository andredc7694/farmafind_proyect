// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PasswordReset } from '../../src/identity/PasswordReset.jsx';
import { ForcedPasswordChange } from '../../src/identity/ForcedPasswordChange.jsx';
import { MfaEnroll } from '../../src/identity/MfaEnroll.jsx';
import { MyInvitations } from '../../src/identity/MyInvitations.jsx';
import { OwnReservations } from '../../src/reservations/OwnReservations.jsx';
import { CreateReservation } from '../../src/reservations/CreateReservation.jsx';

afterEach(cleanup);

const PH_ID = '11111111-1111-4111-8111-111111111111';
const MED_ID = '22222222-2222-4222-8222-222222222222';

describe('Spec 037 Fase 3 · Cuenta, seguridad y reservas (T019–T024)', () => {
  it('PasswordReset muestra Stepper de 2 pasos y terminología unificada «contraseña»', () => {
    const api = { requestPasswordReset: vi.fn(), confirmPasswordReset: vi.fn() };
    const { container } = render(<PasswordReset api={api} onDone={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Restablecer contraseña' })).toBeTruthy();
    expect(container.querySelector('.ff-stepper')).toBeTruthy();
    expect(screen.getByText('Solicitar código')).toBeTruthy();
    expect(screen.getByText('Nueva contraseña')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\bclave\b/i);
  });

  it('ForcedPasswordChange usa «contraseña» sin dejar «clave»', () => {
    const { container } = render(<ForcedPasswordChange onSubmit={() => {}} onLogout={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Define tu contraseña definitiva' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/\bclave\b/i);
  });

  it('MfaEnroll envuelve el QR en contenedor blanco seguro incluso en modo oscuro', async () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    try {
      const api = {
        enrollMfa: vi.fn().mockResolvedValue({
          secret: 'JBSWY3DPEHPK3PXP',
          otpauthUri: 'otpauth://totp/FarmaFind:admin%40example.invalid?secret=JBSWY3DPEHPK3PXP&issuer=FarmaFind',
        }),
        activateMfa: vi.fn(),
      };
      const { container } = render(<MfaEnroll mode="enroll" autoStart api={api} onDone={() => {}} onLogout={() => {}} />);
      const qr = await screen.findByRole('img', { name: 'Código QR para verificación en dos pasos' });
      const wrapper = qr.closest('.mfa-qr-safe');
      expect(wrapper).toBeTruthy();
      expect(wrapper.getAttribute('data-qr-safe')).toBe('light');
      expect(wrapper.style.background).toBe('rgb(255, 255, 255)');
      expect(container.querySelector('.mfa-secret-code')?.textContent).toBe('JBSW Y3DP EHPK 3PXP');
    } finally {
      document.documentElement.removeAttribute('data-theme');
    }
  });

  it('OwnReservations exige confirmación modal roja antes de cancelar y muestra estado vacío ilustrado', () => {
    const onCancel = vi.fn();
    const { rerender, container } = render(
      <OwnReservations
        busy={false}
        onCancel={onCancel}
        items={[{ id: 'r-1', state: 'PENDIENTE', medication: 'Paracetamol 500 mg', quantity: 1 }]}
      />,
    );
    expect(container.querySelector('.ff-badge--warning')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }));
    expect(onCancel).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Volver' }));
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar reserva' }));
    expect(onCancel).toHaveBeenCalledWith('r-1');

    rerender(<OwnReservations busy={false} onCancel={onCancel} items={[]} />);
    expect(screen.getByText('No tienes reservas.')).toBeTruthy();
  });

  it('MyInvitations exige confirmación roja antes de rechazar', async () => {
    const api = {
      listMine: vi.fn().mockResolvedValue([{ id: 'inv-1', pharmacyName: 'Botica Huamanga', expiresAt: '2026-12-30T10:00:00Z' }]),
      accept: vi.fn(),
      decline: vi.fn().mockResolvedValue(null),
    };
    render(<MyInvitations api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar' }));
    expect(api.decline).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(api.decline).not.toHaveBeenCalled();
  });

  it('CreateReservation muestra ilustración SVG de forma farmacéutica y pills sincronizadas de nivel', async () => {
    const loadOfferOptions = vi.fn().mockResolvedValue({
      medicamento: { id: MED_ID, nombreComercial: 'Paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100', formaFarmaceutica: 'tableta' },
      opcionesVenta: [
        { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 100, precioCentavos: 3500, precioUnitarioRefCentavos: 35 },
        { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 450, precioUnitarioRefCentavos: 45 },
      ],
    });
    const { container } = render(
      <CreateReservation pharmacyId={PH_ID} medicationId={MED_ID} loadOfferOptions={loadOfferOptions} onCreate={() => {}} busy={false} />,
    );
    await screen.findByRole('group', { name: /Presentación o nivel de venta/i });
    expect(container.querySelector('[data-dosage-kind="tablet"]')).toBeTruthy();
    const pills = screen.getByRole('group', { name: /Presentación o nivel de venta/i });
    fireEvent.click(within(pills).getByRole('button', { name: /Blíster/ }));
    expect(within(pills).getByRole('button', { name: /Blíster/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
