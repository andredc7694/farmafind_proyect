// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { redirectLegacyPanelPath } from '../../src/app/routes.js';
import { PharmacyPanel } from '../../src/pharmacies/PharmacyPanel.jsx';
import { PharmacySummary } from '../../src/pharmacies/PharmacySummary.jsx';
import { InventoryTable } from '../../src/inventory/InventoryTable.jsx';
import { ImportPreview } from '../../src/inventory/ImportPreview.jsx';
import { DirectPreviewResults } from '../../src/inventory/DirectPreviewResults.jsx';
import { ImportHistory } from '../../src/inventory/ImportHistory.jsx';
import { MyProposals } from '../../src/inventory/MyProposals.jsx';
import { PharmacyReservations } from '../../src/reservations/PharmacyReservations.jsx';
import { Profile } from '../../src/identity/Profile.jsx';
import { AccountMenu } from '../../src/app/AccountMenu.jsx';
import { accountLinksFor } from '../../src/app/navigation.js';

const sessionApi = vi.hoisted(() => ({
  session: vi.fn(),
  memberships: vi.fn(),
  selectPharmacy: vi.fn(),
  logout: vi.fn(),
}));
vi.mock('../../src/identity/session-client.js', () => ({ createSessionClient: () => sessionApi }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const ownerCodes = [
  'pharmacy.profile.read', 'pharmacy.profile.write', 'GEO_LOCATION_PROPOSE',
  'inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history',
  'reservation.read', 'reservation.accept', 'reservation.deliver', 'reservation.settings', 'membership.manage',
];

describe('Spec 037 Fase 4 · Opción 2: redirecciones y acceso por rol en /farmacias/panel', () => {
  it('redirige /inventory y /ubicacion a su sección equivalente conservando parámetros y hash', () => {
    expect(redirectLegacyPanelPath('/inventory')).toBe('/farmacias/panel?seccion=inventario');
    expect(redirectLegacyPanelPath('/ubicacion')).toBe('/farmacias/panel?seccion=farmacia');
    expect(redirectLegacyPanelPath('/inventory', '?filtro=bajo', '#top')).toBe('/farmacias/panel?filtro=bajo&seccion=inventario#top');
    expect(redirectLegacyPanelPath('/farmacias/panel')).toBeNull();
    expect(redirectLegacyPanelPath('/identity')).toBeNull();
  });

  it('DUENO y ADMINISTRADOR abren directamente ?seccion=inventario y ?seccion=farmacia con sus acciones', async () => {
    for (const roleCode of ['DUENO', 'ADMINISTRADOR']) {
      const memberships = [{ pharmacyId: 'f1', pharmacyName: 'Botica Huamanga', roleCode, delegationCodes: ownerCodes }];
      const props = {
        sessionClient: { session: vi.fn().mockResolvedValue({ userId: 'u1' }), memberships: vi.fn().mockResolvedValue(memberships) },
        reservationsClient: { settings: vi.fn().mockResolvedValue({ pickupWindowHours: 4 }), saveSettings: vi.fn() },
        suspensionClient: { ownerStatus: vi.fn().mockResolvedValue({ estado: 'ACTIVA' }), ownerSuspended: vi.fn().mockResolvedValue([]) },
      };
      render(<PharmacyPanel {...props} initialSection="farmacia" />);
      expect(await screen.findByRole('heading', { name: 'Mi farmacia' })).toBeTruthy();
      const nav = screen.getByRole('navigation', { name: 'Secciones de la farmacia' });
      expect(within(nav).getByRole('button', { name: 'Personal' })).toBeTruthy();
      expect(within(nav).getByRole('button', { name: 'Inventario' })).toBeTruthy();
      cleanup();
    }
  });

  it('TRABAJADOR con delegaciones parciales solo ve sus secciones y cae en su sección autorizada si pide otra', async () => {
    const workerMemberships = [{
      pharmacyId: 'f1',
      pharmacyName: 'Botica Huamanga',
      roleCode: 'TRABAJADOR',
      delegationCodes: ['inventory.import.preview', 'GEO_LOCATION_PROPOSE'],
    }];
    const props = {
      sessionClient: { session: vi.fn().mockResolvedValue({ userId: 'w1' }), memberships: vi.fn().mockResolvedValue(workerMemberships) },
      reservationsClient: { settings: vi.fn(), saveSettings: vi.fn() },
      suspensionClient: { ownerStatus: vi.fn().mockResolvedValue({ estado: 'ACTIVA' }), ownerSuspended: vi.fn().mockResolvedValue([]) },
    };
    render(<PharmacyPanel {...props} initialSection="inventario" />);
    const nav = await screen.findByRole('navigation', { name: 'Secciones de la farmacia' });
    const labels = within(nav).getAllByRole('button').map(b => b.textContent);
    expect(labels).toEqual(['Mi farmacia', 'Importar']);
    expect(within(nav).queryByRole('button', { name: 'Personal' })).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Mi farmacia' })).toBeTruthy();
  });

  it('«Panel de farmacia» aparece en Mi perfil y en Mi cuenta solo para dueño o personal', async () => {
    const profileApi = {
      get: vi.fn().mockResolvedValue({ displayName: 'Ana', email: 'ana@example.test', emailVerified: true,
        notifyReservations: true, notifySecurity: true }),
      listSessions: vi.fn().mockResolvedValue([]),
    };
    for (const roleCode of ['DUENO', 'TRABAJADOR']) {
      cleanup();
      const memberships = [{ pharmacyId: 'f1', pharmacyName: 'Botica Huamanga', roleCode, delegationCodes: ownerCodes }];
      render(<Profile api={profileApi} memberships={memberships} />);
      const nav = await screen.findByRole('navigation', { name: 'Secciones de Mi perfil' });
      expect(within(nav).getByRole('link', { name: 'Panel de farmacia' }).getAttribute('href')).toBe('/farmacias/panel');
      cleanup();
      render(<AccountMenu links={accountLinksFor({ session: { userId: 'u1' }, memberships })} signedIn onLogout={vi.fn()} />);
      fireEvent.click(screen.getByText('Mi cuenta'));
      expect(screen.getByRole('link', { name: 'Panel de farmacia' }).getAttribute('href')).toBe('/farmacias/panel');
    }
    cleanup();
    render(<Profile api={profileApi} memberships={[]} />);
    const nav = await screen.findByRole('navigation', { name: 'Secciones de Mi perfil' });
    expect(within(nav).queryByRole('link', { name: 'Panel de farmacia' })).toBeNull();
    cleanup();
    render(<AccountMenu links={accountLinksFor({ session: { userId: 'u1' }, memberships: [] })} signedIn onLogout={vi.fn()} />);
    fireEvent.click(screen.getByText('Mi cuenta'));
    expect(screen.queryByRole('link', { name: 'Panel de farmacia' })).toBeNull();
  });
});

describe('Spec 037 Fase 4 · Gráficos G-02 a G-07, tabla responsiva, stepper y confirmaciones rojas', () => {
  it('G-02 y G-03 en PharmacySummary se renderizan estrictamente según capacidades', async () => {
    const client = {
      inventory: vi.fn().mockResolvedValue({ products: 12, withoutStock: 3 }),
      reservations: vi.fn().mockResolvedValue({ pending: 2, confirmed: 4, expiringSoon: 1 }),
    };
    render(<PharmacySummary pharmacyId="f1" capabilities={['inventory.read', 'reservation.read']} client={client} />);
    expect(await screen.findByRole('figure', { name: 'Estado general del stock' })).toBeTruthy();
    expect(await screen.findByRole('figure', { name: 'Reservas activas por estado' })).toBeTruthy();
    cleanup();

    render(<PharmacySummary pharmacyId="f1" capabilities={['reservation.read']} client={client} />);
    expect(await screen.findByRole('figure', { name: 'Reservas activas por estado' })).toBeTruthy();
    expect(screen.queryByRole('figure', { name: 'Estado general del stock' })).toBeNull();
  });

  it('G-04 + tabla responsiva + ilustración SVG + desglose fraccionado en InventoryTable', async () => {
    const items = [{
      id: 'i1', medicamentoId: 'm1', nombre: 'paracetamol', concentracion: '500 mg', presentacion: 'Caja x 20 tabletas',
      formaFarmaceutica: 'TABLETA', clasificacion: 'VENTA_LIBRE', laboratorio: 'Genfar', marca: null,
      precioReferencial: 12.5, precioFraccion: 6.5, unidadesPorFraccion: 10, precioUnidad: 0.7, unidadPublicada: false,
      cantidadFisica: 47, cantidadComprometida: 0, unidadesPorEnvase: 20,
      stockFisicoTexto: '2 cajas + 7 tabletas', stockComprometidoTexto: '0', stockDisponibleTexto: '2 cajas + 7 tabletas',
      porCompletar: true, ultimaRevision: '2026-12-10T10:00:00.000Z',
    }];
    render(<InventoryTable items={items} canWrite={false} />);
    expect(await screen.findByRole('figure', { name: 'Salud del inventario' })).toBeTruthy();
    expect(screen.getByText('Por completar')).toBeTruthy();
    expect(screen.getByText('Bajo mínimo (no publicada)')).toBeTruthy();
    expect(screen.getByText('2 cajas + 7 tabletas')).toBeTruthy();
    expect(within(screen.getByRole('table', { name: 'Inventario de la farmacia activa' })).getAllByRole('columnheader').map(cell => cell.textContent)).toEqual([
      'Producto', 'Se vende por', 'Stock disponible', 'Estado', 'Acción',
    ]);
    expect(document.querySelector('table.ff-responsive-table')).toBeTruthy();
  });

  it('abre el detalle con teclado, muestra movimientos y devuelve el foco con Escape', async () => {
    const item = {
      id: 'i1', medicamentoId: 'm1', nombre: 'paracetamol', concentracion: '500 mg', presentacion: 'Caja x 20',
      laboratorio: 'Genfar', precioReferencial: 12.5, precioFraccion: 6.5, precioUnidad: 2.6,
      cantidadFisica: 20, cantidadComprometida: 8, stockFisicoTexto: '1 caja',
      stockComprometidoTexto: '8 tabletas', stockDisponibleTexto: '12 tabletas', ultimaRevision: '2026-12-10T10:00:00Z',
    };
    const client = {
      movements: vi.fn().mockResolvedValue([{ id: 'mv1', medicamento_id: 'm1', occurred_at: '2026-12-10T10:00:00Z', motivo: 'Conteo', cantidad_antes: 18, cantidad_despues: 20, precio_antes_centavos: 1100, precio_despues_centavos: 1250 }]),
      saleSettings: vi.fn().mockResolvedValue({ precioMinimoUnidad: 2.5 }),
    };
    render(<InventoryTable items={[item]} pharmacyId="ph1" client={client} canReadMovements canWrite={false} />);
    const trigger = screen.getByRole('button', { name: 'Ver detalle de Paracetamol 500 mg' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Paracetamol' });
    expect(document.activeElement).toBe(dialog);
    expect(within(dialog).getByText('1 caja')).toBeTruthy();
    expect(within(dialog).getByText('8 tabletas')).toBeTruthy();
    expect(within(dialog).getByText('12 tabletas')).toBeTruthy();
    expect(await within(dialog).findByText('Conteo')).toBeTruthy();
    expect(within(dialog).getByText('S/ 2.50')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('Stepper de 4 pasos en ImportPreview y gráfico G-05 en DirectPreviewResults', async () => {
    render(<ImportPreview busy={false} preview={null} />);
    const stepper = screen.getByRole('list', { name: 'Pasos de importación' });
    expect(within(stepper).getAllByRole('listitem')).toHaveLength(4);
    cleanup();

    render(
      <DirectPreviewResults
        preview={{
          huella: 'h1',
          resumen: { total: 4, nuevos: 2, actualizaran: 1, sinCambios: 0, excluidas: 1, conflictosReserva: 0, porCompletar: 0, filasConAvisos: 1 },
          filas: [{
            fila: 2, estado: 'NUEVO', producto: { nombre: 'ibuprofeno', concentracion: '400 mg', presentacion: 'Caja x 10' },
            precioCentavos: 950, cantidadFisica: 20, avisos: [{ codigo: 'PRECIO_ATIPICO', mensaje: 'Verifica el precio' }],
          }],
        }}
      />,
    );
    expect(await screen.findByRole('figure', { name: 'Composición del lote antes de importar' })).toBeTruthy();
    expect(screen.getByText(/Verifica el precio/)).toBeTruthy();
  });

  it('G-06a en ImportHistory y G-06b en MyProposals', async () => {
    render(
      <ImportHistory
        records={[{
          importacionId: 'imp-1', estado: 'CONFIRMADA', creadaEn: '2026-12-11T12:00:00.000Z',
          porMi: true, filas: 10, importadas: 9, excluidas: 1, pendientes: 0, conErrores: 0, agregados: 5, actualizados: 4,
        }]}
      />,
    );
    expect(await screen.findByRole('figure', { name: 'Últimas importaciones confirmadas' })).toBeTruthy();
    cleanup();

    const proposalsClient = {
      listOwn: vi.fn().mockResolvedValue({
        conteos: { total: 3, propuestas: 1, aprobadas: 1, rechazadas: 1, yaExisten: 0, automaticas: 0 },
        propuestas: [{
          id: 'p1', nombre: 'amoxicilina', principioActivo: 'amoxicilina', concentracion: '500 mg',
          presentacion: 'Caja x 12', formaFarmaceutica: 'CAPSULA', estado: 'PROPUESTA', createdAt: '2026-12-11T10:00:00.000Z',
        }],
        paginacion: { totalPaginas: 1 },
      }),
    };
    render(<MyProposals pharmacyId="f1" client={proposalsClient} />);
    expect(await screen.findByRole('figure', { name: 'Estado de mis propuestas' })).toBeTruthy();
  });

  it('ConfirmDialog rojo en «Falta física» y gráfico G-07 en historial de PharmacyReservations', async () => {
    const client = {
      settings: vi.fn().mockResolvedValue({ pickupWindowHours: 4 }),
      center: vi.fn().mockResolvedValue({
        generatedAt: '2026-12-12T12:00:00.000Z',
        items: [{ id: 'r1', state: 'PENDIENTE', quantity: 1, medication: 'Paracetamol 500 mg', expiresAt: '2026-12-12T12:25:00.000Z' }],
      }),
      shortage: vi.fn().mockResolvedValue({}),
      history: vi.fn().mockResolvedValue({
        items: [{ id: 'h1', state: 'ENTREGADA', code: 'FF-01', quantity: 1, medication: 'Paracetamol 500 mg', createdAt: '2026-12-10T10:00:00.000Z' }],
        nextCursor: null,
      }),
    };
    render(<PharmacyReservations client={client} pharmacyId="f1" capabilities={['reservation.read', 'reservation.accept']} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Falta física' }));
    expect(client.shortage).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Registrar falta física' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, registrar falta física' }));
    await waitFor(() => expect(client.shortage).toHaveBeenCalledWith('f1', 'r1'));

    fireEvent.click(screen.getByRole('tab', { name: 'Historial' }));
    expect(await screen.findByRole('figure', { name: 'Reservas cerradas por resultado' })).toBeTruthy();
    expect(screen.getByText(/Basado en los 1 registros cargados/)).toBeTruthy();
  });
});
