import React, { useMemo, useState } from 'react';
import { ClipboardEdit, Package, Search } from 'lucide-react';
import { ManualReview } from './ManualReview.jsx';
import { SaleSettings } from './SaleSettings.jsx';
import { Pager, dateTime, productName } from './format.jsx';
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
export function InventoryTable({ items, pharmacyId = null, client, busy, canWrite, onSave, onSettingsUpdated }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('todos');
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState(null);
  const [review, setReview] = useState(null);

  const healthChart = useMemo(() => mapInventoryHealth(items, lowStockLimit), [items]);
  const matches = items.filter(item => {
    const hay = plain(`${item.nombre} ${item.laboratorio ?? ''} ${item.marca ?? ''}`);
    return hay.includes(plain(query.trim())) && filters[filter].match(item);
  });
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = matches.slice(current * pageSize, (current + 1) * pageSize);

  const columns = [
    {
      key: 'producto',
      label: 'Producto',
      render: item => (
        <div className="inv-product-cell">
          <DosageFormIllustration form={item.formaFarmaceutica} size={34} className="inv-product-cell__art" />
          <div>
            <strong>{productName(item.nombre)}</strong>
            {item.porCompletar && <> <StatusBadge tone="warning" className="status-badge">Por completar</StatusBadge></>}
            {(item.marca || item.laboratorio) && (
              <div className="inv-product-cell__meta">{[item.marca, item.laboratorio].filter(Boolean).join(' · ')}</div>
            )}
          </div>
        </div>
      ),
    },
    { key: 'concentracion', label: 'Concentración', render: item => item.concentracion || '—' },
    { key: 'presentacion', label: 'Presentación', render: item => item.presentacion || '—' },
    {
      key: 'precio',
      label: 'Precio',
      render: item => (
        <div className="inv-price-cell">
          <strong>S/ {Number(item.precioReferencial).toFixed(2)}</strong>
          {item.precioFraccion !== null && item.precioFraccion !== undefined && (
            <small>{item.etiquetas?.fraccion ?? 'Fracción'} x{item.unidadesPorFraccion}: S/ {Number(item.precioFraccion).toFixed(2)}</small>
          )}
          {item.precioUnidad !== null && item.precioUnidad !== undefined && (
            <small>
              {item.etiquetas?.unidad ?? 'Unidad'}: S/ {Number(item.precioUnidad).toFixed(2)}
              {item.unidadPublicada === false && (
                <> <StatusBadge tone="warning" className="status-badge">Bajo mínimo (no publicada)</StatusBadge></>
              )}
            </small>
          )}
        </div>
      ),
    },
    { key: 'fisico', label: 'Físico', render: item => item.stockFisicoTexto ?? item.cantidadFisica },
    { key: 'comprometido', label: 'Comprometido', render: item => item.stockComprometidoTexto ?? item.cantidadComprometida },
    {
      key: 'disponible',
      label: 'Disponible',
      render: item => {
        const badge = stockTone(item);
        return (
          <div className="inv-stock-cell">
            <span>{item.stockDisponibleTexto ?? available(item)}</span>
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
          </div>
        );
      },
    },
    { key: 'revision', label: 'Última revisión', render: item => dateTime(item.ultimaRevision) },
    {
      key: 'detalle',
      label: 'Detalle',
      render: item => (
        <button
          type="button"
          className="secondary-button"
          aria-expanded={detail === item.id}
          aria-label={`Ver ${productName(item.nombre)} ${item.concentracion}`}
          onClick={() => setDetail(open => (open === item.id ? null : item.id))}
        >
          {detail === item.id ? 'Cerrar' : 'Ver'}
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
            isExpanded={item => detail === item.id}
            renderDetail={item => (
              <div className="inv-detail-panel">
                <dl className="detail-grid">
                  <div><dt>Producto</dt><dd>{productName(item.nombre)}, {item.concentracion}, {item.presentacion}</dd></div>
                  {item.formaFarmaceutica && (
                    <div><dt>Forma farmacéutica</dt><dd>{DOSAGE_FORM_LABELS[item.formaFarmaceutica] ?? item.formaFarmaceutica}</dd></div>
                  )}
                  {item.laboratorio && <div><dt>Laboratorio</dt><dd>{item.laboratorio}</dd></div>}
                  {item.marca && <div><dt>Marca</dt><dd>{item.marca}</dd></div>}
                  <div><dt>Condición de venta</dt><dd>{item.clasificacion}</dd></div>
                  {item.porCompletar && (
                    <div><dt>Estado en búsqueda</dt><dd>Por completar (sin principio activo; no aparece en búsqueda pública hasta completarlo)</dd></div>
                  )}
                  <div>
                    <dt>Disponible para reservar</dt>
                    <dd>{item.stockDisponibleTexto ?? available(item)} ({item.stockFisicoTexto ?? `${item.cantidadFisica} físicas`} menos {item.stockComprometidoTexto ?? `${item.cantidadComprometida} comprometidas`})</dd>
                  </div>
                  {item.unidadesPorEnvase > 1 && <div><dt>Unidades por envase</dt><dd>{item.unidadesPorEnvase}</dd></div>}
                  <div><dt>Última revisión</dt><dd>{dateTime(item.ultimaRevision)}</dd></div>
                </dl>
                {canWrite && (
                  <div className="card-actions">
                    <button type="button" className="secondary-button" onClick={() => setReview({ product: item })}>
                      Actualizar precio o stock
                    </button>
                  </div>
                )}
              </div>
            )}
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
    </section>
  );
}
