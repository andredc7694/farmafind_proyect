// @vitest-environment jsdom
import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';

const state=vi.hoisted(()=>({
  session:vi.fn(),memberships:vi.fn(),canReview:vi.fn(),
}));
vi.mock('../../src/identity/session-client.js',()=>({
  createSessionClient:()=>({session:state.session,memberships:state.memberships}),
}));
vi.mock('../../src/pharmacies/application-client.js',()=>({
  createPharmacyApplicationClient:()=>({canReview:state.canReview}),
}));
import {AppShell} from '../../src/app/AppShell.jsx';

afterEach(()=>{cleanup();vi.clearAllMocks();});

describe('F02.5 navegación de plataforma',()=>{
  it('ofrece menú lateral administrativo con acciones de contraer y cajón',async()=>{
    state.session.mockResolvedValue({id:'reviewer'});
    state.memberships.mockResolvedValue([]);
    state.canReview.mockResolvedValue([]);
    render(<AppShell path="/admin/farmacias/solicitudes"><p>Contenido administrativo</p></AppShell>);
    const sidebar=await screen.findByRole('complementary',{name:'Menú lateral de Administración'});
    expect((await within(sidebar).findByRole('link',{name:'Revisar solicitudes'})).getAttribute('aria-current')).toBe('page');
    expect(within(sidebar).getByRole('link',{name:'Volver al sitio público'}).getAttribute('href')).toBe('/');
    fireEvent.click(within(sidebar).getByRole('button',{name:'Colapsar menú lateral'}));
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-collapsed')).toBe(true);
    fireEvent.click(within(sidebar).getByRole('button',{name:'Expandir menú lateral'}));
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-collapsed')).toBe(false);
    fireEvent.click(screen.getByRole('button',{name:'Abrir menú de Administración'}));
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-mobile-open')).toBe(true);
    fireEvent.keyDown(document,{key:'Escape'});
    expect(sidebar.closest('.ff-sidebar-layout').classList.contains('is-mobile-open')).toBe(false);
  });
  it('muestra el acceso cuando la API autoriza consultar solicitudes',async()=>{
    state.session.mockResolvedValue({id:'reviewer'});
    state.memberships.mockResolvedValue([]);
    state.canReview.mockResolvedValue([]);
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    expect((await screen.findByRole('link',{name:'Administración'})).getAttribute('href'))
      .toBe('/admin/farmacias/solicitudes');
  });
  it('no muestra el acceso a una cuenta normal denegada por la API',async()=>{
    state.session.mockResolvedValue({id:'ordinary'});
    state.memberships.mockResolvedValue([]);
    state.canReview.mockRejectedValue(new Error('No tienes permiso'));
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    await waitFor(()=>expect(state.canReview).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('link',{name:'Revisar solicitudes'})).toBeNull();
  });
  it('no muestra un menú lateral administrativo vacío si no hay enlaces autorizados',async()=>{
    state.session.mockResolvedValue({id:'ordinary'});
    state.memberships.mockResolvedValue([]);
    state.canReview.mockRejectedValue(new Error('No tienes permiso'));
    render(<AppShell path="/admin/catalogo/propuestas"><p>Sin acceso autorizado</p></AppShell>);
    await waitFor(()=>expect(state.canReview).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('complementary',{name:'Menú lateral de Administración'})).toBeNull();
    expect(screen.getByText('Sin acceso autorizado')).toBeTruthy();
  });
  it('no consulta el panel si no existe sesión',async()=>{
    state.session.mockResolvedValue(null);
    render(<AppShell path="/identity"><p>Cuenta</p></AppShell>);
    await waitFor(()=>expect(state.session).toHaveBeenCalledTimes(1));
    expect(state.canReview).not.toHaveBeenCalled();
    expect(screen.queryByRole('link',{name:'Revisar solicitudes'})).toBeNull();
  });
});
