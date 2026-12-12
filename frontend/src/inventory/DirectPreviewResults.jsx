import React, { useMemo, useState } from 'react';
import { Pager, productName } from './format.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { StatusNotice } from '../design/Primitives.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapDirectImportPreview } from '../design/charts/chart-mappers.js';

const PAGE_SIZE = 25;

const STATUS_LABELS = {
  NUEVO: 'Nuevo',
  SE_ACTUALIZARA: 'Se actualizará',
  SIN_CAMBIOS: 'Sin cambios',
  EXCLUIDA: 'Excluida',
};

const FILTER_OPTIONS = [
  { key: 'todas', label: 'Todas' },
  { key: 'NUEVO', label: 'Nuevos' },
  { key: 'SE_ACTUALIZARA', label: 'Se actualizarán' },
  { key: 'SIN_CAMBIOS', label: 'Sin cambios' },
  { key: 'EXCLUIDA', label: 'Excluidas' },
];

/**
 * Spec 037 (Fase 4 · T030): vista previa directa con gráfico apilado G-05,
 * tabla responsiva a tarjetas y avisos no bloqueantes en chips ámbar.
 */
export function DirectPreviewResults({ preview }) {
  const [filter, setFilter] = useState('todas');
  const [page, setPage] = useState(0);

  const resumen = preview?.resumen ?? {
    total: 0, nuevos: 0, actualizaran: 0, sinCambios: 0,
    excluidas: 0, conflictosReserva: 0, porCompletar: 0, nuevosEnCatalogo: 0, filasConAvisos: 0,
  };
  const filas = preview?.filas ?? [];
  const filtered = filter === 'todas' ? filas : filas.filter(row => row.estado === filter);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const chart = useMemo(() => mapDirectImportPreview(resumen), [resumen]);

  const columns = [
    { key: 'fila', label: 'Fila', render: row => row.fila },
    {
      key: 'estado',
      label: 'Estado',
      render: row => (
        <div className="inv-stock-cell">
          <StatusBadge status={row.estado}>{STATUS_LABELS[row.estado] ?? row.estado}</StatusBadge>
          {row.porCompletar && <StatusBadge tone="warning" className="status-badge">Por completar</StatusBadge>}
        </div>
      ),
    },
    {
      key: 'producto',
      label: 'Producto',
      render: row => (
        <div>
          <strong>{productName(row.producto?.nombre || '—')}</strong>
          {(row.producto?.concentracion || row.producto?.presentacion) && (
            <div className="inv-product-cell__meta">
              {[row.producto.concentracion, row.producto.presentacion].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'precio',
      label: 'Precio',
      render: row => (
        <div className="inv-price-cell">
          <span>{row.precioCentavos !== null && row.precioCentavos !== undefined ? `S/ ${(row.precioCentavos / 100).toFixed(2)}` : '—'}</span>
          {row.precioFraccionCentavos !== null && row.precioFraccionCentavos !== undefined && (
            <small>Fracción x{row.unidadesPorFraccion}: S/ {(row.precioFraccionCentavos / 100).toFixed(2)}</small>
          )}
          {row.precioUnidadCentavos !== null && row.precioUnidadCentavos !== undefined && (
            <small>
              Unidad: S/ {(row.precioUnidadCentavos / 100).toFixed(2)}
              {row.unidadPublicada === false ? ' (no publicada)' : ''}
            </small>
          )}
        </div>
      ),
    },
    {
      key: 'stock',
      label: 'Stock',
      render: row => row.stockTexto || (row.cantidadFisica !== null && row.cantidadFisica !== undefined ? row.cantidadFisica : '—'),
    },
    {
      key: 'detalle',
      label: 'Detalle / Motivo',
      render: row => (
        <div>
          <span>{row.motivoExclusion || (row.porCompletar ? 'Sin principio activo (oculto en búsqueda pública)' : 'Listo para aplicar')}</span>
          {Array.isArray(row.avisos) && row.avisos.length > 0 && (
            <ul className="preview-warnings">
              {row.avisos.map((aviso, idx) => (
                <li key={`${aviso.codigo}-${idx}`}>
                  <StatusBadge tone="warning">Aviso</StatusBadge>{' '}
                  <span><strong>Aviso:</strong> {aviso.mensaje}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="direct-preview-results page-stack">
      <div className="summary-strip" role="status" aria-label="Resumen de vista previa directa">
        <div className="surface-card ff-kpi ff-kpi--info"><strong className="ff-kpi__value">{resumen.nuevos}</strong><span className="ff-kpi__label">Nuevos</span></div>
        <div className="surface-card ff-kpi ff-kpi--info"><strong className="ff-kpi__value">{resumen.actualizaran}</strong><span className="ff-kpi__label">Se actualizarán</span></div>
        <div className="surface-card ff-kpi ff-kpi--neutral"><strong className="ff-kpi__value">{resumen.sinCambios}</strong><span className="ff-kpi__label">Sin cambios</span></div>
        <div className="surface-card ff-kpi ff-kpi--danger"><strong className="ff-kpi__value">{resumen.excluidas}</strong><span className="ff-kpi__label">Excluidas</span></div>
      </div>

      <LazyChartCanvas
        type="bar"
        horizontal
        stacked
        height={130}
        title="Composición del lote antes de importar"
        subtitle={`${resumen.total} filas analizadas`}
        labels={chart.labels}
        datasets={chart.datasets}
      />

      {resumen.porCompletar > 0 && (
        <StatusNotice kind="warning">
          <strong>{resumen.porCompletar} producto(s) «Por completar»</strong> (sin principio activo): entrarán a tu inventario pero no saldrán en la búsqueda pública hasta completarlo.
        </StatusNotice>
      )}
      {resumen.conflictosReserva > 0 && (
        <StatusNotice kind="warning">
          <strong>{resumen.conflictosReserva} fila(s) con conflicto de reservas:</strong> el stock del archivo es menor al comprometido y esas filas no se modificarán.
        </StatusNotice>
      )}
      {resumen.filasConAvisos > 0 && (
        <StatusNotice kind="warning">
          <strong>{resumen.filasConAvisos} fila(s) con avisos que no bloquean la importación:</strong> revisa el detalle por fila antes de confirmar.
        </StatusNotice>
      )}

      <div role="group" aria-label="Filtrar filas de vista previa" className="panel-pill-group">
        {FILTER_OPTIONS.map(option => {
          const count = option.key === 'todas' ? filas.length : filas.filter(r => r.estado === option.key).length;
          return (
            <button
              key={option.key}
              type="button"
              className="secondary-button"
              aria-pressed={filter === option.key}
              onClick={() => { setFilter(option.key); setPage(0); }}
            >
              {option.label} ({count})
            </button>
          );
        })}
      </div>

      <ResponsiveTable
        caption="Vista previa directa por fila (solo lectura)"
        columns={columns}
        rows={visible}
        rowKey={row => `${row.fila}-${row.estado}`}
      />
      <Pager label="Páginas de vista previa directa" page={current} pages={pages} onPage={setPage} />
    </div>
  );
}
