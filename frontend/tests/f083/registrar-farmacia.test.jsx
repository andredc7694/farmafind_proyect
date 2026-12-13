// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HUAMANGA_DISTRICTS } from '../../src/search/search-places.js';
import {
  AYACUCHO_PROVINCES, HUAMANGA_DISTRICT_NAMES, PERU_DEPARTMENTS, normalizeAddressForForm,
} from '../../src/pharmacies/peru-address-options.js';

const application = vi.hoisted(() => ({
  own: vi.fn(async () => []), one: vi.fn(), create: vi.fn(async () => ({})), edit: vi.fn(async () => ({})),
  submit: vi.fn(async () => ({})), cancel: vi.fn(async () => ({})),
}));
const session = vi.hoisted(() => vi.fn(async () => ({ email: 'cliente@example.invalid' })));
vi.mock('../../src/pharmacies/application-client.js', () => ({ createPharmacyApplicationClient: () => application }));
vi.mock('../../src/identity/session-client.js', () => ({
  createSessionClient: () => ({ session }),
}));
import { PharmacyApplication } from '../../src/pharmacies/PharmacyApplication.jsx';

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('F08.3 · T011 Listas de ubicación del Perú (sin duplicar distritos)', () => {
  it('tiene 25 departamentos (24 + Callao), 11 provincias de Ayacucho y los 16 distritos de Huamanga desde F03.1', () => {
    expect(PERU_DEPARTMENTS).toHaveLength(25);
    expect(PERU_DEPARTMENTS).toContain('Callao');
    expect(PERU_DEPARTMENTS).toContain('Ayacucho');
    expect(AYACUCHO_PROVINCES).toHaveLength(11);
    expect(HUAMANGA_DISTRICT_NAMES).toHaveLength(16);
    expect(HUAMANGA_DISTRICT_NAMES).toEqual(HUAMANGA_DISTRICTS.map(d => d.name));
    // Todos los valores cumplen el límite del servidor (1..100 caracteres)
    for (const item of [...PERU_DEPARTMENTS, ...AYACUCHO_PROVINCES, ...HUAMANGA_DISTRICT_NAMES]) {
      expect(item.trim().length).toBeGreaterThanOrEqual(1);
      expect(item.trim().length).toBeLessThanOrEqual(100);
    }
    const source = readFileSync(path.resolve(process.cwd(), 'frontend/src/pharmacies/peru-address-options.js'), 'utf8');
    expect(source).toContain("from '../search/search-places.js'");
    expect(source).not.toContain('Carmen Alto');
  });
});

