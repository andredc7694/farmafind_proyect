// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PharmacyPanel } from '../../src/pharmacies/PharmacyPanel.jsx';
import { PharmacyReservations, formatRemaining } from '../../src/reservations/PharmacyReservations.jsx';
import { StaffAdmin } from '../../src/identity/StaffAdmin.jsx';
import { InventoryTable } from '../../src/inventory/InventoryTable.jsx';
import { reasonLabel, reasonText } from '../../src/inventory/Movements.jsx';
import { OpeningHoursEditor } from '../../src/geolocation/OpeningHours.jsx';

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
  it('entre 1100 y 1439 px las casillas de hora no quedan angostas', () => {
    expect(panel).toContain('minmax(250px, 1.6fr) 92px 44px');
    expect(panel).toContain('.pharmacy-panel .opening-day__times { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); }');
    expect(panel).toContain('@media (min-width: 1200px) and (max-width: 1439px)');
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
    const card = container.querySelector('.reservation-queue li');
    expect(within(card).getAllByText('Cancelada')).toHaveLength(1);
    expect(card.querySelector('.ff-badge').textContent).toBe('Cancelada');
  });

  it('el chip «Por completar» usa el tono de advertencia', () => {
    render(<InventoryTable canWrite={false} items={[{ id: 'i1', nombre: 'paracetamol', concentracion: '500 mg',
      precioReferencial: 1, cantidadFisica: 1, cantidadComprometida: 0, porCompletar: true }]} />);
    const badge = screen.getByText('Por completar').closest('.ff-badge');
    expect(badge.className).toContain('ff-badge--warning');
    expect(badge.className).not.toContain('status-badge');
  });
});

describe('Spec 037 · Fase 6a: horario de hoy', () => {
  const week = Array.from({ length: 7 }, (_, index) => ({ dia: index + 1, cerrado: index === 6,
    abre: index === 6 ? null : '08:00', cierra: index === 6 ? null : '21:00' }));
  const hours = dias => ({ read: vi.fn().mockResolvedValue({ version: 1, dias }) });
  // 03:00 UTC del domingo todavía es sábado en Lima.
  const saturday = new Date('2026-11-29T03:00:00.000Z');
  const sunday = new Date('2026-11-29T15:00:00.000Z');

  it('usa el día de Lima', async () => {
    render(<OpeningHoursEditor pharmacyId="a" canWrite client={hours(week)} now={saturday} />);
    expect(await screen.findByText('Hoy: 8:00–21:00')).toBeTruthy();
    cleanup();
    render(<OpeningHoursEditor pharmacyId="a" client={hours(week)} now={sunday} />);
    expect(await screen.findByText('Hoy: cerrado')).toBeTruthy();
  });

  it('sin horario guardado lo dice y no presenta la semana por defecto como real', async () => {
    render(<OpeningHoursEditor pharmacyId="a" client={hours([])} now={saturday} />);
    expect(await screen.findByText('Todavía no guardaste un horario.')).toBeTruthy();
    expect(document.querySelector('.opening-hours-readonly')).toBeNull();
    cleanup();
    render(<OpeningHoursEditor pharmacyId="a" canWrite client={hours([])} now={saturday} />);
    expect(await screen.findByText('La semana de abajo es una sugerencia sin publicar.')).toBeTruthy();
  });
});

describe('Spec 037 · Fase 6a: publicar el horario', () => {
  const week = Array.from({ length: 7 }, (_, index) => ({ dia: index + 1, cerrado: index === 6,
    abre: index === 6 ? null : '08:00', cierra: index === 6 ? null : '21:00' }));
  const save = () => screen.queryByRole('button', { name: 'Guardar horario' });

  it('sin horario guardado publica la semana sugerida con un clic; quien solo lee no ve el botón', async () => {
    const client = { read: vi.fn().mockResolvedValue({ version: 0, dias: [] }),
      save: vi.fn().mockResolvedValue({ version: 1, dias: week }) };
    render(<OpeningHoursEditor pharmacyId="a" canWrite client={client} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar horario' }));
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
    await waitFor(() => expect(client.save).toHaveBeenCalledWith('a', { version: 0, dias: week }));
    await screen.findByText(/Horario guardado/);
    expect(save()).toBeNull();
    cleanup();
    render(<OpeningHoursEditor pharmacyId="a" client={client} />);
    await screen.findByText('Todavía no guardaste un horario.');
    expect(save()).toBeNull();
  });

  it('con horario guardado el botón aparece solo al modificar algo', async () => {
    render(<OpeningHoursEditor pharmacyId="a" canWrite client={{ read: vi.fn().mockResolvedValue({ version: 1, dias: week }) }} />);
    await screen.findByText('Vista semanal');
    expect(save()).toBeNull();
    fireEvent.change(screen.getAllByLabelText('Abre')[0], { target: { value: '09:00' } });
    expect(save()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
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

  it('en «Agregar persona» las plantillas son secundarias y solo «Crear cuenta» es principal', async () => {
    render(<StaffAdmin pharmacyId="f1" api={{ list: vi.fn().mockResolvedValue([]) }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar persona' }));
    for (const name of ['Atención de reservas', 'Almacén', 'Encargado']) {
      expect(screen.getByRole('button', { name }).className).toContain('secondary-button');
    }
    expect(screen.getByRole('button', { name: 'Crear cuenta' }).className).toBe('');
  });

  it('si no puede leer el personal lo explica en vez de quedar en blanco', async () => {
    render(<StaffAdmin pharmacyId="f1" api={{ list: vi.fn().mockRejectedValue(new Error('403')) }} />);
    expect(await screen.findByText(/No se pudo mostrar el personal/)).toBeTruthy();
  });
});
