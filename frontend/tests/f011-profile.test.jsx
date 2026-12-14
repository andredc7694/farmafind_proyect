// @vitest-environment jsdom
// F08.2 (spec 026): Mi perfil en tarjetas y sin tema; pruebas actualizadas.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Profile } from '../src/identity/Profile.jsx';
import { createProfileClient } from '../src/identity/profile-client.js';

afterEach(cleanup);
const response = (status, body = null) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const base = { userId: 'u1', displayName: 'Ana', phone: null, theme: 'SISTEMA', notifyReservations: true, notifySecurity: true,
  email: 'ana@example.test', emailVerified: false };
const sessions = [{ id: 's1', createdAt: '2026-11-23T10:00:00.000Z', lastUsedAt: '2026-11-23T10:05:00.000Z', current: true },
  { id: 's2', createdAt: '2026-11-22T10:00:00.000Z', lastUsedAt: '2026-11-22T10:05:00.000Z', current: false }];

function makeApi(overrides = {}) {
  return { get: vi.fn().mockResolvedValue(base), update: vi.fn().mockImplementation(async patch => ({ ...base, ...patch })),
    requestEmailVerification: vi.fn().mockResolvedValue(null), verifyEmail: vi.fn().mockResolvedValue(null),
    changeEmail: vi.fn().mockResolvedValue(null), changePassword: vi.fn().mockResolvedValue(null),
    listSessions: vi.fn().mockResolvedValue(sessions), revokeSession: vi.fn().mockResolvedValue(null),
    revokeOtherSessions: vi.fn().mockResolvedValue(null), ...overrides };
}

describe('F01.1 US5: cliente HTTP del perfil', () => {
  it('usa CSRF en cada mutación, rutas propias y nunca envía un identificador de usuario', async () => {
    const fetcher = vi.fn().mockImplementation(async url => url === '/api/v1/auth/csrf' ? response(200, { csrfToken: 't' }) : response(204));
    const client = createProfileClient(fetcher);
    await client.update({ theme: 'OSCURO' });
    await client.changePassword({ currentPassword: 'a', newPassword: 'b' });
    await client.changeEmail({ newEmail: 'x@example.test', currentPassword: 'a' });
    await client.revokeSession('s 2');
    await client.revokeOtherSessions();
    await client.verifyEmail('CODIGO');
    const calls = fetcher.mock.calls.filter(call => call[0] !== '/api/v1/auth/csrf')
      .map(call => [call[0], call[1].method, call[1].body, call[1].headers['X-CSRF-Token']]);
    expect(calls).toEqual([
      ['/api/v1/me/profile', 'PATCH', '{"theme":"OSCURO"}', 't'], ['/api/v1/me/password', 'POST', '{"currentPassword":"a","newPassword":"b"}', 't'],
      ['/api/v1/me/email/change', 'POST', '{"newEmail":"x@example.test","currentPassword":"a"}', 't'],
      ['/api/v1/me/sessions/s%202', 'DELETE', undefined, 't'], ['/api/v1/me/sessions/revoke-others', 'POST', undefined, 't'],
      ['/api/v1/auth/email/verify', 'POST', '{"token":"CODIGO"}', 't']]);
    expect(JSON.stringify(calls)).not.toMatch(/userId|role|membership/i);
  });
});

