// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LocationAdmin } from '../../src/geolocation/LocationAdmin.jsx';

afterEach(cleanup);

describe('geolocalización administrativa en F08', () => {
  it('no ofrece acciones administrativas sin farmacia activa y capacidad explícita', () => {
    const { rerender } = render(<LocationAdmin pharmacyId="alfa" delegationCodes={[]} />);
    expect(screen.queryByRole('button', { name: 'Enviar propuesta' })).toBeNull();
    rerender(<LocationAdmin pharmacyId="alfa" delegationCodes={['GEO_LOCATION_PROPOSE']} />);
    expect(screen.getByRole('button', { name: 'Proponer cambio' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Registrar revisión' })).toBeNull();
    rerender(<LocationAdmin pharmacyId={null} delegationCodes={['GEO_LOCATION_REVIEW']} />);
    expect(screen.queryByRole('button', { name: 'Registrar revisión' })).toBeNull();
  });

  it('anuncia denegación del backend sin presentar la operación como completada', async () => {
    const client = { propose: vi.fn().mockRejectedValue(new Error('No tienes permiso para esta operación')) };
    render(<LocationAdmin pharmacyId="alfa" delegationCodes={['GEO_LOCATION_PROPOSE']} client={client} />);
    expect(screen.queryByText(/únicamente en el entorno TEST\/DEMO/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Proponer cambio' }));
    for (const [name, value] of Object.entries({
      'Dirección pública': 'Calle ficticia', 'Ciudad o distrito': 'Lima',
    })) fireEvent.change(screen.getByLabelText(name), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(screen.getByText('Ingresar coordenadas'));
    fireEvent.change(screen.getByLabelText('Latitud'), { target: { value: '-12' } });
    fireEvent.change(screen.getByLabelText('Longitud'), { target: { value: '-77' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.change(screen.getByLabelText('Referencia para encontrar la farmacia (opcional)'), { target: { value: 'REF-TEST' } });
    fireEvent.click(screen.getByLabelText(/Confirmo que la dirección pública y el punto/));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y enviar' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'No tienes permiso para esta operación');
    expect(screen.queryByText(/Propuesta registrada/)).toBeNull();
    expect(client.propose).toHaveBeenCalledOnce();
  });
});
