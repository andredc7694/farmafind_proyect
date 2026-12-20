// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const api = vi.hoisted(() => ({ session: vi.fn(), login: vi.fn() }));
vi.mock('../../src/identity/session-client.js', async original => {
  const real = await original();
  return { ...real, createSessionClient: fetchImpl => (fetchImpl ? real.createSessionClient(fetchImpl) : api) };
});

import { IdentityApp } from '../../src/identity/IdentityApp.jsx';
import { Profile } from '../../src/identity/Profile.jsx';
import { createSessionClient } from '../../src/identity/session-client.js';
import { ChatBubble } from '../../src/assistant/ChatBubble.jsx';
import { HISTORY_KEY } from '../../src/assistant/chat-history.js';
import { CompareDialog } from '../../src/search/Comparison.jsx';
import { reservationHref } from '../../src/search/OfferCard.jsx';

afterEach(() => { cleanup(); window.sessionStorage.clear(); window.localStorage.clear(); });

describe('cambio de correo: código de verificación', () => {
  const own = { email: 'actual@ficticio.test', emailVerified: true, displayName: 'Persona', phone: null,
    notifyReservations: true, notifySecurity: true };
  const client = () => ({ get: vi.fn().mockResolvedValue(own), listSessions: vi.fn().mockResolvedValue([]),
    changeEmail: vi.fn().mockResolvedValue(null), verifyEmail: vi.fn().mockResolvedValue(null) });

  async function request(profileApi) {
    render(<Profile api={profileApi} />);
    fireEvent.change(await screen.findByLabelText('Correo nuevo'), { target: { value: 'nuevo@ficticio.test' } });
    fireEvent.change(screen.getByLabelText('Tu contraseña actual'), { target: { value: 'clave-de-prueba-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir cambio de correo', hidden: true }));
    return screen.findByLabelText('Código de verificación');
  }

  it('aparece con el correo actual ya verificado y confirma el cambio', async () => {
    const profileApi = client();
    const field = await request(profileApi);
    expect(screen.getByText('nuevo@ficticio.test')).toBeTruthy();
    profileApi.get.mockResolvedValue({ ...own, email: 'nuevo@ficticio.test' });
    fireEvent.change(field, { target: { value: ' codigo-ficticio ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar', hidden: true }));
    expect(await screen.findByText('Tu correo cambió y quedó verificado.')).toBeTruthy();
    expect(profileApi.verifyEmail).toHaveBeenCalledWith('codigo-ficticio');
    expect(screen.queryByLabelText('Código de verificación')).toBeNull();
  });

  it('explica un código incorrecto o vencido y conserva la casilla', async () => {
    const profileApi = client();
    profileApi.verifyEmail.mockRejectedValue(Object.assign(new Error('x'), { status: 400 }));
    fireEvent.change(await request(profileApi), { target: { value: 'malo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar', hidden: true }));
    expect(await screen.findByText(/El código no es correcto o ya venció/)).toBeTruthy();
    expect(screen.getByLabelText('Código de verificación')).toBeTruthy();
  });

  it('«Reenviar código» vuelve al formulario con el correo escrito y la contraseña vacía', async () => {
    const profileApi = client();
    await request(profileApi);
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar código', hidden: true }));
    expect(screen.getByLabelText('Correo nuevo').value).toBe('nuevo@ficticio.test');
    expect(screen.getByLabelText('Tu contraseña actual').value).toBe('');
    expect(profileApi.changeEmail).toHaveBeenCalledTimes(1);
  });
});

describe('reservar desde «Ver comparación»', () => {
  const offer = (n, price) => ({ farmacia: { id: 'f' + n, nombre: 'Farmacia ' + n },
    medicamento: { id: 'm' + n, nombreComercial: 'producto' + n, principioActivo: 'x', concentracion: '1 mg', presentacion: 'caja' },
    precioReferencialCentavos: price,
    opcionesVenta: [
      { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 10, precioCentavos: price },
      { nivel: 'UNIDAD', etiqueta: 'tableta', unidadesPorNivel: 1, precioCentavos: price / 5 },
    ] });

  it('cada fila reserva la forma elegida de su propio producto', () => {
    const items = [{ key: 'a', offer: offer(1, 100), level: 'ENVASE' }, { key: 'b', offer: offer(2, 300), level: 'UNIDAD' }];
    render(<CompareDialog items={items} onClose={() => {}} />);
    const rows = screen.getAllByRole('listitem', { hidden: true });
    const links = rows.map(row => within(row).getByRole('link', { hidden: true }));
    expect(links.map(link => link.textContent)).toEqual(['Reservar caja x10', 'Reservar tableta']);
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      reservationHref(items[0].offer, 'ENVASE'), reservationHref(items[1].offer, 'UNIDAD')]);
  });
});

