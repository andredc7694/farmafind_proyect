// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AccessLayout } from '../../src/identity/AccessLayout.jsx';

afterEach(cleanup);

describe('Spec 037 · beneficios de la pantalla de acceso', () => {
  it('ofrece reservar y recoger, sin prometer correos de reservas', () => {
    render(<AccessLayout><p>formulario</p></AccessLayout>);
    expect(screen.getByText('Reserva y recoge en la farmacia')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/correo/i);
  });
});
