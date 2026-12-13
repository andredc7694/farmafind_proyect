import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Package,
  PackageX,
  RefreshCw,
} from 'lucide-react';
import { createSummaryClient } from './summary-client.js';
import { KpiCard, StatusNotice } from '../design/Primitives.jsx';
import { SkeletonKpiGrid } from '../design/Skeleton.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapSummaryReservations, mapSummaryStock } from '../design/charts/chart-mappers.js';

const defaultClient = createSummaryClient();

/**
 * Resumen de UNA farmacia (Spec 037 Fase 4 · T027):
 * - KPI cards con tono semántico e íconos Lucide.
 * - Gráficos animados G-02 (stock) y G-03 (reservas activas), condicionados estrictamente a inventory.read y reservation.read.
 */
export function PharmacySummary({ pharmacyId, capabilities = [], client = defaultClient }) {
  const [reservations, setReservations] = useState({ state: 'idle' });
  const [inventory, setInventory] = useState({ state: 'idle' });
  const canReservations = capabilities.includes('reservation.read');
  const canInventory = capabilities.includes('inventory.read');

  const load = useCallback(async () => {
    const run = async (enabled, call, set) => {
      if (!enabled) { set({ state: 'idle' }); return; }
      set({ state: 'loading' });
      try { set({ state: 'ready', data: await call(pharmacyId) }); }
      catch (error) { set({ state: [401, 403, 404].includes(error?.status) ? 'denied' : 'error' }); }
    };
    await Promise.all([
      run(canReservations, client.reservations, setReservations),
      run(canInventory, client.inventory, setInventory),
    ]);
  }, [client, pharmacyId, canReservations, canInventory]);

  useEffect(() => {
    setReservations({ state: 'idle' });
    setInventory({ state: 'idle' });
    void load();
  }, [load]);

  const problem = state => (state === 'denied'
    ? 'No tienes autorización para ver estas cifras.'
    : state === 'error'
      ? 'No se pudieron cargar estas cifras.'
      : null);

  const stockChart = inventory.state === 'ready' ? mapSummaryStock(inventory.data) : null;
  const reservationChart = reservations.state === 'ready' ? mapSummaryReservations(reservations.data) : null;

  return (
    <section className="page-stack" aria-labelledby="summary-title">
      <div className="panel-section-head">
        <div>
          <h2 id="summary-title">Resumen de la farmacia</h2>
          <p className="card-hint">Indicadores en vivo calculados a partir de tus datos autorizados.</p>
        </div>
        {(canReservations || canInventory) && (
          <button type="button" className="secondary-button" onClick={() => void load()}>
            <RefreshCw size={16} strokeWidth={2} aria-hidden="true" />
            <span>Actualizar cifras</span>
          </button>
        )}
      </div>

      {!canReservations && !canInventory && (
        <StatusNotice kind="info">Tu cuenta no tiene permisos para ver cifras de esta farmacia.</StatusNotice>
      )}

      {canReservations && (
        <div className="page-stack">
          <h3>Reservas</h3>
          {problem(reservations.state) && <StatusNotice kind="error">{problem(reservations.state)}</StatusNotice>}
          {reservations.state === 'loading' && (
            <SkeletonKpiGrid count={3} label="Cargando cifras de reservas…" />
          )}
          {reservations.state === 'ready' && (
            <ul className="summary-grid panel-kpi-list">
              <li>
                <KpiCard
                  label="Pendientes de responder"
                  value={reservations.data.pending}
                  icon={Clock}
                  tone={reservations.data.pending > 0 ? 'warning' : 'info'}
                />
              </li>
              <li>
                <KpiCard
                  label="Confirmadas"
                  value={reservations.data.confirmed}
                  icon={CheckCircle2}
                  tone="success"
                />
              </li>
              <li>
                <KpiCard
                  label="Por vencer (en 1 hora o menos)"
                  value={reservations.data.expiringSoon}
                  icon={AlertTriangle}
                  tone={reservations.data.expiringSoon > 0 ? 'danger' : 'info'}
                />
              </li>
            </ul>
          )}
        </div>
      )}

      {canInventory && (
        <div className="page-stack">
          <h3>Inventario</h3>
          {problem(inventory.state) && <StatusNotice kind="error">{problem(inventory.state)}</StatusNotice>}
          {inventory.state === 'loading' && (
            <SkeletonKpiGrid count={2} label="Cargando cifras de inventario…" />
          )}
          {inventory.state === 'ready' && (
            <ul className="summary-grid panel-kpi-list">
              <li>
                <KpiCard
                  label="Productos en inventario"
                  value={inventory.data.products}
                  icon={Package}
                  tone="info"
                />
              </li>
              <li>
                <KpiCard
                  label="Productos sin stock disponible"
                  value={inventory.data.withoutStock}
                  icon={PackageX}
                  tone={inventory.data.withoutStock > 0 ? 'danger' : 'success'}
                />
              </li>
            </ul>
          )}
        </div>
      )}

      {(stockChart || reservationChart) && (
        <div className="panel-charts-grid">
          {stockChart && (
            <LazyChartCanvas
              type="doughnut"
              title="Estado general del stock"
              subtitle="Productos con existencias disponibles frente a agotados"
              labels={stockChart.labels}
              datasets={stockChart.datasets}
              centerLabel={{ value: stockChart.total, label: 'Productos' }}
              emptyText="Aún no tienes productos registrados en el inventario."
            />
          )}
          {reservationChart && (
            <LazyChartCanvas
              type="bar"
              horizontal
              title="Reservas activas por estado"
              integerAxis
              subtitle="Cola operativa actual de la farmacia"
              labels={reservationChart.labels}
              datasets={reservationChart.datasets}
              emptyText="No hay reservas activas en este momento."
            />
          )}
        </div>
      )}
    </section>
  );
}
