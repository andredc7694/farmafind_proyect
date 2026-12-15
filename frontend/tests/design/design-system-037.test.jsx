// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StatusBadge, STATUS_TONE_MAP, statusToneFor } from '../../src/design/StatusBadge.jsx';
import { Tabs } from '../../src/design/Tabs.jsx';
import { Stepper } from '../../src/design/Stepper.jsx';
import { ResponsiveTable } from '../../src/design/ResponsiveTable.jsx';
import { EmptyState } from '../../src/design/EmptyState.jsx';
import { SkeletonKpiGrid, SkeletonTable } from '../../src/design/Skeleton.jsx';
import { Toast } from '../../src/design/Toast.jsx';
import { ConfirmDialog, KpiCard } from '../../src/design/Primitives.jsx';
import { SidebarLayout } from '../../src/design/SidebarLayout.jsx';
import { ChartCanvas, prefersReducedMotion } from '../../src/design/charts/ChartCanvas.jsx';
import {
  mapAdminImportsActivity,
  mapApplicationsByState,
  mapCatalogProposalsByPharmacy,
  mapClosedReservations,
  mapDirectImportPreview,
  mapImportHistory,
  mapInventoryHealth,
  mapOfferPriceComparison,
  mapOwnProposals,
  mapPlatformPharmaciesStatus,
  mapSummaryReservations,
  mapSummaryStock,
} from '../../src/design/charts/chart-mappers.js';
import {
  DOSAGE_ILLUSTRATION_MAP,
  DosageFormIllustration,
  resolveDosageIllustration,
} from '../../src/design/illustrations/DosageFormIllustration.jsx';
import { DOSAGE_FORM_OPTIONS } from '../../src/inventory/catalog-proposals-client.js';
import { bubbleHiddenOn } from '../../src/assistant/chat-suggestions.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Spec 037 Fase 1 — Sistema de diseño Arctic Cyan, componentes, gráficos, SVG y accesibilidad', () => {
  it('chips de estado usan máximo 4 colores semánticos + neutro (OBSERVADA en ámbar, sin morado)', () => {
    const allowedTones = new Set(['info', 'success', 'warning', 'danger', 'neutral']);
    for (const tone of Object.values(STATUS_TONE_MAP)) {
      expect(allowedTones.has(tone)).toBe(true);
    }
    expect(statusToneFor('OBSERVADA')).toBe('warning');
    expect(statusToneFor('SUSPENDIDA')).toBe('danger');
    expect(statusToneFor('APROBADA')).toBe('success');
    render(<StatusBadge status="OBSERVADA">Corrección pedida</StatusBadge>);
    const badge = screen.getByText('Corrección pedida').closest('.ff-badge');
    expect(badge?.className).toContain('ff-badge--warning');
  });

  it('mapea las 16 formas farmacéuticas de la BD a 11 ilustraciones SVG originales más 1 genérica', () => {
    const dbForms = DOSAGE_FORM_OPTIONS.map(opt => opt.value).filter(Boolean);
    expect(dbForms).toHaveLength(16);
    const uniqueIllustrations = new Set(dbForms.map(form => resolveDosageIllustration(form)));
    expect(uniqueIllustrations.size).toBe(11);
    expect(uniqueIllustrations.has('generic')).toBe(false);
    expect(resolveDosageIllustration('')).toBe('generic');
    expect(resolveDosageIllustration('desconocida')).toBe('generic');
    expect(Object.keys(DOSAGE_ILLUSTRATION_MAP)).toHaveLength(16);

    const { container } = render(<DosageFormIllustration formaFarmaceutica="tableta" size="md" label="Tableta" />);
    expect(container.querySelector('[data-dosage-kind="tablet"]')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Tableta' })).toBeTruthy();
  });

  it('Tabs soporta navegación completa por teclado (ArrowRight, ArrowLeft, Home, End)', () => {
    const onChange = vi.fn();
    const tabs = [
      { id: 'uno', label: 'Uno' },
      { id: 'dos', label: 'Dos' },
      { id: 'tres', label: 'Tres' },
    ];
    render(<Tabs tabs={tabs} activeId="uno" onChange={onChange} ariaLabel="Prueba pestañas" />);
    const first = screen.getByRole('tab', { name: 'Uno' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('dos');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Dos' }));
    fireEvent.keyDown(document.activeElement, { key: 'End' });
    expect(onChange).toHaveBeenCalledWith('tres');
    fireEvent.keyDown(document.activeElement, { key: 'Home' });
    expect(onChange).toHaveBeenCalledWith('uno');
    fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenCalledWith('tres');
  });

  it('Stepper, ResponsiveTable, EmptyState, Skeleton, KpiCard, Toast y ConfirmDialog destructivo son accesibles', () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <>
        <Stepper
          steps={[{ id: '1', label: 'Archivo' }, { id: '2', label: 'Columnas' }, { id: '3', label: 'Confirmar' }]}
          currentStep={1}
        />
        <KpiCard label="Productos" value={42} hint="Activos" tone="success" />
        <ResponsiveTable
          caption="Existencias"
          columns={[{ key: 'name', label: 'Producto' }, { key: 'stock', label: 'Stock' }]}
          rows={[{ id: '1', name: 'Paracetamol', stock: '23 cajas + 7 tabletas' }]}
        />
        <EmptyState title="Sin datos" kind="search">Intenta con otro nombre.</EmptyState>
        <SkeletonKpiGrid count={2} label="Cargando KPIs" />
        <SkeletonTable rows={2} cols={3} label="Cargando filas" />
        <Toast kind="error" message="Error persistente" onClose={onClose} />
        <ConfirmDialog
          title="Suspender farmacia"
          description="Se cancelarán las reservas activas."
          variant="danger"
          confirmLabel="Suspender"
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </>,
    );
    expect(screen.getByText('Columnas').closest('li')?.getAttribute('aria-current')).toBe('step');
    expect(screen.getByText('23 cajas + 7 tabletas').getAttribute('data-label')).toBe('Stock');
    expect(screen.getByRole('heading', { name: 'Sin datos' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Error persistente');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('confirm-dialog--danger');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Volver' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspender' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('ConfirmDialog respeta open y permite volver, Escape y clic fuera', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const view = open => <ConfirmDialog open={open} title="Cancelar solicitud" onCancel={onCancel} onConfirm={onConfirm}>La solicitud dejará de estar en trámite.</ConfirmDialog>;
    const { rerender } = render(view(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(view(true));
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.click(dialog);
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Volver' }));
    expect(onCancel).toHaveBeenCalledTimes(3);
    rerender(view(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('SidebarLayout colapsa en escritorio, abre cajón móvil y Escape cierra devolviendo el foco', async () => {
    const onSelect = vi.fn();
    render(
      <SidebarLayout
        title="Panel de farmacia"
        navLabel="Secciones de la farmacia"
        items={[{ id: 'resumen', label: 'Resumen' }, { id: 'inventario', label: 'Inventario' }]}
        activeId="resumen"
        onSelect={onSelect}
      >
        <p>Contenido principal</p>
      </SidebarLayout>,
    );
    const nav = screen.getByRole('navigation', { name: 'Secciones de la farmacia' });
    expect(within(nav).getAllByRole('button').map(b => b.textContent)).toEqual(['Resumen', 'Inventario']);

    const collapseBtn = screen.getByRole('button', { name: 'Contraer menú lateral' });
    fireEvent.click(collapseBtn);
    expect(collapseBtn.getAttribute('aria-pressed')).toBe('true');

    const mobileTrigger = screen.getByRole('button', { name: 'Abrir menú de Panel de farmacia' });
    fireEvent.click(mobileTrigger);
    expect(mobileTrigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(mobileTrigger.getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(document.activeElement).toBe(mobileTrigger));
  });

  it('ChartCanvas renderiza tabla accesible, estado vacío y respeta prefers-reduced-motion', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      expect(prefersReducedMotion()).toBe(true);
      const { rerender } = render(
        <ChartCanvas
          type="doughnut"
          title="Estado del stock"
          labels={['Con stock', 'Sin stock']}
          datasets={[{ label: 'Productos', data: [18, 2], colors: ['jade', 'danger'] }]}
          centerLabel={{ value: 20, label: 'Total' }}
        />,
      );
      expect(screen.getByRole('img', { name: /Estado del stock/ })).toBeTruthy();
      expect(screen.getByRole('table').textContent).toContain('Con stock');
      expect(screen.getByRole('table').textContent).toContain('18');

      rerender(<ChartCanvas title="Sin datos" labels={[]} datasets={[]} emptyText="Nada aún" />);
      expect(screen.getByText('Nada aún')).toBeTruthy();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('mappers de gráficos G-01..G-09 derivan datos sin inventar campos ni exponer precios/stock en Admin', () => {
    expect(mapOfferPriceComparison([
      { farmacia: { nombre: 'Beta' }, precioUnitarioRefCentavos: 50 },
      { farmacia: { nombre: 'Alfa' }, precioUnitarioRefCentavos: 30 },
    ]).labels).toEqual(['Alfa', 'Beta']);
    expect(mapSummaryStock({ products: 10, withoutStock: 3 }).datasets[0].data).toEqual([7, 3]);
    expect(mapSummaryReservations({ pending: 2, confirmed: 4, expiringSoon: 1 }).datasets[0].data).toEqual([2, 4, 1]);
    expect(mapInventoryHealth([
      { cantidadFisica: 1000, cantidadComprometida: 0, unidadesPorEnvase: 100 },
      { cantidadFisica: 300, cantidadComprometida: 0, unidadesPorEnvase: 100 },
      { cantidadFisica: 0, cantidadComprometida: 0, unidadesPorEnvase: 100 },
    ]).datasets[0].data).toEqual([1, 1, 1]);
    expect(mapDirectImportPreview({ nuevos: 5, actualizaran: 2, sinCambios: 10, excluidas: 1 }).datasets.map(d => d.data[0])).toEqual([5, 2, 10, 1]);
    expect(mapImportHistory([{ estado: 'CONFIRMADA', creadaEn: '2026-12-09T10:00:00Z', agregados: 3, actualizados: 2, excluidas: 1 }]).datasets[0].data).toEqual([3]);
    expect(mapOwnProposals({ total: 4, propuestas: 1, aprobadas: 2, yaExisten: 1, rechazadas: 0 }).datasets[0].data).toEqual([1, 2, 1, 0]);
    expect(mapClosedReservations([{ state: 'ENTREGADA' }, { state: 'CANCELADA' }, { state: 'EXPIRADA' }]).datasets[0].data).toEqual([1, 1, 1]);
    expect(mapApplicationsByState([{ estado: 'PENDIENTE' }, { estado: 'APROBADA' }]).datasets[0].data).toEqual([1, 0, 0, 1, 0, 0]);
    expect(mapPlatformPharmaciesStatus([{ estado: 'ACTIVA' }, { estado: 'INACTIVA' }]).datasets[0].data).toEqual([1, 1]);
    expect(mapCatalogProposalsByPharmacy([{ nombre: 'Alfa', pendientes: 5 }]).datasets[0].data).toEqual([5]);
    const adminActivity = mapAdminImportsActivity([{ farmaciaNombre: 'Alfa', agregados: 4, actualizados: 1, excluidas: 0 }]);
    expect(JSON.stringify(adminActivity)).not.toMatch(/precio|stock|cantidadFisica/i);
  });

  it('CSS y HTML respetan prefers-reduced-motion, objetivo táctil ≥ 44 px y cero CDN de fuentes', () => {
    const root = process.cwd();
    const html = readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
    const baseCss = readFileSync(path.join(root, 'frontend/src/design/base.css'), 'utf8');
    const componentsCss = readFileSync(path.join(root, 'frontend/src/design/components.css'), 'utf8');
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\./i);
    expect(baseCss).toContain('prefers-reduced-motion: reduce');
    expect(componentsCss).toContain('prefers-reduced-motion: reduce');
    expect(componentsCss).toContain('min-height: 44px');
    expect(bubbleHiddenOn('/farmacias/panel')).toBe(true);
    expect(bubbleHiddenOn('/admin/farmacias/solicitudes')).toBe(true);
    expect(bubbleHiddenOn('/search')).toBe(false);
  });
});
