import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  createCatalogProposalsClient, DOSAGE_FORM_LABELS, DOSAGE_FORM_OPTIONS,
  PROPOSAL_STATE_LABELS, PROPOSAL_WARNING_LABELS,
} from './catalog-proposals-client.js';
import { Pager, dateTime, productName } from './format.jsx';
import { AdminImportsPanel } from './AdminImportsPanel.jsx';
import { ConfirmDialog } from '../design/Primitives.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { Tabs } from '../design/Tabs.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapCatalogProposalsByPharmacy } from '../design/charts/chart-mappers.js';

const defaultClient = createCatalogProposalsClient();
const PAGE_SIZE = 50;

/**
 * F02.2 (T016, T024): /admin/catalogo/propuestas — revisión por lotes con muestra obligatoria, filtros
 * (farmacia, laboratorio, forma, aviso, texto), contadores y guía de segundo factor en /mi-perfil.
 */
export function CatalogReview({ client = defaultClient }) {
  const [access, setAccess] = useState('loading');
  const [activeTab, setActiveTab] = useState('importaciones');
  const [filters, setFilters] = useState({ farmaciaId: '', laboratorio: '', forma: '', aviso: '', q: '', estado: 'PROPUESTA' });
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [review, setReview] = useState(null); // { revisionId, total, expiresAt, muestra }
  const [rejectMode, setRejectMode] = useState(null); // { ids: string[], label: string, single: boolean }
  const [rejectReason, setRejectReason] = useState('');
  const [linkTarget, setLinkTarget] = useState({}); // proposalId -> medicamentoId
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [confirmReject, setConfirmReject] = useState(false);
  const [batchConfirm, setBatchConfirm] = useState(null); // 'APROBAR' | 'VINCULAR'

  const loadList = useCallback(async (currentFilters = filters, currentPage = page) => {
    setError('');
    try {
      const res = await client.listForReviewer({ ...currentFilters, pagina: currentPage + 1, tamano: PAGE_SIZE });
      setData(res);
    } catch (cause) {
      if (cause?.acceso === 'FALTA_SEGUNDO_FACTOR') { setAccess('FALTA_SEGUNDO_FACTOR'); return; }
      if (cause?.status === 403) { setAccess('SIN_PERMISO'); return; }
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar las propuestas.');
    }
  }, [client, filters, page]);

  useEffect(() => {
    let active = true;
    client.reviewAccess().then(res => {
      if (!active) return;
      const state = res?.estado ?? 'SIN_PERMISO';
      setAccess(state);
    }).catch(() => { if (active) setAccess('SIN_PERMISO'); });
    return () => { active = false; };
  }, [client]);

  useEffect(() => {
    if (access === 'LISTO') void loadList(filters, page);
  }, [access, filters, page, loadList]);

  if (access === 'loading') return <main className="page-stack"><p role="status">Verificando acceso de revisión…</p></main>;
  if (access === 'FALTA_SEGUNDO_FACTOR') {
    return <main className="page-stack catalog-review" aria-labelledby="catalog-review-title">
      <h1 id="catalog-review-title">Revisar propuestas de catálogo</h1>
      <section className="surface-card catalog-gate" role="status">
        <span className="catalog-gate__icon" aria-hidden="true"><ShieldCheck size={32} strokeWidth={1.8} /></span>
        <h2>Segundo factor requerido</h2>
        <p>Tu cuenta tiene permiso de revisor de catálogo, pero esta sesión aún no verificó el segundo factor.</p>
        <p>Activa el segundo factor en <strong>Mi perfil → Seguridad</strong> y vuelve aquí.</p>
        <p><a className="button-link" href="/mi-perfil">Activa el segundo factor en Mi perfil → Seguridad</a></p>
      </section>
    </main>;
  }
  if (access !== 'LISTO') {
    return <main className="page-stack catalog-review" aria-labelledby="catalog-review-title">
      <h1 id="catalog-review-title">Revisar propuestas de catálogo</h1>
      <p className="notice-error" role="alert">No tienes permiso para revisar propuestas de catálogo.</p>
    </main>;
  }

  const rows = data?.propuestas ?? [];
  const counts = data?.conteos ?? { pendientes: 0, decididasHoy: 0, quedan: 0, porFarmacia: [], laboratorios: [], formas: [] };
  const selectableOnPage = rows.filter(r => r.estado === 'PROPUESTA' && !r.aviso).map(r => r.id);
  const selectableAll = data?.seleccionablesIds ?? [];
  const totalPages = Math.max(1, data?.paginacion?.totalPaginas ?? 1);

  // Una muestra o un rechazo por lote valen solo para la selección con la que se abrieron.
  const dropBatchState = () => {
    setReview(null);
    setRejectMode(prev => (prev && !prev.single ? null : prev));
  };
  const toggleOne = id => {
    dropBatchState();
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else if (next.size < 1000) next.add(id);
      return next;
    });
  };
  const selectPage = () => { dropBatchState(); setSelected(new Set(selectableOnPage)); };
  const selectFiltered = () => { dropBatchState(); setSelected(new Set(selectableAll.slice(0, 1000))); };
  const clearSelection = () => { dropBatchState(); setSelected(new Set()); };

  const openDetail = id => {
    setDetailId(id);
    setRejectMode(null);
    setRejectReason('');
  };
  const closeDetail = () => {
    setDetailId(null);
    setRejectMode(prev => (prev?.single ? null : prev));
  };

  const setFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(0);
    setSelected(new Set());
    dropBatchState();
    closeDetail();
  };

  async function openBatchReview() {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBusy(true); setError(''); setSummary(null);
    try {
      const rev = await client.startReview(ids);
      setReview(rev);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo abrir la revisión de muestra.');
    } finally { setBusy(false); }
  }

  async function markItem(propuestaId, resultado) {
    if (!review) return;
    setBusy(true); setError('');
    try {
      await client.markSample(review.revisionId, propuestaId, resultado);
      setReview(prev => prev ? {
        ...prev,
        muestra: prev.muestra.map(m => m.id === propuestaId ? { ...m, resultado } : m),
      } : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo registrar la valoración.');
    } finally { setBusy(false); }
  }

  async function runDecision(payload) {
    setBusy(true); setError(''); setSummary(null);
    try {
      const res = await client.decide(payload);
      setSummary(res);
      setSelected(new Set());
      setReview(null);
      setRejectMode(null);
      setRejectReason('');
      await loadList(filters, page);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo aplicar la decisión.');
    } finally { setBusy(false); }
  }

  const sampleComplete = Boolean(review && review.muestra.length > 0 && review.muestra.every(m => m.resultado === 'CORRECTA'));
  const sampleHasError = Boolean(review && review.muestra.some(m => m.resultado === 'INCORRECTA'));
  const batchIds = [...selected];
  // Cada seleccionada debe estar a la vista con sugerido: si alguna es de otra página, no se ofrece vincular.
  const allHaveSuggestion = Boolean(review && batchIds.length > 0
    && batchIds.every(id => rows.find(r => r.id === id)?.medicamentoSugeridoId));

  const detail = rows.find(r => r.id === detailId) ?? null;
  const byPharmacy = mapCatalogProposalsByPharmacy(counts.porFarmacia);
  const linkValue = detail ? (linkTarget[detail.id] ?? detail.medicamentoSugeridoId ?? '') : '';

  const stateChip = item => item.aviso
    ? <StatusBadge status="AVISO">{PROPOSAL_WARNING_LABELS[item.aviso] ?? item.aviso} (una a una)</StatusBadge>
    : <StatusBadge status={item.estado}>{PROPOSAL_STATE_LABELS[item.estado] ?? item.estado}</StatusBadge>;

  const rejectForm = rejectMode && <div className="catalog-reject">
    <h3 id="reject-title">Rechazar {rejectMode.label}</h3>
    <label htmlFor="catalog-reject-reason">Motivo del rechazo (8 a 500 caracteres)</label>
    <textarea id="catalog-reject-reason" rows={3} minLength={8} maxLength={500} value={rejectReason}
      onChange={e => setRejectReason(e.target.value)} placeholder="Indica claramente qué dato debe corregir la farmacia…" />
    <div className="action-row">
      <button type="button" className="action-danger" disabled={busy || rejectReason.trim().length < 8}
        onClick={() => setConfirmReject(true)}>
        Confirmar rechazo
      </button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => setRejectMode(null)}>Cancelar</button>
    </div>
  </div>;

  const columns = [
    { key: 'sel', label: 'Sel.', render: item => item.estado === 'PROPUESTA' && !item.aviso
      ? <label className="catalog-check"><input type="checkbox" aria-label={`Seleccionar ${item.nombre}`} checked={selected.has(item.id)} onChange={() => toggleOne(item.id)} /></label>
      : <span aria-label="Decisión individual">—</span> },
    { key: 'producto', label: 'Producto', render: item => <span className="catalog-cell">
      <strong>{productName(item.nombre)}</strong>
      <small>{item.concentracion} · {item.presentacion}</small>
      <small>{item.laboratorio || 'Sin laboratorio'} · {item.marca || 'Genérico'}</small>
    </span> },
    { key: 'farmacia', label: 'Farmacia', render: item => item.farmaciaNombre ?? '—' },
    { key: 'estado', label: 'Aviso / Estado', render: stateChip },
    { key: 'detalle', label: 'Detalle', render: item => <button type="button" className="secondary-button"
      aria-label={`Ver detalle de ${productName(item.nombre)}`} aria-pressed={item.id === detailId}
      onClick={() => openDetail(item.id)}>Ver detalle</button> },
  ];

  return <main className="page-stack review-page catalog-review" aria-labelledby="catalog-review-title">
    <header className="page-intro">
      <h1 id="catalog-review-title">Revisar propuestas de catálogo</h1>
      <p>Aprueba, rechaza o vincula productos nuevos propuestos por farmacias y supervisa las importaciones directas. Nunca se muestran precios, stock ni archivos privados.</p>
    </header>

    <Tabs ariaLabel="Secciones de catálogo administrativo" activeId={activeTab} onChange={setActiveTab}
      tabs={[{ id: 'importaciones', label: 'Importaciones' }, { id: 'propuestas', label: 'Propuestas históricas' }]} />

    {activeTab === 'importaciones' ? <AdminImportsPanel client={client} /> : <>

    <section className="summary-strip" aria-label="Resumen de revisión">
      <div className="surface-card"><strong>{counts.pendientes}</strong><span>Pendientes</span></div>
      <div className="surface-card"><strong>{counts.decididasHoy}</strong><span>Decididas hoy</span></div>
      <div className="surface-card"><strong>Quedan {counts.quedan}</strong><span>Por revisar</span></div>
    </section>

    {data && <LazyChartCanvas type="bar" horizontal title="Pendientes por farmacia" subtitle="Hasta 8 farmacias con más propuestas pendientes"
      labels={byPharmacy.labels} datasets={byPharmacy.datasets} height={Math.max(160, byPharmacy.labels.length * 44)}
      emptyText="No hay propuestas pendientes." />}

    {counts.porFarmacia.length > 0 && <div className="filter-bar" role="group" aria-label="Filtrar por farmacia">
      <button type="button" aria-pressed={filters.farmaciaId === ''} onClick={() => setFilter('farmaciaId', '')}>Todas las farmacias</button>
      {counts.porFarmacia.map(ph => <button key={ph.farmaciaId} type="button"
        aria-pressed={filters.farmaciaId === ph.farmaciaId} onClick={() => setFilter('farmaciaId', ph.farmaciaId)}>
        {ph.nombre} ({ph.pendientes})
      </button>)}
    </div>}

    <section className="surface-card filter-grid" aria-label="Filtros de propuestas">
      <label>Estado
        <select value={filters.estado} onChange={e => setFilter('estado', e.target.value)}>
          <option value="PROPUESTA">Pendientes</option>
          <option value="APROBADA">Aprobadas</option>
          <option value="YA_EXISTE">Ya existen</option>
          <option value="RECHAZADA">Rechazadas</option>
        </select>
      </label>
      <label>Laboratorio
        <select value={filters.laboratorio} onChange={e => setFilter('laboratorio', e.target.value)}>
          <option value="">Todos</option>
          <option value="__SIN__">Sin laboratorio</option>
          {counts.laboratorios.map(lab => <option key={lab} value={lab}>{lab}</option>)}
        </select>
      </label>
      <label>Forma farmacéutica
        <select value={filters.forma} onChange={e => setFilter('forma', e.target.value)}>
          <option value="">Todas</option>
          <option value="__SIN__">Sin forma</option>
          {DOSAGE_FORM_OPTIONS.filter(o => o.value).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label>Aviso
        <select value={filters.aviso} onChange={e => setFilter('aviso', e.target.value)}>
          <option value="">Todos</option>
          <option value="SIN_AVISO">Sin aviso (aptos para lote)</option>
          <option value="CON_AVISO">Con aviso (revisión una a una)</option>
          <option value="SIN_LABORATORIO">Sin laboratorio</option>
          <option value="SIN_FORMA">Sin forma</option>
          <option value="POSIBLE_DUPLICADO">Posible duplicado</option>
        </select>
      </label>
      <label>Buscar texto
        <input type="search" value={filters.q} onChange={e => setFilter('q', e.target.value)} placeholder="Nombre, principio, marca o lab" />
      </label>
    </section>

    {error && <p className="notice-error" role="alert">{error}</p>}
    {summary && <div role="status" className="notice-ok">
      <strong>Decisión aplicada:</strong> {summary.aprobadas} aprobadas · {summary.rechazadas} rechazadas · {summary.vinculadas} vinculadas · {summary.automaticas} vinculadas solas en otras farmacias.
    </div>}

    {filters.estado === 'PROPUESTA' && <section className="surface-card batch-toolbar" aria-label="Acciones por lote">
      <p><strong>{selected.size}</strong> seleccionadas (sin aviso; máx. 1000).</p>
      <div className="action-row">
        <button type="button" className="secondary-button" disabled={selectableOnPage.length === 0} onClick={selectPage}>
          Seleccionar página ({selectableOnPage.length})
        </button>
        <button type="button" className="secondary-button" disabled={selectableAll.length === 0} onClick={selectFiltered}>
          Seleccionar todo lo filtrado ({selectableAll.length})
        </button>
        {selected.size > 0 && <button type="button" className="secondary-button" onClick={clearSelection}>Limpiar selección</button>}
        <button type="button" disabled={busy || selected.size === 0} onClick={() => void openBatchReview()}>
          Revisar selección ({selected.size})
        </button>
        <button type="button" className="secondary-button" disabled={busy || selected.size === 0}
          onClick={() => { setRejectReason(''); setRejectMode({ ids: [...selected], label: `${selected.size} propuestas seleccionadas`, single: false }); }}>
          Rechazar selección
        </button>
      </div>
    </section>}

    {review && <section className="surface-card sample-review" aria-labelledby="sample-title">
      <h2 id="sample-title">Muestra aleatoria de la selección ({review.muestra.length} de {review.total})</h2>
      <p>Revisa cada ficha de la muestra elegida al azar por el servidor. Al marcar todas como <strong>Correcta</strong> se habilita la aprobación del lote (vence {dateTime(review.expiresAt)}).</p>
      {sampleHasError && <p className="notice-error" role="alert">Marcaste al menos una ficha como incorrecta: la aprobación del lote queda bloqueada. Revisa la ficha y decide individualmente o corrige la selección.</p>}
      <ul className="sample-list">{review.muestra.map(item => <li key={item.id} className="sample-card">
        <p><strong>{productName(item.nombre)}</strong> · {item.concentracion} · {item.presentacion}</p>
        <p>Principio activo: {productName(item.principioActivo)} · Forma: {DOSAGE_FORM_LABELS[item.formaFarmaceutica] ?? 'Sin forma'} · Condición: {item.clasificacion}</p>
        <p>Laboratorio: <strong>{item.laboratorio || 'Sin laboratorio'}</strong> · Marca: <strong>{item.marca || 'Genérico'}</strong> · Farmacia: {item.farmaciaNombre}</p>
        <div className="action-row">
          <button type="button" className="secondary-button sample-mark sample-mark--ok" aria-pressed={item.resultado === 'CORRECTA'} disabled={busy}
            onClick={() => void markItem(item.id, 'CORRECTA')}>Correcta</button>
          <button type="button" className="secondary-button sample-mark sample-mark--bad" aria-pressed={item.resultado === 'INCORRECTA'} disabled={busy}
            onClick={() => void markItem(item.id, 'INCORRECTA')}>Incorrecta</button>
          <StatusBadge status={item.resultado}>{{ CORRECTA: 'Correcta', INCORRECTA: 'Incorrecta' }[item.resultado] ?? 'Sin revisar'}</StatusBadge>
        </div>
      </li>)}</ul>
      <div className="action-row">
        <button type="button" disabled={busy || !sampleComplete}
          onClick={() => setBatchConfirm('APROBAR')}>
          Aprobar selección ({batchIds.length})
        </button>
        {allHaveSuggestion && <button type="button" className="secondary-button" disabled={busy || !sampleComplete}
          onClick={() => setBatchConfirm('VINCULAR')}>
          Vincular a sugeridos ({batchIds.length})
        </button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setReview(null)}>Cancelar muestra</button>
      </div>
    </section>}

    {rejectMode && !rejectMode.single && <section className="surface-card" aria-labelledby="reject-title">{rejectForm}</section>}

    {!data ? <><SkeletonCard lines={4} /><p role="status" className="visually-hidden">Cargando propuestas…</p></> : rows.length === 0 ? <p role="status">No hay propuestas con los filtros actuales.</p> : <>
      <div className={`review-layout${detail ? ' has-detail' : ''}`}>
        <section className="review-list" aria-label="Lista de propuestas">
          <ResponsiveTable caption="Propuestas de productos nuevos" rows={rows} columns={columns} />
        </section>
        {detail && <aside className="card review-detail" aria-labelledby="proposal-detail-title">
          <div className="detail-head">
            <h2 id="proposal-detail-title">{productName(detail.nombre)}</h2>
            <button type="button" className="secondary-button" onClick={closeDetail}>Cerrar</button>
          </div>
          <p>{stateChip(detail)}</p>
          <dl className="detail-grid">
            <div><dt>Principio activo</dt><dd>{productName(detail.principioActivo)}</dd></div>
            <div><dt>Concentración</dt><dd>{detail.concentracion || '—'}</dd></div>
            <div><dt>Presentación</dt><dd>{detail.presentacion || '—'}</dd></div>
            <div><dt>Forma</dt><dd>{DOSAGE_FORM_LABELS[detail.formaFarmaceutica] ?? 'Sin forma'}</dd></div>
            <div><dt>Condición</dt><dd>{detail.clasificacion}</dd></div>
            <div><dt>Laboratorio</dt><dd>{detail.laboratorio || 'Sin laboratorio'}</dd></div>
            <div><dt>Marca</dt><dd>{detail.marca || 'Genérico'}</dd></div>
            <div><dt>Farmacia</dt><dd>{detail.farmaciaNombre ?? '—'}</dd></div>
            {detail.motivo && <div><dt>Motivo</dt><dd>{detail.motivo}</dd></div>}
          </dl>
          {detail.estado === 'PROPUESTA' && <>
            <div className="action-row">
              <button type="button" disabled={busy} onClick={() => void runDecision({ propuestaIds: [detail.id], accion: 'APROBAR' })}>Aprobar</button>
              <button type="button" className="action-danger" disabled={busy}
                onClick={() => { setRejectReason(''); setRejectMode({ ids: [detail.id], label: productName(detail.nombre), single: true }); }}>Rechazar</button>
            </div>
            {rejectMode?.single && rejectMode.ids[0] === detail.id && rejectForm}
            <div className="catalog-link">
              <label htmlFor="catalog-link-id">Ya existe: ID del producto del catálogo</label>
              <input id="catalog-link-id" type="text" placeholder="UUID del producto" value={linkValue}
                onChange={e => setLinkTarget(prev => ({ ...prev, [detail.id]: e.target.value }))} />
              <button type="button" className="secondary-button" disabled={busy || !linkValue.trim()}
                onClick={() => void runDecision({ propuestaIds: [detail.id], accion: 'VINCULAR', medicamentoId: linkValue.trim() })}>
                Vincular
              </button>
            </div>
          </>}
        </aside>}
      </div>
      <Pager label="Páginas de revisión de catálogo" page={page} pages={totalPages} onPage={next => { closeDetail(); setPage(next); }} />
    </>}
    </>}
    <ConfirmDialog open={confirmReject} variant="danger" busy={busy}
      title={rejectMode?.single ? 'Rechazar ficha' : 'Rechazar lote'}
      description={rejectMode ? `Se rechazará: ${rejectMode.label}. La farmacia verá el motivo.` : ''}
      confirmLabel="Sí, rechazar"
      onCancel={() => setConfirmReject(false)}
      onConfirm={() => {
        setConfirmReject(false);
        if (rejectMode) void runDecision({ propuestaIds: rejectMode.ids, accion: 'RECHAZAR', motivo: rejectReason.trim() });
      }} />
    <ConfirmDialog open={Boolean(batchConfirm && review)} busy={busy}
      title={batchConfirm === 'VINCULAR' ? 'Vincular selección' : 'Aprobar selección'}
      description={batchConfirm === 'VINCULAR'
        ? `Se vincularán ${batchIds.length} propuestas a sus productos sugeridos.`
        : `Se aprobarán ${batchIds.length} propuestas y sus productos entrarán al catálogo.`}
      confirmLabel={batchConfirm === 'VINCULAR' ? 'Sí, vincular' : 'Sí, aprobar'}
      onCancel={() => setBatchConfirm(null)}
      onConfirm={() => {
        const accion = batchConfirm;
        setBatchConfirm(null);
        if (review) void runDecision({ propuestaIds: batchIds, accion, revisionId: review.revisionId });
      }} />
  </main>;
}
