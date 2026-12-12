// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const profileApi = vi.hoisted(() => ({ profile: vi.fn() }));
vi.mock('../../src/pharmacies/application-client.js', () => ({ createPharmacyApplicationClient: () => profileApi }));
import { PrivatePharmacyProfile } from '../../src/pharmacies/PrivatePharmacyProfile.jsx';

afterEach(() => { cleanup(); profileApi.profile.mockReset(); });

describe('Fase 4b: estado amigable de error del perfil privado', () => {
  it('oculta el perfil cuando el endpoint no está disponible (404)', async () => {
    profileApi.profile.mockRejectedValueOnce(Object.assign(new Error('No disponible'), { status: 404 }));
    const { container } = render(<PrivatePharmacyProfile pharmacyId="f1" capabilities={['pharmacy.profile.read']} />);
    await vi.waitFor(() => expect(profileApi.profile).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(container.querySelector('section')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });

  it('muestra Reintentar solo ante un error del servidor (5xx)', async () => {
    profileApi.profile.mockRejectedValueOnce(Object.assign(new Error('Fallo interno'), { status: 503 }));
    render(<PrivatePharmacyProfile pharmacyId="f1" capabilities={['pharmacy.profile.read']} />);
    expect(await screen.findByText('No pudimos cargar los datos de tu farmacia.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    expect(screen.queryByText(/Fallo interno|503/)).toBeNull();
  });

  it('muestra el formulario del perfil cuando la respuesta es 200', async () => {
    profileApi.profile.mockResolvedValueOnce({ farmaciaId: 'f1', contacto: '999 111 222', direccion: 'Jr. Test 10',
      departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Ayacucho', version: 1 });
    render(<PrivatePharmacyProfile pharmacyId="f1" capabilities={['pharmacy.profile.read', 'pharmacy.profile.write']} />);
    expect(await screen.findByLabelText('Contacto operativo')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('oculta los detalles técnicos y permite reintentar con el mismo acceso', async () => {
    profileApi.profile.mockRejectedValueOnce(new Error('No visible')).mockResolvedValueOnce({
      farmaciaId: 'f1', contacto: '999 111 222', direccion: 'Jr. Test 10', departamento: 'Ayacucho',
      provincia: 'Huamanga', distrito: 'Ayacucho', version: 1,
    });
    render(<PrivatePharmacyProfile pharmacyId="f1" capabilities={['pharmacy.profile.read']} />);
    expect(await screen.findByText('No pudimos cargar los datos de tu farmacia.')).toBeTruthy();
    expect(screen.getByText('Revisa tu conexión e inténtalo de nuevo')).toBeTruthy();
    expect(screen.queryByText(/No se pudo consultar el perfil autorizado|No visible/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Dirección: Jr. Test 10, Ayacucho, Huamanga.')).toBeTruthy();
    expect(profileApi.profile).toHaveBeenCalledTimes(2);
  });
});
