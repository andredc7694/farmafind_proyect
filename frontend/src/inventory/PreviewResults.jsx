import React, { useState } from 'react';
import { DOSAGE_FORM_LABELS, formatTitleCase } from './catalog-proposals-client.js';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { Pager } from './format.jsx';

const pageSize = 50;
const detailStep = 20;

/** Estado de cada fila: lo que está listo, lo que espera catálogo, lo que hay que revisar y lo que está mal. */
export function rowStatus(row) {
  if (row.errorCode === null) return 'listo';
  if (row.errorCode === 'REFERENCIA_NO_CONCILIADA') return 'pendiente';
  if (row.errorCode === 'FILA_DUPLICADA' || row.errorCode === 'REFERENCIA_AMBIGUA') return 'revisar';
  return 'error';
}
const statusLabel = { listo: 'Listos', pendiente: 'Pendientes de catálogo', revisar: 'Por revisar', error: 'Errores' };
const statusTone = { listo: 'success', pendiente: 'warning', revisar: 'warning', error: 'danger' };

/** Avisos agrupados por tipo; los pendientes de catálogo no son un aviso por fila (se ven con su filtro). */
export function groupIncidents(incidents) {
  const groups = new Map();
  for (const item of incidents) {
    if (item.code === 'REFERENCIA_NO_CONCILIADA') continue;
    const key = `${item.code}|${item.title}`;
    if (!groups.has(key)) groups.set(key, { key, title: item.title, action: item.action, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length);
}

function IncidentGroup({ group }) {
  const [shown, setShown] = useState(detailStep);
  return (
    <details className="surface-card" open={group.items.length <= 5}>
      <summary>
        <strong>{group.title}</strong>: {group.items.length} {group.items.length === 1 ? 'fila' : 'filas'}. {group.action}. <span>Ver detalle</span>
      </summary>
      <ol>
        {group.items.slice(0, shown).map((item, index) => (
          <li key={`${item.line}-${index}`}>
            <strong>Fila {item.line}, columna {item.column}, campo {item.field}: {item.title}</strong>. {item.cause}.
            {' '}{item.action}. Código {item.supportCode}.
          </li>
        ))}
      </ol>
      {group.items.length > shown && (
        <button type="button" className="secondary-button" onClick={() => setShown(current => current + detailStep)}>
          Ver más ({group.items.length - shown} restantes)
        </button>
      )}
    </details>
  );
}

/** Resumen, luego tabla responsiva con filtros y al final los avisos agrupados. */
export function PreviewResults({ preview }) {
  const [filter, setFilter] = useState('todos');
  const [page, setPage] = useState(0);
  const counts = { listo: 0, pendiente: 0, revisar: 0, error: 0 };
  for (const row of preview.filas) counts[rowStatus(row)]++;
  const rows = filter === 'todos' ? preview.filas : preview.filas.filter(row => rowStatus(row) === filter);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const groups = groupIncidents(preview.incidencias ?? []);
  const choose = value => { setFilter(value); setPage(0); };

  const columns = [
    { key: 'line', label: 'Fila', render: row => row.line },
    { key: 'nombre', label: 'Producto', render: row => row.producto?.nombre ?? '—' },
    { key: 'concentracion', label: 'Concentración', render: row => row.producto?.concentracion ?? '—' },
    { key: 'presentacion', label: 'Presentación', render: row => row.producto?.presentacion ?? '—' },
    {
      key: 'forma',
      label: 'Forma / Lab / Marca',
      render: row => [
        row.producto?.formaFarmaceutica ? (DOSAGE_FORM_LABELS[row.producto.formaFarmaceutica] ?? row.producto.formaFarmaceutica) : '',
        formatTitleCase(row.producto?.laboratorio),
        formatTitleCase(row.producto?.marca),
      ].filter(Boolean).join(' · ') || '—',
    },
    { key: 'precio', label: 'Precio', render: row => (row.priceCents === null || row.priceCents === undefined ? '—' : `S/ ${(row.priceCents / 100).toFixed(2)}`) },
    { key: 'stock', label: 'Stock', render: row => row.physicalQuantity ?? '—' },
    {
      key: 'estado',
      label: 'Estado',
      render: row => {
        const key = rowStatus(row);
        const text = row.errorCode === null ? 'Listo'
          : key === 'pendiente' ? 'Pendiente de catálogo'
          : row.incidents?.length ? `${row.incidents.find(item => item.code !== 'REFERENCIA_NO_CONCILIADA')?.title ?? row.incidents[0].title} (${row.errorCode})`
          : row.errorCode;
        return <StatusBadge tone={statusTone[key]}>{text}</StatusBadge>;
      },
    },
  ];

  return (
    <div className="page-stack">
      <section aria-label="Resumen de la vista previa" className="surface-card">
        <p role="status">
          {preview.filas.length} filas en total · {counts.listo} listas · {counts.pendiente} pendientes de catálogo · {counts.revisar} por revisar · {counts.error} con errores.
        </p>
      </section>
      <div role="group" aria-label="Filtrar productos" className="panel-pill-group">
        <button type="button" className="secondary-button" aria-pressed={filter === 'todos'} onClick={() => choose('todos')}>
          Todos ({preview.filas.length})
        </button>
        {Object.keys(statusLabel).map(key => (
          <button
            key={key}
            type="button"
            className="secondary-button"
            aria-pressed={filter === key}
            disabled={counts[key] === 0}
            onClick={() => choose(key)}
          >
            {statusLabel[key]} ({counts[key]})
          </button>
        ))}
      </div>
      <ResponsiveTable
        caption="Productos del archivo"
        columns={columns}
        rows={rows.slice(current * pageSize, (current + 1) * pageSize)}
        rowKey={row => row.line}
      />
      <Pager label="Páginas de productos" page={current} pages={pages} onPage={setPage} />
      {groups.length > 0 && (
        <section aria-label="Incidencias de importación" className="page-stack">
          <h4>Avisos agrupados por tipo</h4>
          {groups.map(group => <IncidentGroup key={group.key} group={group} />)}
        </section>
      )}
    </div>
  );
}
