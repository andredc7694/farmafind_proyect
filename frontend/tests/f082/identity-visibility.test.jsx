// @vitest-environment jsdom
// F08.2 (spec 026): qué ve cada cuenta. La interfaz solo decide qué mostrar; el servidor sigue autorizando todo.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  session: vi.fn(), memberships: vi.fn(), selectPharmacy: vi.fn(), logout: vi.fn(), verifyMfa: vi.fn(), enrollMfa: vi.fn(),
}));
vi.mock('../../src/identity/session-client.js', () => ({ createSessionClient: () => api }));
vi.mock('../../src/identity/MyInvitations.jsx', () => ({ MyInvitations: () => null }));
vi.mock('../../src/identity/MembershipAdmin.jsx', () => ({ MembershipAdmin: () => null }));
vi.mock('../../src/identity/StaffAdmin.jsx', () => ({ StaffAdmin: () => null }));
vi.mock('../../src/identity/Profile.jsx', () => ({ Profile: () => <div data-testid="profile" /> }));

import { IdentityApp } from '../../src/identity/IdentityApp.jsx';
import { ProfilePage, isPlatformReviewer } from '../../src/identity/ProfilePage.jsx';

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const client = { userId: 'u-cliente', email: 'cliente@ficticio.test', activePharmacyId: null };
const forbidden = () => Promise.reject(Object.assign(new Error('No tienes permiso para esta operación.'), { status: 403 }));

describe('F082-FR-015 · segundo factor: alta solo para revisores de la plataforma', () => {
  it('isPlatformReviewer: sí con solicitudes o ubicaciones de plataforma; no si ambas comprobaciones fallan', async () => {
    expect(await isPlatformReviewer({ applications: { canReview: async () => [] }, locations: { canReview: async () => false } })).toBe(true);
    expect(await isPlatformReviewer({ applications: { canReview: forbidden }, locations: { canReview: async () => true } })).toBe(true);
    expect(await isPlatformReviewer({ applications: { canReview: forbidden }, locations: { canReview: async () => false } })).toBe(false);
  });

  it('revisor de la plataforma: «Mi perfil» muestra la sexta tarjeta «Seguridad» con la activación', async () => {
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue(client) }} reviewerCheck={async () => true} />);
    expect(await screen.findByRole('heading', { name: 'Seguridad' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Activar segundo factor' })).toBeTruthy();
  });

  it('cliente y dueño: «Mi perfil» sin tarjeta «Seguridad»', async () => {
    const check = vi.fn().mockResolvedValue(false);
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue(client) }} reviewerCheck={check} />);
    await screen.findByTestId('profile');
    await waitFor(() => expect(check).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Seguridad' })).toBeNull();
    expect(screen.queryByText('Activar segundo factor')).toBeNull();
  });

  it('trabajador con GEO_LOCATION_REVIEW delegado (permiso de farmacia, no de plataforma) no ve el segundo factor', async () => {
    // Su membresía trae GEO_LOCATION_REVIEW, pero las rutas /platform/** le responden 403.
    api.memberships.mockResolvedValue([{ pharmacyId: 'f1', pharmacyName: 'Farmacia Ficticia', delegationCodes: ['GEO_LOCATION_REVIEW'] }]);
    const reviewerCheck = () => isPlatformReviewer({ applications: { canReview: forbidden }, locations: { canReview: async () => false } });
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue(client) }} reviewerCheck={reviewerCheck} />);
    await screen.findByTestId('profile');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(screen.queryByRole('heading', { name: 'Seguridad' })).toBeNull();
    expect(screen.queryByText('Activar segundo factor')).toBeNull();
  });
});

describe('F082 · /identity', () => {
  it('la verificación del código al iniciar sesión aparece siempre que el servidor la exija (MFA_PENDIENTE), para cualquier cuenta', async () => {
    for (const account of [client, { userId: 'u-dueno', email: 'dueno@ficticio.test', activePharmacyId: null }]) {
      api.session.mockResolvedValue({ ...account, restriction: 'MFA_PENDIENTE' });
      render(<IdentityApp />);
      expect(await screen.findByLabelText('Código de verificación')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Segundo factor' })).toBeTruthy();
      expect(api.memberships).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('sin restricción: no hay alta del segundo factor ni perfil repetido; hay enlace a «Mi perfil»', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValue([]);
    render(<IdentityApp />);
    expect(await screen.findByRole('link', { name: 'Mi perfil' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mi perfil' }).getAttribute('href')).toBe('/mi-perfil');
    expect(screen.queryByText('Activar segundo factor')).toBeNull();
    expect(screen.queryByText(/Segundo factor/)).toBeNull();
    expect(screen.queryByText('Mi perfil y seguridad')).toBeNull();
  });

  it('F082-FR-014: «Selecciona tu farmacia» oculto sin farmacias y visible con una', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValue([]);
    render(<IdentityApp />);
    await waitFor(() => expect(api.memberships).toHaveBeenCalled());
    await screen.findByRole('link', { name: 'Mi perfil' });
    expect(screen.queryByText('Selecciona tu farmacia')).toBeNull();
    expect(screen.queryByText(/No tienes farmacias/)).toBeNull();
    cleanup();
    api.memberships.mockResolvedValue([{ pharmacyId: 'f1', pharmacyName: 'Farmacia Ficticia', delegationCodes: [] }]);
    render(<IdentityApp />);
    expect(await screen.findByText('Selecciona tu farmacia')).toBeTruthy();
  });

  it('F082-FR-014: al volver a la pestaña se vuelve a pedir la lista y aparece la farmacia recién aprobada', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValueOnce([]).mockResolvedValue([{ pharmacyId: 'f1', pharmacyName: 'Farmacia Aprobada', delegationCodes: [] }]);
    render(<IdentityApp />);
    await screen.findByRole('link', { name: 'Mi perfil' });
    expect(screen.queryByText('Selecciona tu farmacia')).toBeNull();
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByText('Farmacia Aprobada')).toBeTruthy();
  });

  it('Inventario sin farmacias muestra un aviso corto en lugar del selector vacío', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValue([]);
    render(<IdentityApp inventoryMode />);
    expect(await screen.findByText(/Esta área es para cuentas que trabajan en una farmacia/)).toBeTruthy();
  });
});
