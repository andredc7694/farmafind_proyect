import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardEdit, Package, Search, X } from 'lucide-react';
import { ManualReview } from './ManualReview.jsx';
import { SaleSettings } from './SaleSettings.jsx';
import { Pager, dateTime, productName, soles } from './format.jsx';
import { reasonText } from './Movements.jsx';
import { DOSAGE_FORM_LABELS } from './catalog-proposals-client.js';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { EmptyState } from '../design/Primitives.jsx';
import { DosageFormIllustration } from '../design/illustrations/DosageFormIllustration.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapInventoryHealth } from '../design/charts/chart-mappers.js';

const pageSize = 25;
/** «Stock bajo»: quedan entre 1 y 5 envases equivalentes disponibles (física menos comprometida). */
export const lowStockLimit = 5;
export const available = item => item.cantidadFisica - item.cantidadComprometida;
const equivalentPacks = item => Math.floor(available(item) / Math.max(1, Number(item.unidadesPorEnvase ?? 1)));
const plain = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-PE');
const filters = {
  todos: { label: 'Todos', match: () => true },
  sin: { label: 'Sin stock', match: item => available(item) <= 0 },
  bajo: { label: 'Stock bajo', match: item => available(item) > 0 && equivalentPacks(item) <= lowStockLimit },
};

function stockTone(item) {
  const avail = available(item);
  if (avail <= 0) return { tone: 'danger', label: 'Sin stock' };
  if (equivalentPacks(item) <= lowStockLimit) return { tone: 'warning', label: 'Stock bajo' };
  return { tone: 'success', label: 'Disponible' };
}

/**
 * Inventario de la farmacia activa (Spec 037 Fase 4 · T029):
 * - Gráfico G-04 de salud del stock, tabla adaptable a tarjetas en celular, ilustración SVG por forma,
 *   desglose fraccionado visible («23 cajas + 7 tabletas»), chips de nivel y «Por completar».
 */
