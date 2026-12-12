import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Send } from 'lucide-react';
import {
  createCatalogProposalsClient, DOSAGE_FORM_LABELS, PROPOSAL_STATE_LABELS, PROPOSAL_WARNING_LABELS,
} from './catalog-proposals-client.js';
import { Pager, dateTime, productName } from './format.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { EmptyState, StatusNotice } from '../design/Primitives.jsx';
import { SkeletonTable } from '../design/Skeleton.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapOwnProposals } from '../design/charts/chart-mappers.js';

const defaultClient = createCatalogProposalsClient();
const PAGE_SIZE = 50;

/** F02.2 / Spec 037 (Fase 4 · T030): «Mis propuestas» con gráfico G-06b, ResponsiveTable y chips semánticos. */
export function MyProposals({ pharmacyId, client = defaultClient }) {
  const [estado, setEstado] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await client.listOwn(pharmacyId, { estado, q: q.trim(), pagina: page + 1, tamano: PAGE_SIZE });
      setData(res);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar tus propuestas.');
    } finally {
      setLoading(false);
    }
  }, [client, pharmacyId, estado, q, page]);

  useEffect(() => { void load(); }, [load]);

  const counts = data?.conteos ?? { total: 0, propuestas: 0, aprobadas: 0, rechazadas: 0, yaExisten: 0, automaticas: 0 };
  const rows = data?.propuestas ?? [];
  const totalPages = Math.max(1, data?.paginacion?.totalPaginas ?? 1);
  const chart = useMemo(() => mapOwnProposals(counts), [counts]);

  const columns = [
    {
      key: 'producto',
      label: 'Producto',
      render: item => (
        <div>
          <strong>{productName(item.nombre)}</strong>
          <div className="inv-product-cell__meta">{item.concentracion} · {item.presentacion}</div>
        </div>
      ),
    },
    { key: 'principioActivo', label: 'Principio activo', render: item => productName(item.principioActivo) },
    { key: 'forma', label: 'Forma', render: item => DOSAGE_FORM_LABELS[item.formaFarmaceutica] ?? 'Sin forma' },
    { key: 'laboratorio', label: 'Laboratorio', render: item => item.laboratorio || 'Sin laboratorio' },
    { key: 'marca', label: 'Marca', render: item => item.marca || 'Genérico' },
    {
      key: 'estado',
      label: 'Estado',
      render: item => (
        <div className="inv-stock-cell">
          <StatusBadge status={item.estado}>{PROPOSAL_STATE_LABELS[item.estado] ?? item.estado}</StatusBadge>
          {item.automatica && <small>(vinculada sola)</small>}
        </div>
      ),
    },
    {
      key: 'detalle',
      label: 'Detalle',
      render: item => (item.motivo
        ? item.motivo
        : item.aviso
          ? (PROPOSAL_WARNING_LABELS[item.aviso] ?? item.aviso)
          : item.medicamentoId ? 'Listo para reimportar' : 'En cola de revisión'),
    },
    { key: 'fecha', label: 'Fecha', render: item => dateTime(item.decididoAt || item.createdAt) },
  ];

  return (
    <section aria-labelledby="my-proposals-title" className="page-stack">
      <div className="panel-section-head">
        <div className="section-title-row">
          <Send size={20} strokeWidth={2} aria-hidden="true" />
          <h3 id="my-proposals-title">Mis propuestas de catálogo</h3>
        </div>
        <button type="button" className="secondary-button" onClick={() => void load()}>
          <RefreshCw size={16} strokeWidth={2} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      <p className="field-hint" role="status">
        Total: <strong>{counts.total}</strong> · Pendientes: <strong>{counts.propuestas}</strong> · Aprobadas: <strong>{counts.aprobadas}</strong> · Ya existen: <strong>{counts.yaExisten}</strong> (automáticas: {counts.automaticas}) · Rechazadas: <strong>{counts.rechazadas}</strong>.
      </p>

      {counts.total > 0 && (
        <LazyChartCanvas
          type="doughnut"
          height={210}
          title="Estado de mis propuestas"
          subtitle="Distribución acumulada de tus propuestas enviadas al catálogo"
          labels={chart.labels}
          datasets={chart.datasets}
          centerLabel={{ value: chart.total, label: 'Propuestas' }}
        />
      )}

      <div className="surface-card panel-filter-card filter-bar">
        <div role="group" aria-label="Filtrar por estado" className="panel-pill-group">
          {[['', 'Todas'], ['PROPUESTA', 'Pendientes'], ['APROBADA', 'Aprobadas'], ['YA_EXISTE', 'Ya existen'], ['RECHAZADA', 'Rechazadas']].map(([val, label]) => (
            <button
              key={val || 'all'}
              type="button"
              className="secondary-button"
              aria-pressed={estado === val}
              onClick={() => { setEstado(val); setPage(0); }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="form-field">
          <label htmlFor="my-proposals-search">
            <Search size={15} strokeWidth={2} aria-hidden="true" /> Buscar producto, laboratorio o marca
          </label>
          <input
            id="my-proposals-search"
            type="search"
            value={q}
            onChange={e => { setQ(e.target.value); setPage(0); }}
            placeholder="Ej. paracetamol, Genfar, Panadol"
          />
        </div>
      </div>

      {loading && <SkeletonTable rows={4} cols={5} label="Cargando propuestas…" />}
      {error && <StatusNotice kind="error">{error}</StatusNotice>}
      {!loading && !error && rows.length === 0 && (
        <div role="status">
          <EmptyState title="No hay propuestas que coincidan con este filtro.">
            Cuando propongas productos nuevos desde una importación aparecerán aquí.
          </EmptyState>
        </div>
      )}
      {!loading && !error && rows.length > 0 && (
        <>
          <ResponsiveTable
            caption="Propuestas enviadas por esta farmacia"
            columns={columns}
            rows={rows}
            rowKey={item => item.id}
          />
          <Pager label="Páginas de mis propuestas" page={page} pages={totalPages} onPage={setPage} />
        </>
      )}
    </section>
  );
}
