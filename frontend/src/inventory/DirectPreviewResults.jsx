import React, { useState } from 'react';
import { Pager, productName } from './format.jsx';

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

  return <div className="direct-preview-results">
    <div className="summary-strip" role="status" aria-label="Resumen de vista previa directa">
      <div className="surface-card"><strong>{resumen.nuevos}</strong><span>Nuevos</span></div>
      <div className="surface-card"><strong>{resumen.actualizaran}</strong><span>Se actualizarán</span></div>
      <div className="surface-card"><strong>{resumen.sinCambios}</strong><span>Sin cambios</span></div>
      <div className="surface-card"><strong>{resumen.excluidas}</strong><span>Excluidas</span></div>
    </div>

    {resumen.porCompletar > 0 && <p role="status">
      <strong>{resumen.porCompletar} producto(s) «Por completar»</strong> (sin principio activo): entrarán a tu inventario pero no saldrán en la búsqueda pública hasta completarlo.
    </p>}
    {resumen.conflictosReserva > 0 && <p role="status">
      <strong>{resumen.conflictosReserva} fila(s) con conflicto de reservas:</strong> el stock del archivo es menor al comprometido y esas filas no se modificarán.
    </p>}
    {resumen.filasConAvisos > 0 && <p role="status">
      <strong>{resumen.filasConAvisos} fila(s) con avisos que no bloquean la importación:</strong> revisa el detalle por fila antes de confirmar.
    </p>}

    <div role="group" aria-label="Filtrar filas de vista previa" className="action-row">
      {FILTER_OPTIONS.map(option => {
        const count = option.key === 'todas' ? filas.length : filas.filter(r => r.estado === option.key).length;
        return <button key={option.key} type="button" aria-pressed={filter === option.key}
          onClick={() => { setFilter(option.key); setPage(0); }}>
          {option.label} ({count})
        </button>;
      })}
    </div>

    <div className="table-scroll">
      <table className="data-table">
        <caption>Vista previa directa por fila (solo lectura)</caption>
        <thead>
          <tr>
            <th>Fila</th>
            <th>Estado</th>
            <th>Producto</th>
            <th>Precio</th>
            <th>Stock</th>
            <th>Detalle / Motivo</th>
          </tr>
        </thead>
        <tbody>
          {filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(row => (
            <tr key={`${row.fila}-${row.estado}`}>
              <td>{row.fila}</td>
              <td>
                <span>{STATUS_LABELS[row.estado] ?? row.estado}</span>
                {row.porCompletar && <> <span className="status-badge">Por completar</span></>}
              </td>
              <td>
                {productName(row.producto?.nombre || '—')}
                {(row.producto?.concentracion || row.producto?.presentacion) && (
                  <><br /><small>{[row.producto.concentracion, row.producto.presentacion].filter(Boolean).join(' · ')}</small></>
                )}
              </td>
              <td>
                {row.precioCentavos !== null && row.precioCentavos !== undefined ? `S/ ${(row.precioCentavos / 100).toFixed(2)}` : '—'}
                {row.precioFraccionCentavos !== null && row.precioFraccionCentavos !== undefined && (
                  <><br /><small>Fracción x{row.unidadesPorFraccion}: S/ {(row.precioFraccionCentavos / 100).toFixed(2)}</small></>
                )}
                {row.precioUnidadCentavos !== null && row.precioUnidadCentavos !== undefined && (
                  <><br /><small>Unidad: S/ {(row.precioUnidadCentavos / 100).toFixed(2)}{row.unidadPublicada === false ? ' (no publicada)' : ''}</small></>
                )}
              </td>
              <td>{row.stockTexto || (row.cantidadFisica !== null && row.cantidadFisica !== undefined ? row.cantidadFisica : '—')}</td>
              <td>
                {row.motivoExclusion || (row.porCompletar ? 'Sin principio activo (oculto en búsqueda pública)' : 'Listo para aplicar')}
                {Array.isArray(row.avisos) && row.avisos.length > 0 && (
                  <ul className="preview-warnings">{row.avisos.map((aviso, idx) => (
                    <li key={`${aviso.codigo}-${idx}`}><strong>Aviso:</strong> {aviso.mensaje}</li>
                  ))}</ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <Pager label="Páginas de vista previa directa" page={current} pages={pages} onPage={setPage} />
  </div>;
}