describe('F01.1 US5: pantalla «Mi perfil»', () => {
  it('Spec 037: menú de cuenta, sin selector de tema; «Guardar datos» envía solo datos propios y nunca el tema', async () => {
    const api = makeApi();
    render(<Profile api={api} />);
    expect((await screen.findByLabelText('Nombre')).value).toBe('Ana');
    expect(screen.getByRole('navigation', { name: 'Secciones de Mi perfil' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Datos personales' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Sesiones/ }).textContent).toContain('2');
    expect(screen.getByRole('link', { name: 'Mis reservas' }).getAttribute('href')).toBe('/reservations');
    expect(screen.queryByRole('button', { name: 'Mis invitaciones' })).toBeNull();
    expect(screen.queryByLabelText('Tema')).toBeNull();
    expect(document.body.textContent).not.toMatch(/rol|permiso|membres/i);
    fireEvent.change(screen.getByLabelText('Teléfono (opcional)'), { target: { value: '+51 999 111 222' } });
    fireEvent.submit(screen.getByText('Guardar datos').closest('form'));
    await screen.findByText(/Tu teléfono se actualizó\./);
    expect(api.update).toHaveBeenCalledWith({ displayName: 'Ana', phone: '+51 999 111 222' });
  });

  it('F01.3: sin avatar en ninguna parte de la pantalla ni de lo que se envía', async () => {
    const api = makeApi({ get: vi.fn().mockResolvedValue({ ...base, avatarPreset: 7 }) }); // aunque un servidor viejo lo mandara
    render(<Profile api={api} />);
    await screen.findByLabelText('Nombre');
    expect(screen.queryByLabelText(/avatar/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/avatar/i);
    fireEvent.submit(screen.getByText('Guardar datos').closest('form'));
    await screen.findByText(/Tus datos personales están al día\./);
    expect(JSON.stringify(api.update.mock.calls)).not.toMatch(/avatar/i);
  });

  it('F08.2: los avisos se guardan en su tarjeta, con la casilla dentro de su etiqueta y sin enviar el tema', async () => {
    const api = makeApi();
    render(<Profile api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Avisos' }));
    const box = screen.getByLabelText('Avisos de reservas');
    expect(box.closest('label').className).toContain('check-row');
    expect(box.closest('label').firstElementChild).toBe(box);
    fireEvent.click(box);
    fireEvent.submit(screen.getByText('Guardar avisos').closest('form'));
    await screen.findByText(/Desactivaste los avisos de reservas\./);
    expect(api.update).toHaveBeenCalledWith({ notifyReservations: false, notifySecurity: true });
  });

  it('F082-FR-024: con el tema en OSCURO, guardar el nombre deja el tema en OSCURO', async () => {
    window.localStorage.setItem('ff-theme', 'OSCURO');
    document.documentElement.setAttribute('data-theme', 'dark');
    const stored = { ...base, theme: 'OSCURO' };
    const api = makeApi({ get: vi.fn().mockResolvedValue(stored), update: vi.fn().mockImplementation(async patch => ({ ...stored, ...patch })) });
    render(<Profile api={api} />);
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Ana María' } });
    fireEvent.submit(screen.getByText('Guardar datos').closest('form'));
    await screen.findByText(/Tu nombre se actualizó\./);
    const patch = api.update.mock.calls[0][0];
    expect(patch).not.toHaveProperty('theme');
    expect(patch.displayName).toBe('Ana María');
    expect(await api.update.mock.results[0].value).toMatchObject({ theme: 'OSCURO', displayName: 'Ana María' });
    expect(window.localStorage.getItem('ff-theme')).toBe('OSCURO');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    window.localStorage.clear(); document.documentElement.removeAttribute('data-theme');
  });

  it('un correo sin verificar ofrece pedir el código y verificarlo', async () => {
    const api = makeApi({ get: vi.fn().mockResolvedValueOnce(base).mockResolvedValue({ ...base, emailVerified: true }) });
    render(<Profile api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Seguridad' }));
    fireEvent.click(screen.getByText('Enviar código de verificación'));
    await screen.findByText('Te enviamos un código de verificación.');
    fireEvent.change(screen.getByLabelText('Código recibido'), { target: { value: ' ABC123 ' } });
    fireEvent.submit(screen.getByText('Verificar').closest('form'));
    await waitFor(() => expect(api.verifyEmail).toHaveBeenCalledWith('ABC123'));
    await screen.findByText(/— verificado$/);
  });

  it('el cambio de correo no confirma si existe otra cuenta y limpia los campos sensibles', async () => {
    const api = makeApi();
    render(<Profile api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Seguridad' }));
    fireEvent.change(screen.getByLabelText('Correo nuevo'), { target: { value: ' nuevo@example.test ' } });
    fireEvent.change(screen.getByLabelText('Tu contraseña actual'), { target: { value: 'clave-actual-123' } });
    fireEvent.submit(screen.getByText('Pedir cambio de correo').closest('form'));
    await screen.findByText(/Si el correo está disponible/);
    expect(api.changeEmail).toHaveBeenCalledWith({ newEmail: 'nuevo@example.test', currentPassword: 'clave-actual-123' });
    expect(screen.getByLabelText('Tu contraseña actual').value).toBe('');
  });

  it('valida la clave nueva antes de llamar, distingue clave actual incorrecta y no deja claves en pantalla', async () => {
    const api = makeApi({ changePassword: vi.fn().mockRejectedValueOnce(Object.assign(new Error('x'), { status: 401 })).mockResolvedValue(null) });
    render(<Profile api={api} />);
    const fill = (current, next, repeat) => {
      fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: current } });
      fireEvent.change(screen.getByLabelText(/Contraseña nueva/), { target: { value: next } });
      fireEvent.change(screen.getByLabelText('Repite la contraseña nueva'), { target: { value: repeat } });
      fireEvent.submit(screen.getByText('Cambiar contraseña', { selector: 'button' }).closest('form'));
    };
    fireEvent.click(await screen.findByRole('button', { name: 'Seguridad' }));
    fill('actual-123456', 'corta', 'corta');
    expect(screen.getByRole('alert').textContent).toContain('al menos 12');
    fill('actual-123456', 'clave-nueva-123456', 'otra-clave-nueva-1');
    expect(screen.getByRole('alert').textContent).toContain('no coinciden');
    expect(api.changePassword).not.toHaveBeenCalled();
    fill('actual-123456', 'clave-nueva-123456', 'clave-nueva-123456');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('La contraseña actual no es correcta.'));
    fill('actual-123456', 'clave-nueva-123456', 'clave-nueva-123456');
    await screen.findByText(/Tu contraseña se cambió y se cerraron las demás sesiones\./);
    expect(document.body.textContent).not.toContain('clave-nueva-123456');
  });

  it('lista las sesiones propias y permite cerrar una o las demás, sin botón para la actual', async () => {
    const api = makeApi({ listSessions: vi.fn().mockResolvedValueOnce(sessions).mockResolvedValue([sessions[0]]) });
    render(<Profile api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: /Sesiones/ }));
    const items = within(screen.getByRole('table').querySelector('tbody')).getAllByRole('row');
    expect(items).toHaveLength(2);
    expect(within(items[0]).queryByText('Cerrar')).toBeNull();
    fireEvent.click(within(items[1]).getByRole('button', { name: 'Cerrar' }));
    expect(api.revokeSession).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, cerrar' }));
    await waitFor(() => expect(api.revokeSession).toHaveBeenCalledWith('s2'));
    await waitFor(() => expect(screen.queryByText('Cerrar las demás sesiones')).toBeNull());
  });

  it('si no carga muestra un mensaje genérico', async () => {
    render(<Profile api={makeApi({ get: vi.fn().mockRejectedValue(new Error('500')) })} />);
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar tu perfil.');
  });

  it('usa el correo cuando falta el nombre, conserva el campo vacío y muestra solo datos de cuenta disponibles', async () => {
    const api = makeApi({ get: vi.fn().mockResolvedValue({ ...base, displayName: '' }) });
    render(<Profile api={api} mfaRequirement="ACTIVE" memberships={[{ roleCode: 'DUENO' }]} />);
    expect((await screen.findByLabelText('Nombre')).value).toBe('');
    expect(screen.getByRole('heading', { name: 'ana@example.test' })).toBeTruthy();
    expect(screen.getByText('Segundo factor').parentElement.textContent).toContain('Activado');
    expect(screen.getByText('Último acceso').parentElement.textContent).toContain('2026');
    expect(screen.queryByText('Cuenta creada')).toBeNull();
    expect(screen.getByRole('link', { name: 'Panel de farmacia' })).toBeTruthy();
  });

  it('muestra invitaciones y Administración solo con los datos permitidos', async () => {
    const pending = [{ id: 'invite-1', pharmacyName: 'Farmacia Alfa', expiresAt: '2026-12-31T00:00:00.000Z' }];
    const invitationApi = { listMine: vi.fn(), accept: vi.fn(), decline: vi.fn() };
    render(<Profile api={makeApi()} memberships={[]} adminHref="/admin/farmacias/estado"
      invitations={pending} invitationApi={invitationApi} onInvitationsChange={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Mis invitaciones/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Administración' }).getAttribute('href')).toBe('/admin/farmacias/estado');
    expect(screen.queryByRole('link', { name: 'Panel de farmacia' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Mis invitaciones/ }));
    expect(await screen.findByText('Farmacia Alfa')).toBeTruthy();
    expect(invitationApi.listMine).not.toHaveBeenCalled();
  });

  it('al responder la última invitación se queda en la sección, muestra el resultado y la entrada se va al salir', async () => {
    const pending = [{ id: 'invite-1', pharmacyName: 'Farmacia Alfa', expiresAt: '2026-12-31T00:00:00.000Z' }];
    const invitationApi = { listMine: vi.fn().mockResolvedValue([]), accept: vi.fn().mockResolvedValue(null), decline: vi.fn() };
    function Host() {
      const [invitations, setInvitations] = React.useState(pending);
      return <Profile api={api} memberships={[]} invitations={invitations}
        invitationApi={invitationApi} onInvitationsChange={setInvitations} />;
    }
    const api = makeApi();
    render(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: /Mis invitaciones/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    expect(await screen.findByText('Ya formas parte de la farmacia.')).toBeTruthy();
    expect(document.getElementById('profile-invitations').hidden).toBe(false);
    expect(screen.getByText('No tienes invitaciones pendientes.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mis invitaciones/ }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: /Datos personales/ }));
    expect(screen.queryByRole('button', { name: /Mis invitaciones/ })).toBeNull();
  });
});
