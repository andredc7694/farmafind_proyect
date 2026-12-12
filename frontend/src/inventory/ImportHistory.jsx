import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { groupIncidents } from './PreviewResults.jsx';
import { Pager, dateTime, productName, soles } from './format.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { EmptyState, StatusNotice } from '../design/Primitives.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapImportHistory } from '../design/charts/chart-mappers.js';

const pageSize = 50;
const results = {
  CONFIRMADA: 'Confirmada',
  RECHAZADA: 'Rechazada',
  VISTA_PREVIA: 'Solo vista previa, no se guardó',
  EXPIRADA: 'Solo vista previa, no se guardó',
};
const resultTone = { CONFIRMADA: 'success', RECHAZADA: 'danger', VISTA_PREVIA: 'neutral', EXPIRADA: 'neutral' };
const excludedReasons = { FILA_DUPLICADA: 'Duplicada', REFERENCIA_NO_CONCILIADA: 'Pendiente de catálogo' };
const isPreviewOnly = item => item.estado === 'VISTA_PREVIA' || item.estado === 'EXPIRADA';
const changed = change => change.added || change.priceBeforeCents !== change.priceAfterCents || change.quantityBefore !== change.quantityAfter;
const plain = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-PE');

/** Tabla de lo que cambió, con búsqueda por nombre y páginas. */
function Changes({ changes, unchanged }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const matches = changes.filter(change => plain(change.nombre).includes(plain(query.trim())));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(page, pages - 1);

  const columns = [
    { key: 'producto', label: 'Producto', render: change => productName(change.nombre) },
    { key: 'concentracion', label: 'Concentración', render: change => change.concentracion },
    { key: 'presentacion', label: 'Presentación', render: change => change.presentacion },
    { key: 'precioAntes', label: 'Precio anterior', render: change => (change.added ? '—' : soles(change.priceBeforeCents)) },
    { key: 'precioDespues', label: 'Precio nuevo', render: change => soles(change.priceAfterCents) },
    { key: 'stockAntes', label: 'Stock anterior', render: change => (change.added ? '—' : change.quantityBefore) },
    { key: 'stockDespues', label: 'Stock nuevo', render: change => change.quantityAfter },
    {
      key: 'cambio',
      label: 'Cambio',
      render: change => <StatusBadge tone={change.added ? 'success' : 'info'}>{change.added ? 'Agregado' : 'Actualizado'}</StatusBadge>,
    },
  ];

  return (
    <div className="page-stack">
      {changes.length > 0 && (
        <>
          <div className="form-field">
            <label>
              <Search size={15} strokeWidth={2} aria-hidden="true" /> Buscar en los cambios por nombre
              <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
            </label>
          </div>
          <p className="field-hint" role="status">{matches.length} de {changes.length} productos con cambios.</p>
          <ResponsiveTable
            caption="Qué cambió"
            columns={columns}
            rows={matches.slice(current * pageSize, (current + 1) * pageSize)}
            rowKey={(change, index) => `${change.nombre}-${change.concentracion}-${change.presentacion}-${index}`}
          />
          <Pager label="Páginas de cambios" page={current} pages={pages} onPage={setPage} />
        </>
      )}
      {unchanged > 0 && <p className="field-hint">{unchanged} {unchanged === 1 ? 'producto venía' : 'productos venían'} con el mismo precio y stock: sin cambios.</p>}
    </div>
  );
}

/** Filas que el usuario dejó fuera al confirmar: número de fila y motivo. */
function Excluded({ rows }) {
  const [page, setPage] = useState(0);
  if (rows.length === 0) return null;
  const pages = Math.ceil(rows.length / pageSize);
  const columns = [
    { key: 'fila', label: 'Fila del archivo', render: row => row.fila },
    { key: 'motivo', label: 'Motivo', render: row => excludedReasons[row.motivo] ?? 'Excluida' },
  ];
  return (
    <details>
      <summary>Filas excluidas por tu decisión: {rows.length}. Ver cuáles</summary>
      <ResponsiveTable
        caption="Filas excluidas por decisión del usuario"
        columns={columns}
        rows={rows.slice(page * pageSize, (page + 1) * pageSize)}
        rowKey={row => row.fila}
      />
      <Pager label="Páginas de filas excluidas" page={page} pages={pages} onPage={setPage} />
    </details>
  );
}