describe('inicio de sesión sin vistas intermedias', () => {
  beforeEach(() => { api.session.mockReset(); api.login.mockReset(); });

  it('tras ingresar muestra solo la carga y va directo al destino', async () => {
    api.session.mockResolvedValueOnce(null).mockResolvedValue({ email: 'persona@example.invalid' });
    api.login.mockResolvedValue({});
    const onRedirect = vi.fn();
    render(<IdentityApp onRedirect={onRedirect} />);
    expect(screen.queryByRole('button', { name: 'Iniciar sesión' })).toBeNull();
    const submit = await screen.findByRole('button', { name: 'Iniciar sesión' });
    fireEvent.change(screen.getByLabelText('Usuario o correo electrónico'), { target: { value: 'persona@example.invalid' } });
    fireEvent.change(submit.closest('form').querySelector('input[type="password"]'), { target: { value: 'clave-ficticia-1' } });
    fireEvent.click(submit);
    await waitFor(() => expect(onRedirect).toHaveBeenCalledWith('/mi-perfil'));
    expect(screen.getByRole('status').textContent).toBe('Cargando tu cuenta…');
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('historial y ficha corta de FarmaIA', () => {
  const ficha = { respuesta: 'Paracetamol: Para qué se usa: dolor y fiebre.\nPrecauciones: revisa el envase.',
    fuentes: [{ tipo: 'FICHA', titulo: 'Paracetamol', referencia: 'ficha-1', revisadoPor: 'Q.F. Ficticio CQFP', revisadoEl: '2026-01-01' }] };
  const chat = () => ({ query: vi.fn().mockResolvedValue(ficha) });
  const ask = async () => {
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));
    fireEvent.change(screen.getByLabelText('Tu consulta'), { target: { value: 'para qué sirve paracetamol' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText('Ficha revisada');
  };

  it('resume la ficha, conserva la derivación y la abre completa', async () => {
    render(<ChatBubble client={chat()} path="/" />);
    await ask();
    expect(screen.queryByText(/revisa el envase/)).toBeNull();
    expect(screen.getByText(/Consulta al médico o químico farmacéutico/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ver ficha completa' }));
    expect(screen.getByText(/revisa el envase/)).toBeTruthy();
    expect(screen.getByText('Acude al médico')).toBeTruthy();
  });

  it('avisa que no se escriban datos personales', () => {
    render(<ChatBubble client={chat()} path="/" />);
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA/ }));
    expect(screen.getByText('No escribas datos personales como tu nombre, DNI o diagnósticos.')).toBeTruthy();
  });

  it('minimizar y recargar conservan la conversación solo en sessionStorage; «Cerrar» la borra', async () => {
    render(<ChatBubble client={chat()} path="/" />);
    await ask();
    fireEvent.click(screen.getByRole('button', { name: 'Minimizar el asistente' }));
    expect(window.sessionStorage.getItem(HISTORY_KEY)).toContain('paracetamol');
    expect(window.localStorage.length).toBe(0);
    cleanup();
    render(<ChatBubble client={chat()} path="/search" />);
    fireEvent.click(screen.getByRole('button', { name: /Preguntar a FarmaIA \(1\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar y borrar la conversación' }));
    expect(window.sessionStorage.getItem(HISTORY_KEY)).toBeNull();
  });

  it('cerrar sesión borra la conversación guardada y la visible', async () => {
    render(<ChatBubble client={chat()} path="/" />);
    await ask();
    const fetchImpl = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ csrfToken: 't' }) })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    await createSessionClient(fetchImpl).logout();
    await waitFor(() => expect(screen.queryByText('Ficha revisada')).toBeNull());
    expect(window.sessionStorage.getItem(HISTORY_KEY)).toBeNull();
  });

  it('sigue funcionando sin almacenamiento o con datos dañados', async () => {
    window.sessionStorage.setItem(HISTORY_KEY, '{roto');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    render(<ChatBubble client={chat()} path="/" />);
    await ask();
    spy.mockRestore();
  });
});
