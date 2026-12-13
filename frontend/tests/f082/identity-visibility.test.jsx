// @vitest-environment jsdom
// F08.2 (spec 026): qué ve cada cuenta. La interfaz solo decide qué mostrar; el servidor sigue autorizando todo.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  session: vi.fn(), memberships: vi.fn().mockResolvedValue([]), selectPharmacy: vi.fn(), logout: vi.fn(), verifyMfa: vi.fn(), enrollMfa: vi.fn(),
}));
vi.mock('../../src/identity/session-client.js', () => ({ createSessionClient: () => api }));
vi.mock('../../src/identity/MyInvitations.jsx', () => ({ MyInvitations: () => null }));
vi.mock('../../src/identity/MembershipAdmin.jsx', () => ({ MembershipAdmin: () => null }));
vi.mock('../../src/identity/StaffAdmin.jsx', () => ({ StaffAdmin: () => null }));
vi.mock('../../src/identity/Profile.jsx', () => ({ Profile: ({ security, roles = [], adminHref, invitations = [], showReservations }) => (
  <div data-testid="profile" data-roles={roles.join('|')} data-admin-href={adminHref ?? ''} data-invitations={invitations.length} data-show-reservations={showReservations}>{security}</div>
) }));

import { IdentityApp } from '../../src/identity/IdentityApp.jsx';
import { ProfilePage, isPlatformReviewer } from '../../src/identity/ProfilePage.jsx';

afterEach(() => { cleanup(); vi.clearAllMocks(); window.history.replaceState({}, '', '/'); });
const client = { userId: 'u-cliente', email: 'cliente@ficticio.test', activePharmacyId: null };
const forbidden = () => Promise.reject(Object.assign(new Error('No tienes permiso para esta operación.'), { status: 403 }));