describe('F08.3 · H4 Registrar mi farmacia', () => {
  it('sin sesión presenta beneficios, pasos y los datos del formulario, con ambos accesos a Mi cuenta', async () => {
    session.mockResolvedValueOnce(null);
    render(<PharmacyApplication />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Acerca tu farmacia a más personas' })).toBeTruthy();
    for (const name of ['Crear cuenta y registrar', 'Ya tengo cuenta']) {
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe('/identity?return=%2Ffarmacias%2Fsolicitar');
    }
    expect(screen.getByRole('heading', { name: 'Cómo funciona' })).toBeTruthy();
    expect(screen.getByText('Nombre de la persona responsable')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/S\/|\bplan\b|gratis|horas|días|correo cuando/i);
    expect(screen.queryByLabelText('Nombre comercial')).toBeNull();
  });
  it('Volver cierra Cancelar solicitud sin llamar a cancelar', async () => {
    application.own.mockResolvedValue([{ id: 's1', estado: 'BORRADOR', version: 1, nombreComercial: 'Botica Huamanga' }]);
    render(<PharmacyApplication />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('dialog').textContent).toContain('Esta acción no se puede deshacer');
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(application.cancel).not.toHaveBeenCalled();
  });
  it('usa listas dependientes para Ayacucho / Huamanga y texto libre en otros departamentos', async () => {
    application.own.mockResolvedValue([]);
    render(<PharmacyApplication />);
    const dep = await screen.findByLabelText('Departamento');
    expect(dep.tagName).toBe('SELECT');
    expect(screen.getByLabelText('Provincia').tagName).toBe('INPUT');
    expect(screen.getByLabelText('Distrito').tagName).toBe('INPUT');

    fireEvent.change(dep, { target: { value: 'Ayacucho' } });
    expect(screen.getByLabelText('Provincia').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Distrito').tagName).toBe('INPUT');

    fireEvent.change(screen.getByLabelText('Provincia'), { target: { value: 'Huamanga' } });
    expect(screen.getByLabelText('Distrito').tagName).toBe('SELECT');

    fireEvent.change(screen.getByLabelText('Distrito'), { target: { value: 'Jesús Nazareno' } });
    fireEvent.change(screen.getByLabelText('Nombre comercial'), { target: { value: 'Botica Huamanga' } });
    fireEvent.change(screen.getByLabelText('Contacto'), { target: { value: '999000111' } });
    fireEvent.change(screen.getByLabelText('Dirección'), { target: { value: 'Av. Los Incas 719' } });
    fireEvent.change(screen.getByLabelText('Representante'), { target: { value: 'Ana TEST' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Guardar borrador' }).closest('form'));

    await waitFor(() => expect(application.create).toHaveBeenCalledWith({
      nombreComercial: 'Botica Huamanga', contacto: '999000111', direccion: 'Av. Los Incas 719',
      departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Jesús Nazareno', representante: 'Ana TEST',
    }));

    // Cambiar de Ayacucho a Lima limpia provincia/distrito que venían de la lista
    fireEvent.change(dep, { target: { value: 'Ayacucho' } });
    fireEvent.change(screen.getByLabelText('Provincia'), { target: { value: 'Huamanga' } });
    fireEvent.change(screen.getByLabelText('Distrito'), { target: { value: 'Carmen Alto' } });
    fireEvent.change(dep, { target: { value: 'Lima' } });
    expect(screen.getByLabelText('Provincia').tagName).toBe('INPUT');
    expect(screen.getByLabelText('Provincia').value).toBe('');
    expect(screen.getByLabelText('Distrito').value).toBe('');
  });

  it('D-05 A: abre solicitudes con valores en mayúsculas sin tildes o fuera de lista sin perder datos', async () => {
    expect(normalizeAddressForForm({ departamento: 'AYACUCHO', provincia: 'HUAMANGA', distrito: 'JESUS NAZARENO' }))
      .toEqual({ departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Jesús Nazareno' });
    expect(normalizeAddressForForm({ departamento: 'Región Antigua', provincia: 'Zona X', distrito: 'Anexo Y' }))
      .toEqual({ departamento: 'Región Antigua', provincia: 'Zona X', distrito: 'Anexo Y' });

    const outOfList = {
      id: 'id-1', estado: 'BORRADOR', version: 1, nombreComercial: 'Botica Antigua', contacto: '999',
      direccion: 'Jr. 1', departamento: 'Región Antigua', provincia: 'Zona X', distrito: 'Anexo Y', representante: 'Rep',
    };
    application.own.mockResolvedValue([outOfList]);
    application.one.mockResolvedValue(outOfList);
    render(<PharmacyApplication />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    await waitFor(() => expect(screen.getByLabelText('Departamento').value).toBe('Región Antigua'));
    expect(screen.getByLabelText('Provincia').value).toBe('Zona X');
    expect(screen.getByLabelText('Distrito').value).toBe('Anexo Y');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(application.edit).toHaveBeenCalledWith('id-1', 1, expect.objectContaining({
      departamento: 'Región Antigua', provincia: 'Zona X', distrito: 'Anexo Y',
    })));
  });

  it('explica cada estado de «Mis solicitudes» en lenguaje sencillo', async () => {
    application.own.mockResolvedValue([
      { id: '1', estado: 'BORRADOR', version: 1, nombreComercial: 'F1' },
      { id: '2', estado: 'OBSERVADA', version: 2, nombreComercial: 'F2' },
      { id: '3', estado: 'APROBADA', version: 3, nombreComercial: 'F3' },
    ]);
    render(<PharmacyApplication />);
    expect(await screen.findByText(/Aún no se envió/)).toBeTruthy();
    expect(screen.getByText(/te pidió corregir algo/)).toBeTruthy();
    expect(screen.getByText(/ya está activa en FarmaFind/)).toBeTruthy();
  });
});
