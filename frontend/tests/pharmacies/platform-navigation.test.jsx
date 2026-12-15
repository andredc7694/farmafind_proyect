// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  session: vi.fn(), memberships: vi.fn(), canReview: vi.fn(), own: vi.fn(),
  canManagePharmacies: vi.fn(), canReviewLocations: vi.fn(), reviewAccess: vi.fn(),
}));
vi.mock('../../src/identity/session-client.js', () => ({
  createSessionClient: () => ({ session: state.session, memberships: state.memberships }),
}));
vi.mock('../../src/pharmacies/application-client.js', () => ({
  createPharmacyApplicationClient: () => ({ canReview: state.canReview, own: state.own }),
}));
vi.mock('../../src/pharmacies/suspension-client.js', () => ({
  createPharmacySuspensionClient: () => ({ canManagePharmacies: state.canManagePharmacies }),
}));
vi.mock('../../src/geolocation/my-pharmacy-clients.js', () => ({
  createPlatformLocationClient: () => ({ canReview: state.canReviewLocations }),
}));
vi.mock('../../src/inventory/catalog-proposals-client.js', () => ({
  createCatalogProposalsClient: () => ({ reviewAccess: state.reviewAccess }),
}));
import { AppShell } from '../../src/app/AppShell.jsx';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function denyUnspecifiedPermissions() {
  state.own.mockResolvedValue([]);
  state.canManagePharmacies.mockResolvedValue(false);
  state.canReviewLocations.mockRejectedValue(new Error('No tienes permiso'));
  state.reviewAccess.mockRejectedValue(new Error('No tienes permiso'));
}