describe('F082-FR-015 · segundo factor: alta solo para revisores de la plataforma', () => {
  it('isPlatformReviewer: sí con solicitudes o ubicaciones de plataforma; no si ambas comprobaciones fallan', async () => {
    expect(await isPlatformReviewer({ applications: { canReview: async () => [] }, locations: { canReview: async () => false } })).toBe(true);
    expect(await isPlatformReviewer({ applications: { canReview: forbidden }, locations: { canReview: async () => true } })).toBe(true);
    expect(await isPlatformReviewer({ applications: { canReview: forbidden }, locations: { canReview: async () => false } })).toBe(false);
  });

  it('revisor de la plataforma: «Mi perfil» muestra la tarjeta «Verificación en dos pasos» con la activación', async () => {
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue(client) }} reviewerCheck={async () => true} />);
    expect(await screen.findByRole('heading', { name: 'Verificación en dos pasos' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Activar segundo factor' })).toBeTruthy();
  });

  it('cuenta con rol de plataforma (mfaRequirement=ENROLL o ACTIVE): «Mi perfil» muestra «Verificación en dos pasos» aunque reviewerCheck sea false', async () => {
    const check = vi.fn().mockResolvedValue(false);
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue({ ...client, mfaRequirement: 'ENROLL' }) }} reviewerCheck={check} />);
    expect(await screen.findByRole('heading', { name: 'Verificación en dos pasos' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Activar segundo factor' })).toBeTruthy();
    cleanup();
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue({ ...client, mfaRequirement: 'ACTIVE' }) }} reviewerCheck={check} />);
    expect(await screen.findByRole('heading', { name: 'Verificación en dos pasos' })).toBeTruthy();
    expect(screen.getByText(/Segundo factor activo en esta sesión/)).toBeTruthy();
  });

  it('cliente y dueño: «Mi perfil» sin tarjeta «Verificación en dos pasos»', async () => {
    const check = vi.fn().mockResolvedValue(false);
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue(client) }} reviewerCheck={check} />);
    await screen.findByTestId('profile');
    await waitFor(() => expect(check).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Verificación en dos pasos' })).toBeNull();
    expect(screen.queryByText('Activar segundo factor')).toBeNull();
  });

  it('trabajador con GEO_LOCATION_REVIEW delegado (permiso de farmacia, no de plataforma) no ve el segundo factor', async () => {
    // Su membresía trae GEO_LOCATION_REVIEW, pero las rutas /platform/** le responden 403.
    api.memberships.mockResolvedValue([{ pharmacyId: 'f1', pharmacyName: 'Farmacia Ficticia', delegationCodes: ['GEO_LOCATION_REVIEW'] }]);
    const reviewerCheck = vi.fn(() => isPlatformReviewer({ applications: { canReview: forbidden }, locations: { canReview: async () => false } }));
    render(<ProfilePage sessionClient={{ ...api, session: vi.fn().mockResolvedValue(client) }} reviewerCheck={reviewerCheck} />);
    await screen.findByTestId('profile');
    // Sin espera fija: se aguarda la respuesta real de la comprobación antes de afirmar que no aparece nada.
    await waitFor(() => expect(reviewerCheck).toHaveBeenCalled());
    await act(async () => { expect(await reviewerCheck.mock.results[0].value).toBe(false); });
    expect(screen.queryByRole('heading', { name: 'Verificación en dos pasos' })).toBeNull();
    expect(screen.queryByText('Activar segundo factor')).toBeNull();
  });

  it('Mi perfil recibe roles existentes, invitaciones pendientes y la primera sección admin autorizada', async () => {
    const sessionClient = { ...api, session: vi.fn().mockResolvedValue(client), memberships: vi.fn().mockResolvedValue([
      { pharmacyId: 'f1', roleCode: 'DUENO', delegationCodes: [] },
    ]) };
    const invitationClient = { listMine: vi.fn().mockResolvedValue([{ id: 'i1', state: 'PENDIENTE' }]) };
    const platformAccessCheck = vi.fn().mockResolvedValue({
      canReview: false, canManagePharmacies: false, canReviewLocations: true, canReviewCatalog: true,
    });
    render(<ProfilePage sessionClient={sessionClient} invitationClient={invitationClient} platformAccessCheck={platformAccessCheck} />);
    const profile = await screen.findByTestId('profile');
    expect(profile.dataset.roles).toBe('Dueño|Administración');
    expect(profile.dataset.adminHref).toBe('/admin/farmacias/ubicaciones');
    expect(profile.dataset.invitations).toBe('1');
    expect(profile.dataset.showReservations).toBe('false');
    expect(invitationClient.listMine).toHaveBeenCalledTimes(1);
  });

  it('Mi perfil muestra Mis reservas a clientes y lo omite a administradores', async () => {
    const sessionClient = { ...api, session: vi.fn().mockResolvedValue(client), memberships: vi.fn().mockResolvedValue([]) };
    const noAdminAccess = async () => ({ canReview: false, canManagePharmacies: false, canReviewLocations: false, canReviewCatalog: false });
    render(<ProfilePage sessionClient={sessionClient} platformAccessCheck={noAdminAccess} />);
    expect((await screen.findByTestId('profile')).dataset.showReservations).toBe('true');
    cleanup();
    const adminAccess = async () => ({ canReview: true, canManagePharmacies: false, canReviewLocations: false, canReviewCatalog: false });
    render(<ProfilePage sessionClient={sessionClient} platformAccessCheck={adminAccess} />);
    expect((await screen.findByTestId('profile')).dataset.showReservations).toBe('false');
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

  it('la ruta antigua de cuenta autenticada redirige a Mi perfil y no muestra la tarjeta repetida', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValue([]);
    window.history.replaceState({}, '', '/identity');
    const onLegacyRedirect = vi.fn();
    render(<IdentityApp onLegacyRedirect={onLegacyRedirect} />);
    await waitFor(() => expect(onLegacyRedirect).toHaveBeenCalledWith('/mi-perfil'));
    expect(screen.queryByRole('link', { name: 'Mi perfil' })).toBeNull();
    expect(screen.queryByText('Activar segundo factor')).toBeNull();
    expect(screen.queryByText(/Segundo factor/)).toBeNull();
  });

  it('F082-FR-014: «Selecciona tu farmacia» oculto sin farmacias y visible con una', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValue([]);
    render(<IdentityApp />);
    await waitFor(() => expect(api.memberships).toHaveBeenCalled());
    await screen.findByRole('heading', { name: 'Sesión activa' });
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
    await screen.findByRole('heading', { name: 'Sesión activa' });
    // El enlace puede verse antes de que corran los efectos: la primera consulta confirma que ya se escucha «focus».
    await waitFor(() => expect(api.memberships).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Selecciona tu farmacia')).toBeNull();
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByText('Farmacia Aprobada')).toBeTruthy();
    expect(api.memberships).toHaveBeenCalledTimes(2);
  });

  it('mfaRequirement=ENROLL: al entrar lleva siempre a la pantalla de activación con QR y campo de 6 dígitos', async () => {
    api.session.mockResolvedValue({ ...client, mfaRequirement: 'ENROLL' });
    api.enrollMfa.mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUri: 'otpauth://totp/FarmaFind:revisor%40example.invalid?secret=JBSWY3DPEHPK3PXP&issuer=FarmaFind&digits=6&period=30',
    });
    render(<IdentityApp />);
    expect(await screen.findByRole('heading', { name: 'Verificación en dos pasos' })).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'Código QR para verificación en dos pasos' })).toBeTruthy();
    expect(screen.getByLabelText('Primer código generado')).toBeTruthy();
    expect(api.enrollMfa).toHaveBeenCalledTimes(1);
    expect(api.memberships).not.toHaveBeenCalled();
  });

  it('Inventario sin farmacias muestra un aviso corto en lugar del selector vacío', async () => {
    api.session.mockResolvedValue(client);
    api.memberships.mockResolvedValue([]);
    render(<IdentityApp inventoryMode />);
    expect(await screen.findByText(/Esta área es para cuentas que trabajan en una farmacia/)).toBeTruthy();
  });
});
