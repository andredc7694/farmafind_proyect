// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const api = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock('../../src/identity/session-client.js', () => ({ createSessionClient: () => api }));
vi.mock('../../src/reservations/ReservationsView.jsx', () => ({ ReservationsView: () => <p>Datos privados de reservas</p> }));

import { IdentityApp } from '../../src/identity/IdentityApp.jsx';

afterEach(cleanup);

describe('sesión terminada F08', () => {
  it('retira los datos privados cuando F01 declara la sesión terminada', async () => {
    api.session.mockResolvedValue({ email: 'persona@example.invalid' });
    render(<IdentityApp reservationsMode />);
    expect(await screen.findByText('Datos privados de reservas')).toBeTruthy();
    api.session.mockResolvedValueOnce(null);
    fireEvent(window, new Event('focus'));
    expect(await screen.findByText(/Tu sesión terminó o expiró/)).toBeTruthy();
    expect(screen.queryByText('Datos privados de reservas')).toBeNull();
    expect(screen.queryByText('persona@example.invalid')).toBeNull();
  });
});
