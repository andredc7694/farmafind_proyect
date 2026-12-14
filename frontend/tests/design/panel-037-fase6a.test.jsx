// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { PharmacyPanel } from '../../src/pharmacies/PharmacyPanel.jsx';
import { PharmacyReservations, formatRemaining } from '../../src/reservations/PharmacyReservations.jsx';
import { StaffAdmin } from '../../src/identity/StaffAdmin.jsx';
import { InventoryTable } from '../../src/inventory/InventoryTable.jsx';
import { reasonLabel, reasonText } from '../../src/inventory/Movements.jsx';

afterEach(cleanup);

const source = readFileSync(resolve(process.cwd(), 'frontend/src/design/screens.css'), 'utf8');
const panel = source.slice(source.indexOf('Spec 037 · Fase 6a (área Panel de farmacia)'));

describe('Spec 037 · Fase 6a: reglas de estilo del panel de farmacia', () => {
  it('los textos con estilo propio no heredan el degradado primario al pasar el cursor', () => {
    expect(panel).toContain('.pharmacy-panel .inv-product-link:hover:not(:disabled) { background: transparent;');
  });
  it('los interruptores de permisos conservan su forma y el selector de archivo no es gris nativo', () => {
    expect(panel).toContain(".staff-switch input[type='checkbox'] { width: 38px; height: 22px;");
    expect(panel).toContain("input[type='file']::file-selector-button");
  });
  it('el menú lateral queda bajo la cabecera y el cajón cerrado no recibe foco', () => {
    expect(panel).toContain('.pharmacy-panel .ff-sidebar-mobilebar { top: 65px; }');
    expect(panel).toContain('.pharmacy-panel .ff-sidebar { visibility: hidden;');
  });
  it('con FarmaIA abierta el panel apila columnas y la burbuja no tapa la barra de guardar', () => {
    expect(panel).toContain("body[data-chat='open'] .pharmacy-panel .opening-hours-editor");
    expect(panel).toContain('body:has(.chat-toggle) .pharmacy-panel .unsaved-bar { bottom: 5.5rem; }');
  });
});

describe('Spec 037 · Fase 6a: textos del panel', () => {
  it('muestra el tiempo restante en horas y minutos', () => {
    expect([formatRemaining(45), formatRemaining(60), formatRemaining(425)]).toEqual(['45 min', '1 h', '7 h 5 min']);
  });

  it('traduce los motivos internos y respeta lo escrito por la persona', () => {
    expect(reasonText('ENTREGA_RESERVA')).toBe('Entrega de una reserva');
    expect(reasonText('Conteo')).toBe('Conteo');
    expect(reasonLabel('Conteo')).toBe('Revisión manual: Conteo');
  });

  it('el historial de reservas no muestra códigos de cierre', async () => {
    const client = {
      settings: vi.fn().mockResolvedValue({ pickupWindowHours: 4 }),
      center: vi.fn().mockResolvedValue({ generatedAt: '2026-12-12T12:00:00.000Z', items: [] }),
      history: vi.fn().mockResolvedValue({ nextCursor: null, items: [{ id: 'h1', state: 'CANCELADA', code: 'FF-01',
        quantity: 1, medication: 'Paracetamol', createdAt: '2026-12-10T10:00:00.000Z', closeReason: 'FALTA_FISICA' }] }),
    };
    const { container } = render(<PharmacyReservations client={client} pharmacyId="f1" initialTab="history" showTabs={false} />);
    await screen.findByText(/Falta física/);
    expect(container.textContent).not.toContain('FALTA_FISICA');
  });

  it('el chip «Por completar» usa el tono de advertencia', () => {
    render(<InventoryTable canWrite={false} items={[{ id: 'i1', nombre: 'paracetamol', concentracion: '500 mg',
      precioReferencial: 1, cantidadFisica: 1, cantidadComprometida: 0, porCompletar: true }]} />);
    const badge = screen.getByText('Por completar').closest('.ff-badge');
    expect(badge.className).toContain('ff-badge--warning');
    expect(badge.className).not.toContain('status-badge');
  });
});

describe('Spec 037 · Fase 6a: estados del panel', () => {
  it('mientras carga reserva el menú lateral', () => {
    render(<PharmacyPanel sessionClient={{ session: () => new Promise(() => {}), memberships: vi.fn() }}
      reservationsClient={{}} suspensionClient={{ ownerStatus: vi.fn(), ownerSuspended: vi.fn() }} />);
    const loading = screen.getByLabelText('Cargando tu panel…');
    expect(within(loading).getByRole('navigation', { name: 'Cargando secciones' })).toBeTruthy();
  });

  it('sin sesión muestra la tarjeta con margen', async () => {
    render(<PharmacyPanel sessionClient={{ session: vi.fn().mockResolvedValue(null), memberships: vi.fn() }}
      reservationsClient={{}} suspensionClient={{ ownerStatus: vi.fn(), ownerSuspended: vi.fn() }} />);
    const link = await screen.findByRole('link', { name: 'Ir a Mi cuenta' });
    expect(link.closest('.pharmacy-panel--state')).toBeTruthy();
  });

  it('si no puede leer el personal lo explica en vez de quedar en blanco', async () => {
    render(<StaffAdmin pharmacyId="f1" api={{ list: vi.fn().mockRejectedValue(new Error('403')) }} />);
    expect(await screen.findByText(/No se pudo mostrar el personal/)).toBeTruthy();
  });
});