function Detail({ detail, confirmed }) {
  if (confirmed) {
    const all = detail.cambios ?? [];
    const changes = all.filter(changed);
    return (
      <div className="page-stack">
        <Changes changes={changes} unchanged={all.length - changes.length} />
        <Excluded rows={detail.excluidas ?? []} />
      </div>
    );
  }
  const groups = groupIncidents(detail.incidencias ?? []);
  return (
    <div className="page-stack">
      <p>No se guardó nada en el inventario.</p>
      {groups.length > 0 && (
        <ul>
          {groups.map(group => (
            <li key={group.key}>
              {group.title}: {group.items.length}{group.items.length === 1 ? ' fila' : ' filas'} ({group.items.slice(0, 10).map(item => item.line).join(', ')}
              {group.items.length > 10 ? '…' : ''}). {group.action}.
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Counts({ item }) {
  const rows = [['Filas del archivo', item.filas]];
  if (item.estado === 'CONFIRMADA') {
    rows.push(
      ['Importadas', item.importadas],
      ['Excluidas por tu decisión', item.excluidas],
      ['Pendientes de catálogo', item.pendientes],
      ['Con errores', item.conErrores],
      ['Productos agregados', item.agregados],
      ['Productos actualizados', item.actualizados],
      ['Sin cambios', Math.max(0, item.importadas - item.agregados - item.actualizados)],
    );
  } else {
    rows.push(
      ['Listas', item.listas],
      ['Duplicadas', item.duplicadas],
      ['Pendientes de catálogo', item.pendientes],
      ['Con errores', item.conErrores],
    );
  }
  return <p className="field-hint">{rows.map(([label, value]) => `${label}: ${value}`).join(' · ')}</p>;
}

function Card({ item, author, onDetail }) {
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState('closed');
  async function toggle() {
    if (state !== 'closed') { setState('closed'); return; }
    setState('loading');
    try { setDetail(await onDetail(item.importacionId)); setState('open'); }
    catch { setState('error'); }
  }
  return (
    <li className="surface-card page-stack">
      <div className="panel-card-head">
        <StatusBadge tone={resultTone[item.estado] ?? 'neutral'}>{results[item.estado] ?? 'Sin resultado'}</StatusBadge>
        <time className="field-hint" dateTime={item.creadaEn}>{dateTime(item.creadaEn)}</time>
      </div>
      <p className="field-hint">Hecha por: {author(item)}</p>
      <Counts item={item} />
      {onDetail && !isPreviewOnly(item) && (
        <div className="card-actions">
          <button type="button" className="secondary-button" aria-expanded={state === 'open'} onClick={() => void toggle()}>
            {state === 'open' ? 'Ocultar detalle' : 'Ver detalle'}
          </button>
        </div>
      )}
      {state === 'loading' && <p role="status">Cargando detalle…</p>}
      {state === 'error' && <StatusNotice kind="error">No se pudo cargar el detalle.</StatusNotice>}
      {state === 'open' && <Detail detail={detail} confirmed={item.estado === 'CONFIRMADA'} />}
    </li>
  );
}

/** Spec 037 (Fase 4 · T031): historial de importaciones con gráfico G-06a (últimas 10 confirmadas) y tablas responsivas. */
export function ImportHistory({ records, onDetail, authorName = () => null }) {
  const author = item => (item.porMi ? 'Tú' : authorName(item.autorId) ?? 'Otra persona de tu farmacia');
  const ordered = [...records].sort((a, b) => Date.parse(b.creadaEn) - Date.parse(a.creadaEn));
  const saved = ordered.filter(item => !isPreviewOnly(item));
  const previews = ordered.filter(isPreviewOnly);
  const historyChart = useMemo(() => mapImportHistory(records, 10), [records]);

  const cards = items => (
    <ul className="reservation-queue">
      {items.map(item => <Card key={item.importacionId} item={item} author={author} onDetail={onDetail} />)}
    </ul>
  );

  return (
    <section className="page-stack" aria-labelledby="import-history-title">
      <div className="section-title-row">
        <History size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="import-history-title">Historial de importaciones</h2>
      </div>
      {records.length === 0 ? (
        <div role="status">
          <EmptyState title="Sin importaciones registradas en esta farmacia.">
            Cuando importes un archivo CSV o XLSX verás aquí su historial y detalle de cambios.
          </EmptyState>
        </div>
      ) : (
        <>
          {historyChart.labels.length > 0 && (
            <LazyChartCanvas
              type="bar"
              stacked
              height={220}
              title="Últimas importaciones confirmadas"
              subtitle={`Últimas ${historyChart.labels.length} importaciones aplicadas al inventario`}
              labels={historyChart.labels}
              datasets={historyChart.datasets}
            />
          )}
          {saved.length === 0 ? <p className="card-hint">Ninguna importación confirmada o rechazada todavía.</p> : cards(saved)}
          {previews.length > 0 && (
            <details className="surface-card">
              <summary>Vistas previas sin confirmar: {previews.length}. No guardaron nada. Última: {dateTime(previews[0].creadaEn)}</summary>
              {cards(previews)}
            </details>
          )}
        </>
      )}
    </section>
  );
}
