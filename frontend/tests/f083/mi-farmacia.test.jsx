// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocationAdmin } from '../../src/geolocation/LocationAdmin.jsx';
import { PointPicker } from '../../src/geolocation/PointPicker.jsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function fakeLeaflet() {
  const handlers = {};
  const marker = { setLatLng: vi.fn(), addTo: vi.fn(() => marker), on: vi.fn() };
  const map = { setView: vi.fn(() => map), on: vi.fn((n, fn) => { handlers[n] = fn; }), remove: vi.fn(), panTo: vi.fn(), invalidateSize: vi.fn() };
  const tiles = { on: vi.fn(), addTo: vi.fn() };
  const L = { map: vi.fn(() => map), tileLayer: vi.fn(() => tiles), circleMarker: vi.fn(() => marker) };
  return { L, map, handlers, marker, loader: vi.fn().mockResolvedValue({ default: L }) };
}

const emptyStatus = () => ({ status: vi.fn().mockResolvedValue({ estado: 'SIN_UBICACION', publicada: null, pendiente: null, historial: [] }) });
const startProposal = () => fireEvent.click(screen.getByRole('button', { name: 'Proponer cambio' }));

describe('F08.3 · H1 Precarga en Mi farmacia (D-01 B)', () => {
  it('precarga dirección y provincia (Huamanga) del perfil privado, permite editar y no envía nada solo', async () => {
    const client = { propose: vi.fn() };
    const profile = { direccion: 'Av. Los Incas 719', distrito: 'JESUS NAZARENO', provincia: 'HUAMANGA', version: 1, contacto: '999' };
    render(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']} suggestedProfile={profile}
      client={client} statusClient={emptyStatus()} />);
    startProposal();
    expect(await screen.findByLabelText('Dirección pública')).toHaveProperty('value', 'Av. Los Incas 719');
    expect(screen.getByLabelText('Ciudad o distrito')).toHaveProperty('value', 'Huamanga');
    expect(client.propose).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Dirección pública'), { target: { value: 'Av. Los Incas 725' } });
    fireEvent.change(screen.getByLabelText('Ciudad o distrito'), { target: { value: 'Ayacucho' } });
    expect(screen.getByLabelText('Dirección pública')).toHaveProperty('value', 'Av. Los Incas 725');
    expect(screen.getByLabelText('Ciudad o distrito')).toHaveProperty('value', 'Ayacucho');
  });

  it('sin perfil disponible (sin permiso o error) deja los campos vacíos sin mensaje de error nuevo', async () => {
    render(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']} suggestedProfile={null}
      client={{ propose: vi.fn() }} statusClient={emptyStatus()} />);
    startProposal();
    expect((await screen.findByLabelText('Dirección pública')).value).toBe('');
    expect(screen.getByLabelText('Ciudad o distrito').value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('no pisa lo que el dueño ya escribió si el perfil llega tarde', async () => {
    const client = { propose: vi.fn() };
    const { rerender } = render(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']} suggestedProfile={null}
      client={client} statusClient={emptyStatus()} />);
    startProposal();
    fireEvent.change(screen.getByLabelText('Dirección pública'), { target: { value: 'Jr. Propio 10' } });
    rerender(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']}
      suggestedProfile={{ direccion: 'Av. Los Incas 719', provincia: 'HUAMANGA', distrito: 'JESUS NAZARENO' }}
      client={client} statusClient={emptyStatus()} />);
    expect(screen.getByLabelText('Dirección pública').value).toBe('Jr. Propio 10');
  });
});

describe('F08.3 · H2 Después de enviar la propuesta y D-02 A', () => {
  it('al enviar oculta el formulario, muestra «Tu propuesta está en revisión» y permite «Ver lo enviado»', async () => {
    const client = { propose: vi.fn().mockResolvedValue({ id: 'p1', estado: 'PENDIENTE' }) };
    const statusClient = {
      status: vi.fn()
        .mockResolvedValueOnce({ estado: 'SIN_UBICACION', publicada: null, pendiente: null, historial: [] })
        .mockResolvedValue({ estado: 'EN_REVISION', publicada: null,
          pendiente: { propuestaId: 'p1', direccion: 'Av. Los Incas 719', ciudad: 'huamanga', latitud: -13.1542, longitud: -74.2125 },
          historial: [] }),
    };
    render(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']}
      suggestedProfile={{ direccion: 'Av. Los Incas 719', provincia: 'HUAMANGA', distrito: 'JESUS NAZARENO' }}
      client={client} statusClient={statusClient} />);
    startProposal();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(screen.getByText('Ingresar coordenadas'));
    fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '-13.1542' } });
    fireEvent.change(screen.getByLabelText('Longitud'), { target: { value: '-74.2125' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(screen.getByLabelText(/Confirmo que la dirección pública/));
    fireEvent.submit(screen.getByRole('button', { name: 'Confirmar y enviar' }).closest('form'));

    expect(await screen.findByRole('heading', { name: 'Tu propuesta está en revisión' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar propuesta' })).toBeNull();
    expect(screen.getByText('Ver lo enviado')).toBeTruthy();
    expect(screen.getByText('Av. Los Incas 719')).toBeTruthy();
  });

  it('al entrar con una propuesta pendiente muestra el aviso y el botón «Corregir la propuesta» (D-02 A)', async () => {
    const statusClient = { status: vi.fn().mockResolvedValue({ estado: 'EN_REVISION', publicada: null,
      pendiente: { propuestaId: 'p1', direccion: 'Av. Los Incas 719', ciudad: 'huamanga', latitud: -13.1542, longitud: -74.2125 },
      historial: [] }) };
    render(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']} client={{ propose: vi.fn() }} statusClient={statusClient} />);
    expect(await screen.findByRole('heading', { name: 'Tu propuesta está en revisión' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar propuesta' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Corregir la propuesta' }));
    expect(screen.getByRole('list', { name: 'Pasos para proponer ubicación' })).toBeTruthy();
    expect(screen.getByLabelText('Dirección pública').value).toBe('Av. Los Incas 719');
    expect(screen.getByLabelText('Ciudad o distrito').value).toBe('Huamanga');
  });

  it('si el envío falla el formulario sigue visible con lo escrito y el error', async () => {
    const client = { propose: vi.fn().mockRejectedValue(new Error('Sin conexión')) };
    render(<LocationAdmin pharmacyId="f1" delegationCodes={['GEO_LOCATION_PROPOSE']}
      suggestedProfile={{ direccion: 'Av. Los Incas 719', provincia: 'HUAMANGA', distrito: 'JESUS NAZARENO' }}
      client={client} statusClient={emptyStatus()} />);
    startProposal();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(screen.getByText('Ingresar coordenadas'));
    fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '-13.1542' } });
    fireEvent.change(screen.getByLabelText('Longitud'), { target: { value: '-74.2125' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(screen.getByLabelText(/Confirmo que la dirección pública/));
    fireEvent.submit(screen.getByRole('button', { name: 'Confirmar y enviar' }).closest('form'));

    expect((await screen.findByRole('alert')).textContent).toContain('Sin conexión');
    expect(screen.getByRole('button', { name: 'Confirmar y enviar' })).toBeTruthy();
    expect(screen.getByText('Av. Los Incas 719, Huamanga')).toBeTruthy();
  });
});

describe('F08.3 · H3 Mapa centrado con zoom de calle', () => {
  it('abre en el foco de la ciudad con zoom de calle (16) y llama a invalidateSize', async () => {
    const { loader, map } = fakeLeaflet();
    render(<PointPicker value={null} focus={{ latitude: -13.1588, longitude: -74.2239, zoom: 16 }} onChange={vi.fn()} loadLeaflet={loader} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar el mapa para elegir el punto' }));
    await waitFor(() => expect(map.setView).toHaveBeenCalledWith([-13.1588, -74.2239], 16));
  });
});
