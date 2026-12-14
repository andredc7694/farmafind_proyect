// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => vi.fn()); // los módulos lo piden al importarse
vi.mock('../../src/identity/session-client.js', () => ({
  createSessionClient: () => ({ session, memberships: vi.fn().mockResolvedValue([]) }),
}));
vi.mock('../../src/reservations/reservations-client.js', () => ({
  createReservationsClient: () => ({ own: vi.fn().mockResolvedValue([]), offerOptions: vi.fn().mockResolvedValue([]) }),
}));

import { IdentityApp } from '../../src/identity/IdentityApp.jsx';

afterEach(() => { cleanup(); session.mockReset(); });

describe('/reservations según la sesión', () => {
  it('sin sesión ofrece iniciar sesión en la misma página', async () => {
    session.mockResolvedValue(null);
    render(<IdentityApp reservationsMode />);
    expect(await screen.findByRole('button', { name: 'Iniciar sesión' })).toBeTruthy();
    expect(screen.getByText(/Inicia sesión para consultar tus reservas/)).toBeTruthy();
    expect(screen.queryByText('No se pudieron consultar las reservas.')).toBeNull();
  });

  it('con sesión muestra solo las reservas, sin la tarjeta de acceso', async () => {
    session.mockResolvedValue({ email: 'cliente@example.test' });
    render(<IdentityApp reservationsMode />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis reservas' })).toBeTruthy();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Sesión activa' })).toBeNull();
  });
});