export function InventoryTable({ items, pharmacyId = null, client, busy, canWrite, canReadMovements = false, onSave, onSettingsUpdated }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('todos');
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState(null);
  const [movements, setMovements] = useState(null);
  const [movementsError, setMovementsError] = useState(false);
  const [minimumUnitPrice, setMinimumUnitPrice] = useState(null);
  const detailRef = useRef(null);
  const returnFocusRef = useRef(null);
  const [review, setReview] = useState(null);

  const healthChart = useMemo(() => mapInventoryHealth(items, lowStockLimit), [items]);
  const matches = items.filter(item => {
    const hay = plain(`${item.nombre} ${item.laboratorio ?? ''} ${item.marca ?? ''}`);
    return hay.includes(plain(query.trim())) && filters[filter].match(item);
  });
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = matches.slice(current * pageSize, (current + 1) * pageSize);

  function openDetail(item, trigger) {
    returnFocusRef.current = trigger;
    setDetail(item);
  }

  function closeDetail() {
    setDetail(null);
    returnFocusRef.current?.focus();
  }

  useEffect(() => {
    if (!detail) return undefined;
    detailRef.current?.focus();
    const onKeyDown = event => {
      if (event.key === 'Escape') { event.preventDefault(); closeDetail(); }
      if (event.key !== 'Tab' || !detailRef.current) return;
      const focusable = [...detailRef.current.querySelectorAll('button:not([disabled]), a[href], input:not([disabled])')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === detailRef.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [detail]);

  useEffect(() => {
    if (!detail || !canReadMovements || !pharmacyId || typeof client?.movements !== 'function') {
      setMovements(null);
      return undefined;
    }
    let active = true;
    setMovements(null); setMovementsError(false);
    client.movements(pharmacyId).then(rows => {
      if (!active) return;
      const recent = rows.filter(row => {
        const medicationId = row.medicamento_id ?? row.medicamentoId;
        const inventoryId = row.inventario_id ?? row.inventarioId ?? row.inventoryId;
        return (medicationId && medicationId === detail.medicamentoId)
          || (inventoryId && inventoryId === detail.id);
      });
      setMovements(recent.slice(0, 5));
    }).catch(() => { if (active) setMovementsError(true); });
    return () => { active = false; };
  }, [detail, canReadMovements, pharmacyId, client]);

  useEffect(() => {
    if (!detail || !pharmacyId || typeof client?.saleSettings !== 'function') return undefined;
    let active = true;
    setMinimumUnitPrice(null);
    client.saleSettings(pharmacyId).then(settings => {
      if (active) setMinimumUnitPrice(settings.precioMinimoUnidad);
    }).catch(() => {});
    return () => { active = false; };
  }, [detail, pharmacyId, client]);

  const columns = [
    {
      key: 'producto',
      label: 'Producto',
      render: item => (
        <div className="inv-product-cell">
          <DosageFormIllustration form={item.formaFarmaceutica} size={34} className="inv-product-cell__art" />
          <div>
            <button type="button" className="inv-product-link" onClick={event => openDetail(item, event.currentTarget)}>
              <strong>{productName(item.nombre)}</strong>
            </button>
            {item.porCompletar && <> <StatusBadge tone="warning">Por completar</StatusBadge></>}
            <div className="inv-product-cell__meta">{[item.concentracion, item.presentacion, item.laboratorio].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'precio',
      label: 'Se vende por',
      render: item => (
        <div className="inv-price-cell">
          <strong>{item.etiquetas?.envase ?? 'Caja'}: S/ {Number(item.precioReferencial).toFixed(2)}</strong>
          {item.precioFraccion !== null && item.precioFraccion !== undefined && (
            <small>{item.etiquetas?.fraccion ?? 'Fracción'} x{item.unidadesPorFraccion}: S/ {Number(item.precioFraccion).toFixed(2)}</small>
          )}
          {item.precioUnidad !== null && item.precioUnidad !== undefined && (
            <small>
              {item.etiquetas?.unidad ?? 'Unidad'}: S/ {Number(item.precioUnidad).toFixed(2)}
              {item.unidadPublicada === false && (
                <> <StatusBadge tone="warning">Bajo mínimo (no publicada)</StatusBadge></>
              )}
            </small>
          )}
        </div>
      ),
    },
    {
      key: 'disponible',
      label: 'Stock disponible',
      render: item => <div className="inv-stock-cell"><strong>{item.stockDisponibleTexto ?? available(item)}</strong><small>{item.stockComprometidoTexto ?? item.cantidadComprometida} reservadas</small></div>,
    },
    { key: 'estado', label: 'Estado', render: item => <StatusBadge tone={stockTone(item).tone}>{stockTone(item).label}</StatusBadge> },
    {
      key: 'accion',
      label: 'Acción',
      render: item => (
        <button
          type="button"
          className="secondary-button"
          aria-label={`Ver detalle de ${productName(item.nombre)} ${item.concentracion}`}
          onClick={event => openDetail(item, event.currentTarget)}
        >
          Ver detalle
        </button>
      ),
    },
  ];

  return (
    <section className="page-stack" aria-labelledby="stock-title">
      <div className="panel-section-head">
        <div className="section-title-row">
          <Package size={20} strokeWidth={2} aria-hidden="true" />
          <h3 id="stock-title">Existencias propias</h3>
        </div>
        {canWrite && (
          <button
            type="button"
            className="secondary-button"
            aria-expanded={review !== null}
            onClick={() => setReview(open => (open ? null : { product: null }))}
          >
            <ClipboardEdit size={16} strokeWidth={2} aria-hidden="true" />
            <span>Revisión manual</span>
          </button>
        )}
      </div>

      {canWrite && pharmacyId && (
        <SaleSettings pharmacyId={pharmacyId} client={client} busy={busy} onUpdated={onSettingsUpdated} />
      )}

      {items.length === 0 ? (
        <EmptyState title="Sin existencias registradas.">
          Importa un archivo CSV/XLSX o agrega existencias con «Revisión manual».
        </EmptyState>
      ) : (
        <>
          <LazyChartCanvas
            type="bar"
            horizontal
            height={180}
            title="Salud del inventario"
            subtitle={`Distribución actual (${items.length} productos · stock bajo: 1 a ${lowStockLimit} envases)`}
            labels={healthChart.labels}
            datasets={healthChart.datasets}
          />

          <div className="surface-card panel-filter-card">
            <div className="form-field">
              <label htmlFor="stock-query">
                <Search size={15} strokeWidth={2} aria-hidden="true" /> Buscar por nombre
              </label>
              <input
                id="stock-query"
                type="search"
                value={query}
                placeholder="Ej.: paracetamol, amoxicilina, laboratorio o marca"
                onChange={event => { setQuery(event.target.value); setPage(0); }}
              />
            </div>
            <div role="group" aria-label="Filtrar existencias" className="panel-pill-group">
              {Object.entries(filters).map(([key, option]) => (
                <button
                  key={key}
                  type="button"
                  className="secondary-button"
                  aria-pressed={filter === key}
                  onClick={() => { setFilter(key); setPage(0); }}
                >
                  {option.label} ({items.filter(option.match).length})
                </button>
              ))}
            </div>
            <p className="field-hint" role="status">
              {matches.length} de {items.length} productos. «Stock bajo»: de 1 a {lowStockLimit} envases disponibles.
            </p>
          </div>

          <ResponsiveTable
            caption="Inventario de la farmacia activa"
            columns={columns}
            rows={visible}
            rowKey={item => item.id}
            className="inv-table-wrap"
          />

          {matches.length === 0 && <p className="card-hint">Ningún producto coincide con la búsqueda o el filtro.</p>}
          <Pager label="Páginas de existencias" page={current} pages={pages} onPage={setPage} />
        </>
      )}

      {canWrite && review && (
        <ManualReview
          key={review.product?.id ?? 'nuevo'}
          client={client}
          product={review.product}
          busy={busy}
          onSave={onSave}
        />
      )}
      {detail && (
        <div className="inv-detail-overlay" onMouseDown={event => { if (event.target === event.currentTarget) closeDetail(); }}>
          <aside ref={detailRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="inv-detail-title" className="inv-detail-drawer">
            <div className="inv-detail-drawer__head">
              <h2 id="inv-detail-title">{productName(detail.nombre)}</h2>
              <button type="button" className="secondary-button" aria-label="Cerrar detalle" onClick={closeDetail}><X size={18} aria-hidden="true" /></button>
            </div>
            <p className="card-hint">{[detail.concentracion, detail.presentacion, detail.laboratorio].filter(Boolean).join(' · ')}</p>
            {detail.porCompletar && <StatusBadge tone="warning">Por completar</StatusBadge>}
            <dl className="detail-grid">
              {detail.formaFarmaceutica && <div><dt>Forma farmacéutica</dt><dd>{DOSAGE_FORM_LABELS[detail.formaFarmaceutica] ?? detail.formaFarmaceutica}</dd></div>}
              {detail.marca && <div><dt>Marca</dt><dd>{detail.marca}</dd></div>}
              <div><dt>Condición de venta</dt><dd>{detail.clasificacion}</dd></div>
              <div><dt>Stock físico</dt><dd>{detail.stockFisicoTexto ?? detail.cantidadFisica}</dd></div>
              <div><dt>Stock comprometido</dt><dd>{detail.stockComprometidoTexto ?? detail.cantidadComprometida}</dd></div>
              <div><dt>Stock disponible</dt><dd>{detail.stockDisponibleTexto ?? available(detail)}</dd></div>
              <div><dt>Precio por {detail.etiquetas?.envase ?? 'envase'}</dt><dd>S/ {Number(detail.precioReferencial).toFixed(2)}</dd></div>
              {detail.precioFraccion != null && <div><dt>Precio por {detail.etiquetas?.fraccion ?? 'fracción'}</dt><dd>S/ {Number(detail.precioFraccion).toFixed(2)}</dd></div>}
              {detail.precioUnidad != null && <div><dt>Precio por {detail.etiquetas?.unidad ?? 'unidad'}</dt><dd>S/ {Number(detail.precioUnidad).toFixed(2)} {detail.unidadPublicada === false && '(Bajo mínimo, no publicada)'}</dd></div>}
              {detail.precioUnidad != null && <div><dt>Mínimo por unidad</dt><dd>{minimumUnitPrice == null ? '—' : `S/ ${Number(minimumUnitPrice).toFixed(2)}`}</dd></div>}
              {detail.unidadesPorEnvase > 1 && <div><dt>Unidades por envase</dt><dd>{detail.unidadesPorEnvase}</dd></div>}
              <div><dt>Última revisión</dt><dd>{dateTime(detail.ultimaRevision)}</dd></div>
            </dl>
            <h3>Últimos movimientos</h3>
            {!canReadMovements ? <p className="card-hint">No tienes permiso para ver movimientos.</p>
              : movementsError ? <p role="alert">No se pudieron cargar los movimientos.</p>
                : movements === null ? <p role="status">Cargando movimientos…</p>
                  : movements.length === 0 ? <p className="card-hint">Sin movimientos recientes.</p>
                    : <ul className="inv-detail-movements">{movements.map(row => <li key={row.id}><strong>{dateTime(row.occurred_at)}</strong><span>{reasonText(row.motivo)}</span><span>{row.cantidad_antes ?? '—'} → {row.cantidad_despues} · {soles(row.precio_antes_centavos)} → {soles(row.precio_despues_centavos)}</span></li>)}</ul>}
            {canWrite && <button type="button" className="secondary-button" onClick={() => { setReview({ product: detail }); closeDetail(); }}>Editar</button>}
          </aside>
        </div>
      )}
    </section>
  );
}
