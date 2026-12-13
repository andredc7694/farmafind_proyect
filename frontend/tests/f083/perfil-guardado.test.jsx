// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NOTICE_AUTO_HIDE_MS, Profile } from '../../src/identity/Profile.jsx';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const base = {
  userId: 'u1', displayName: 'Ana', phone: '999000111', theme: 'CLARO',
  notifyReservations: true, notifySecurity: true, email: 'ana@example.test', emailVerified: true,
};

function makeApi(overrides = {}) {
  return {
    get: vi.fn().mockResolvedValue(base),
    update: vi.fn().mockImplementation(async patch => ({ ...base, ...patch })),
    requestEmailVerification: vi.fn().mockResolvedValue(null),
    verifyEmail: vi.fn().mockResolvedValue(null),
    changeEmail: vi.fn().mockResolvedValue(null),
    changePassword: vi.fn().mockResolvedValue(null),
    listSessions: vi.fn().mockResolvedValue([{ id: 's1', createdAt: '2026-11-28T10:00:00.000Z', current: true }]),
    revokeSession: vi.fn().mockResolvedValue(null),
    revokeOtherSessions: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe('F08.3 · H5 Confirmación visible en Mi perfil (D-03 A, D-04 A)', () => {
  it('Datos personales: botón «✓ Guardado» desactivado hasta editar, aviso específico en role=status y desaparece a los 6 s', async () => {
    const api = makeApi();
    render(<Profile api={api} />);
    const nameInput = await screen.findByLabelText('Nombre');
    const card = nameInput.closest('section');
    const btn = within(card).getByRole('button', { name: 'Guardar datos' });
    expect(btn.disabled).toBe(true); // sin cambios todavía

    vi.useFakeTimers();
    fireEvent.change(nameInput, { target: { value: 'Ana Pérez' } });
    expect(btn.disabled).toBe(false);
    await act(async () => { fireEvent.submit(btn.closest('form')); });

    expect(btn.textContent).toBe('✓ Guardado');
    expect(btn.disabled).toBe(true);
    const live = within(card).getByRole('status');
    expect(live.textContent).toContain('Tu nombre se actualizó.');

    // Desaparece solo a los 6 segundos
    act(() => { vi.advanceTimersByTime(NOTICE_AUTO_HIDE_MS - 100); });
    expect(live.textContent).toContain('Tu nombre se actualizó.');
    act(() => { vi.advanceTimersByTime(200); });
    expect(live.textContent).toBe('');

    // Al volver a editar, el botón se reactiva
    fireEvent.change(nameInput, { target: { value: 'Ana María' } });
    expect(btn.textContent).toBe('Guardar datos');
    expect(btn.disabled).toBe(false);
  });

  it('Correo (D-03 A), Contraseña y Avisos cambian su botón y anuncian lo que cambió', async () => {
    const api = makeApi();
    render(<Profile api={api} />);
    await screen.findByLabelText('Nombre');
    vi.useFakeTimers();

    // Correo -> «✓ Enviado»
    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));
    const emailCard = screen.getByRole('heading', { name: 'Correo' }).closest('section');
    fireEvent.change(within(emailCard).getByLabelText('Correo nuevo'), { target: { value: 'nueva@example.test' } });
    fireEvent.change(within(emailCard).getByLabelText('Tu contraseña actual'), { target: { value: 'actual-123456' } });
    const emailBtn = within(emailCard).getByRole('button', { name: 'Pedir cambio de correo' });
    await act(async () => { fireEvent.submit(emailBtn.closest('form')); });
    expect(emailBtn.textContent).toBe('✓ Enviado');
    expect(emailBtn.disabled).toBe(true);
    expect(within(emailCard).getByRole('status').textContent).toContain('te enviamos un código');
    fireEvent.change(within(emailCard).getByLabelText('Correo nuevo'), { target: { value: 'otra@example.test' } });
    expect(emailBtn.textContent).toBe('Pedir cambio de correo');
    expect(emailBtn.disabled).toBe(false);

    // Contraseña -> «✓ Guardado»
    const passCard = screen.getByRole('heading', { name: 'Contraseña' }).closest('section');
    fireEvent.change(within(passCard).getByLabelText('Contraseña actual'), { target: { value: 'actual-123456' } });
    fireEvent.change(within(passCard).getByLabelText(/Contraseña nueva/), { target: { value: 'nueva-clave-1234' } });
    fireEvent.change(within(passCard).getByLabelText('Repite la contraseña nueva'), { target: { value: 'nueva-clave-1234' } });
    const passBtn = within(passCard).getByRole('button', { name: 'Cambiar contraseña' });
    await act(async () => { fireEvent.submit(passBtn.closest('form')); });
    expect(passBtn.textContent).toBe('✓ Guardado');
    expect(passBtn.disabled).toBe(true);
    expect(within(passCard).getByRole('status').textContent).toContain('Tu contraseña se cambió');
    fireEvent.change(within(passCard).getByLabelText('Contraseña actual'), { target: { value: 'x' } });
    expect(passBtn.textContent).toBe('Cambiar contraseña');
    expect(passBtn.disabled).toBe(false);

    // Avisos -> «✓ Guardado»
    fireEvent.click(screen.getByRole('button', { name: 'Avisos' }));
    const noticesCard = screen.getByRole('heading', { name: 'Avisos' }).closest('section');
    fireEvent.click(within(noticesCard).getByLabelText('Avisos de seguridad'));
    const noticesBtn = within(noticesCard).getByRole('button', { name: 'Guardar avisos' });
    await act(async () => { fireEvent.submit(noticesBtn.closest('form')); });
    expect(noticesBtn.textContent).toBe('✓ Guardado');
    expect(noticesBtn.disabled).toBe(true);
    expect(within(noticesCard).getByRole('status').textContent).toContain('Desactivaste los avisos de seguridad.');
  });

  it('si falla, el error queda visible (no desaparece solo) y el botón sigue activo', async () => {
    const api = makeApi({ update: vi.fn().mockRejectedValue(new Error('500')) });
    render(<Profile api={api} />);
    const nameInput = await screen.findByLabelText('Nombre');
    const card = nameInput.closest('section');
    const btn = within(card).getByRole('button', { name: 'Guardar datos' });
    vi.useFakeTimers();

    fireEvent.change(nameInput, { target: { value: 'Ana Error' } });
    await act(async () => { fireEvent.submit(btn.closest('form')); });
    expect(btn.textContent).toBe('Guardar datos');
    expect(btn.disabled).toBe(false);
    expect(within(card).getByRole('alert').textContent).toContain('No se pudieron guardar los datos');

    act(() => { vi.advanceTimersByTime(NOTICE_AUTO_HIDE_MS * 2); });
    expect(within(card).getByRole('alert').textContent).toContain('No se pudieron guardar los datos');
  });
});