describe('F02.5 navegación de plataforma', () => {
  it('ofrece menú lateral administrativo con acciones de contraer y cajón', async () => {
    state.session.mockResolvedValue({ id: 'reviewer' });
    state.memberships.mockResolvedValue([]);
    state.canReview.mockResolvedValue([]);
    denyUnspecifiedPermissions();
    render(<AppShell path="/admin/farmacias/solicitudes"><p>Contenido administrativo</p></AppShell>);
    const sidebar = await screen.findByRole('complementary', { name: 'Menú lateral de Administración' });
    expect((await within(sidebar).findByRole('link', { name: 'Revisar solicitudes' })).getAttribute('aria-current')).toBe('page');
    expect(within(sidebar).getByRole('link', { name: 'Volver al sitio público' }).getAttribute('href')).toBe('/');
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Contraer menú lateral' }));
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-collapsed')).toBe(true);
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Expandir menú lateral' }));
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-collapsed')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menú de Administración' }));
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-mobile-open')).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-mobile-open')).toBe(false);
  });

  it('muestra el acceso cuando la API autoriza consultar solicitudes', async () => {
    state.session.mockResolvedValue({ id: 'reviewer' });
    state.memberships.mockResolvedValue([]);
    state.canReview.mockResolvedValue([]);
    denyUnspecifiedPermissions();
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    expect((await screen.findByRole('link', { name: 'Administración' })).getAttribute('href'))
      .toBe('/admin/farmacias/solicitudes');
  });

  it('no muestra enlaces ni en la barra ni en Mi cuenta mientras carga el actor', async () => {
    state.session.mockReturnValue(new Promise(() => {}));
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(nav).queryByRole('link', { name: 'Mis reservas' })).toBeNull();
    expect([...nav.querySelectorAll(':scope > a')].map(link => link.textContent)).toEqual(['Inicio', 'Buscar medicamentos', 'Registrar mi farmacia']);

    fireEvent.click(screen.getByText('Mi cuenta'));
    const accountMenu = screen.getByText('Mi cuenta').closest('details');
    expect(within(accountMenu).queryByRole('link', { name: 'Mis reservas' })).toBeNull();
    expect(accountMenu.querySelectorAll('.account-menu-placeholder').length).toBeGreaterThan(0);
  });

  it('cuenta admin cargada no muestra Mis reservas en la barra ni en Mi cuenta', async () => {
    state.session.mockResolvedValue({ id: 'admin' });
    state.memberships.mockResolvedValue([]);
    state.canReview.mockResolvedValue([]);
    denyUnspecifiedPermissions();
    render(<AppShell path="/"><p>Inicio</p></AppShell>);
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    await within(nav).findByRole('link', { name: 'Inicio' });
    expect(within(nav).queryByRole('link', { name: 'Mis reservas' })).toBeNull();
    fireEvent.click(screen.getByText('Mi cuenta'));
    const accountMenu = screen.getByText('Mi cuenta').closest('details');
    expect(within(accountMenu).queryByRole('link', { name: 'Mis reservas' })).toBeNull();
  });

  it('cuenta cliente cargada muestra Mis reservas solo en Mi cuenta', async () => {
    state.session.mockResolvedValue({ id: 'client' });
    state.memberships.mockResolvedValue([]);
    state.canReview.mockRejectedValue(new Error('No tienes permiso'));
    denyUnspecifiedPermissions();
    render(<AppShell path="/"><p>Inicio</p></AppShell>);
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Inicio' })).toBeTruthy());
    expect([...nav.querySelectorAll(':scope > a')].some(link => link.textContent === 'Mis reservas')).toBe(false);
    fireEvent.click(screen.getByText('Mi cuenta'));
    const accountMenu = screen.getByText('Mi cuenta').closest('details');
    expect(within(accountMenu).getByRole('link', { name: 'Mis reservas' })).toBeTruthy();
  });

  it('no muestra el acceso a una cuenta normal denegada por la API', async () => {
    state.session.mockResolvedValue({ id: 'ordinary' });
    state.memberships.mockResolvedValue([]);
    state.canReview.mockRejectedValue(new Error('No tienes permiso'));
    denyUnspecifiedPermissions();
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    await waitFor(() => expect(state.canReview).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('link', { name: 'Revisar solicitudes' })).toBeNull();
  });

  it('conserva el diseño con menú y skeleton mientras cargan sesión y permisos', async () => {
    let resolveSession;
    let rejectReview;
    state.session.mockReturnValue(new Promise(resolve => { resolveSession = resolve; }));
    state.memberships.mockResolvedValue([]);
    state.canReview.mockReturnValue(new Promise((_, reject) => { rejectReview = reject; }));
    denyUnspecifiedPermissions();
    render(<AppShell path="/admin/farmacias/solicitudes"><div className="ff-skeleton" role="status">Cargando contenido</div></AppShell>);

    const layout = document.querySelector('.ff-sidebar-layout');
    expect(layout).toBeTruthy();
    const sidebar = screen.getByRole('complementary', { name: 'Menú lateral de Administración' });
    const nav = within(sidebar).getByRole('navigation', { name: 'Secciones de administración' });
    expect(nav.getAttribute('aria-busy')).toBe('true');
    expect(nav.querySelectorAll('.ff-sidebar__item--skeleton')).toHaveLength(4);
    expect(document.querySelector('main.site-content')).toBeNull();
    expect(screen.getByText('Cargando contenido')).toBeTruthy();

    resolveSession({ id: 'reviewer' });
    await waitFor(() => expect(state.canReview).toHaveBeenCalledTimes(1));
    expect(document.querySelector('.ff-sidebar-layout')).toBe(layout);
    expect(nav.getAttribute('aria-busy')).toBe('true');
    rejectReview(new Error('No tienes permiso'));
    await waitFor(() => expect(document.querySelector('.ff-sidebar-layout')).toBeNull());
  });

  it('no muestra menú lateral cuando la carga termina sin enlaces autorizados', async () => {
    state.session.mockResolvedValue({ id: 'ordinary' });
    state.memberships.mockResolvedValue([]);
    state.canReview.mockRejectedValue(new Error('No tienes permiso'));
    denyUnspecifiedPermissions();
    render(<AppShell path="/admin/catalogo/propuestas"><p>Sin acceso autorizado</p></AppShell>);
    await waitFor(() => expect(document.querySelector('.ff-sidebar-layout')).toBeNull());
    expect(screen.queryByRole('complementary', { name: 'Menú lateral de Administración' })).toBeNull();
    expect(document.querySelector('main.site-content')).toBeTruthy();
    expect(screen.getByText('Sin acceso autorizado')).toBeTruthy();
  });

  it('no consulta el panel si no existe sesión', async () => {
    state.session.mockResolvedValue(null);
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    await waitFor(() => expect(state.session).toHaveBeenCalledTimes(1));
    expect(state.canReview).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Revisar solicitudes' })).toBeNull();
  });
});
