// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import jsQR from 'jsqr';
import { MfaEnroll, formatSecretGroups } from '../../src/identity/MfaEnroll.jsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function rasterizeQrSvg(svgElement, scale = 4) {
  const [minX, minY, widthUnits, heightUnits] = svgElement.getAttribute('viewBox').split(/\s+/).map(Number);
  const width = widthUnits * scale;
  const height = heightUnits * scale;
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(255); // fondo blanco
  const path = svgElement.querySelector('path')?.getAttribute('d') ?? '';
  for (const match of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const col = Number(match[1]) - minX;
    const row = Number(match[2]) - minY;
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const px = ((row * scale + dy) * width + (col * scale + dx)) * 4;
        rgba[px] = 0; rgba[px + 1] = 0; rgba[px + 2] = 0; rgba[px + 3] = 255;
      }
    }
  }
  return { rgba, width, height };
}

describe('MFA QR generado con qrcode y decodificado con jsQR', () => {
  it('el SVG renderizado se decodifica exactamente a la URI otpauth:// esperada y muestra clave agrupada + Copiar', async () => {
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const otpauthUri = `otpauth://totp/FarmaFind:f025-reviewer-d0570879cf41%40example.invalid?secret=${secret}&issuer=FarmaFind&digits=6&period=30`;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const api = { enrollMfa: vi.fn().mockResolvedValue({ secret, otpauthUri }), activateMfa: vi.fn() };
    render(<MfaEnroll mode="enroll" autoStart api={api} />);

    const svg = await screen.findByRole('img', { name: 'Código QR para verificación en dos pasos' });
    const { rgba, width, height } = rasterizeQrSvg(svg);
    const decoded = jsQR(rgba, width, height);
    expect(decoded).not.toBeNull();
    expect(decoded.data).toBe(otpauthUri);

    expect(screen.getByText(/Si no puedes escanear, ingrésala a mano en tu app/)).toBeTruthy();
    expect(screen.getByLabelText('Clave del segundo factor').textContent).toBe(formatSecretGroups(secret));
    expect(formatSecretGroups(secret)).toBe('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');

    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(secret));
    expect(await screen.findByRole('button', { name: 'Copiada' })).toBeTruthy();
  });
});
