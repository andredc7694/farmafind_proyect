import React, { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import {
  createCatalogProposalsClient, DOSAGE_FORM_OPTIONS, EXCLUSION_REASON_LABELS, formatTitleCase,
} from './catalog-proposals-client.js';
import { Pager } from './format.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusNotice } from '../design/Primitives.jsx';

const defaultClient = createCatalogProposalsClient();
const PAGE_SIZE = 25;

function groupKey(producto) {
  const clean = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return [clean(producto.nombre), clean(producto.concentracion), clean(producto.presentacion),
    clean(producto.formaFarmaceutica), clean(producto.clasificacion), clean(producto.laboratorio), clean(producto.marca)].join('|');
}

/**
 * F02.2 / Spec 037 (Fase 4 · T030): «Proponer los pendientes» agrupado, paginado y responsivo.
 */
export function ProposePending({ pharmacyId, importacionId, rows, client = defaultClient, onSubmitted }) {
  const initialGroups = useMemo(() => {
    const map = new Map();
    for (const row of rows) {
      if (row.errorCode !== 'REFERENCIA_NO_CONCILIADA' || !row.producto) continue;
      const key = groupKey(row.producto);
      if (!map.has(key)) {
        map.set(key, {
          key,
          fila: row.line,
          codigo: row.producto.codigo ?? '',
          nombre: row.producto.nombre ?? '',
          principioActivo: row.producto.principioActivo ?? '',
          concentracion: row.producto.concentracion ?? '',
          presentacion: row.producto.presentacion ?? '',
          formaFarmaceutica: row.producto.formaFarmaceutica ?? '',
          clasificacion: row.producto.clasificacion ?? '',
          laboratorio: row.producto.laboratorio ?? '',
          marca: row.producto.marca ?? '',
          count: 1,
        });
      } else {
        map.get(key).count++;
      }
    }
    return [...map.values()];
  }, [rows]);

  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState({});
  const [bulkForm, setBulkForm] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  if (initialGroups.length === 0) return null;

  const merged = initialGroups.map(g => ({ ...g, ...(edits[g.key] ?? {}) }));
  const missingIngredient = merged.filter(g => String(g.principioActivo ?? '').trim().length < 2).length;
  const missingFormCount = merged.filter(g => !g.formaFarmaceutica).length;
  const pages = Math.max(1, Math.ceil(merged.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const visible = merged.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  function updateGroup(key, patch) {
    setEdits(prev => ({ ...prev, [key]: { ...(prev[key] ?? {}), ...patch } }));
  }

  function applyBulkFormToEmpty() {
    if (!bulkForm) return;
    setEdits(prev => {
      const next = { ...prev };
      for (const g of merged) {
        if (!g.formaFarmaceutica) next[g.key] = { ...(next[g.key] ?? {}), formaFarmaceutica: bulkForm };
      }
      return next;
    });
  }

  async function submit() {
    setBusy(true); setError(''); setResult(null);
    try {
      const items = merged.map(g => ({
        fila: g.fila,
        codigo: g.codigo || undefined,
        nombre: g.nombre,
        principioActivo: g.principioActivo,
        concentracion: g.concentracion,
        presentacion: g.presentacion,
        formaFarmaceutica: g.formaFarmaceutica,
        clasificacion: g.clasificacion,
        laboratorio: g.laboratorio,
        marca: g.marca,
      }));
      const summary = await client.submitChunked(pharmacyId, importacionId, items);
      setResult(summary);
      onSubmitted?.(summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron enviar las propuestas.');
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'fila', label: 'Fila', render: g => g.fila },
    {
      key: 'producto',
      label: 'Producto',
      render: g => <div><strong>{g.nombre}</strong><div className="inv-product-cell__meta">{g.clasificacion}</div></div>,
    },
    {
      key: 'principioActivo',
      label: 'Principio activo *',
      render: g => (
        <input
          type="text"
          aria-label={`Principio activo para ${g.nombre} fila ${g.fila}`}
          maxLength={160}
          value={g.principioActivo}
          onChange={e => updateGroup(g.key, { principioActivo: e.target.value })}
          placeholder="Ej. paracetamol"
        />
      ),
    },
    { key: 'concentracion', label: 'Concentración / Presentación', render: g => `${g.concentracion} · ${g.presentacion}` },
    {
      key: 'forma',
      label: 'Forma farmacéutica',
      render: g => (
        <select
          aria-label={`Forma farmacéutica para ${g.nombre} fila ${g.fila}`}
          value={g.formaFarmaceutica}
          onChange={e => updateGroup(g.key, { formaFarmaceutica: e.target.value })}
        >
          {DOSAGE_FORM_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
      ),
    },
    {
      key: 'laboratorio',
      label: 'Laboratorio / Marca',
      render: g => [formatTitleCase(g.laboratorio) || 'Sin laboratorio', formatTitleCase(g.marca)].filter(Boolean).join(' · '),
    },
  ];

  return (
    <section className="surface-card propose-pending page-stack" aria-labelledby="propose-pending-title">
      <div className="section-title-row">
        <Send size={18} strokeWidth={2} aria-hidden="true" />
        <h4 id="propose-pending-title">
          Proponer los pendientes al catálogo ({initialGroups.length} {initialGroups.length === 1 ? 'producto distinto' : 'productos distintos'})
        </h4>
      </div>
      <p className="card-hint">
        {initialGroups.length === 1
          ? 'Este producto todavía no existe en FarmaFind. Si lo propones y el administrador de la plataforma lo aprueba, podrás volver a importar tu archivo y se agregará a tu inventario. Si lo excluyes, no aparecerá en tu farmacia.'
          : `Estos ${initialGroups.length} productos todavía no existen en FarmaFind. Si los propones y el administrador de la plataforma lo aprueba, podrás volver a importar tu archivo y se agregarán a tu inventario. Si los excluyes, no aparecerán en tu farmacia.`}
      </p>
      {!open && (
        <div className="card-actions">
          <button type="button" onClick={() => setOpen(true)}>Proponer los pendientes ({initialGroups.length})</button>
        </div>
      )}
      {open && (
        <>
          {missingFormCount > 0 && (
            <div className="proposal-bulk-bar">
              <label htmlFor="bulk-form-select">Asignar forma a los «Sin forma»:</label>
              <select id="bulk-form-select" value={bulkForm} onChange={e => setBulkForm(e.target.value)}>
                {DOSAGE_FORM_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
              <button type="button" className="secondary-button" disabled={!bulkForm} onClick={applyBulkFormToEmpty}>Aplicar a vacíos</button>
            </div>
          )}
          {missingIngredient > 0 && (
            <StatusNotice kind="warning">
              Completa el principio activo en {missingIngredient} {missingIngredient === 1 ? 'producto' : 'productos'} (sin él no aparecen en la búsqueda pública).
            </StatusNotice>
          )}
          <ResponsiveTable
            caption="Productos pendientes de catálogo para proponer"
            columns={columns}
            rows={visible}
            rowKey={g => g.key}
          />
          <Pager label="Páginas de pendientes a proponer" page={currentPage} pages={pages} onPage={setPage} />
          <div className="card-actions">
            <button type="button" disabled={busy || missingIngredient > 0} onClick={() => void submit()}>
              {busy ? 'Enviando propuestas…' : `Enviar ${merged.length} ${merged.length === 1 ? 'propuesta' : 'propuestas'}`}
            </button>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>Cerrar</button>
          </div>
        </>
      )}
      {error && <StatusNotice kind="error">{error}</StatusNotice>}
      {result && (
        <div role="status" className="proposal-result surface-card">
          <p>
            <strong>Envío registrado:</strong> {result.propuestas} nuevas propuestas · {result.vinculadas} ya existían en el catálogo (vinculadas solas) · {result.omitidas} ya estaban propuestas · {result.excluidas} excluidas por datos no válidos.
          </p>
          {result.excluidas > 0 && (
            <details open>
              <summary>Filas excluidas ({result.excluidas})</summary>
              <ul>
                {result.detalle.slice(0, 50).map((d, i) => (
                  <li key={`${d.posicion}-${i}`}>
                    Posición {d.posicion}{d.fila ? ` (fila ${d.fila})` : ''}: {EXCLUSION_REASON_LABELS[d.motivo] ?? d.motivo} ({d.motivo}).
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
