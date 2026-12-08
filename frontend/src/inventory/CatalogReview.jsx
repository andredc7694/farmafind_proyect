import React, { useCallback, useEffect, useState } from 'react';
import {
  createCatalogProposalsClient, DOSAGE_FORM_LABELS, DOSAGE_FORM_OPTIONS,
  PROPOSAL_STATE_LABELS, PROPOSAL_WARNING_LABELS,
} from './catalog-proposals-client.js';
import { Pager, dateTime, productName } from './format.jsx';
import { AdminImportsPanel } from './AdminImportsPanel.jsx';

const defaultClient = createCatalogProposalsClient();
const PAGE_SIZE = 50;

/**
 * F02.2 (T016, T024): /admin/catalogo/propuestas — revisión por lotes con muestra obligatoria, filtros
 * (farmacia, laboratorio, forma, aviso, texto), contadores y guía de segundo factor en /mi-perfil.
 */
export function CatalogReview({ client = defaultClient }) {
  const [access, setAccess] = useState('loading');
  const [activeTab, setActiveTab] = useState('propuestas');
  const [filters, setFilters] = useState({ farmaciaId: '', laboratorio: '', forma: '', aviso: '', q: '', estado: 'PROPUESTA' });
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [review, setReview] = useState(null); // { revisionId, total, expiresAt, muestra }
  const [rejectMode, setRejectMode] = useState(null); // { ids: string[], label: string }
  const [rejectReason, setRejectReason] = useState('');
  const [linkTarget, setLinkTarget] = useState({}); // proposalId -> medicamentoId
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);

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
      <section className="surface-card" role="status">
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
      <p role="alert">No tienes permiso para revisar propuestas de catálogo.</p>
    </main>;
  }

  const rows = data?.propuestas ?? [];
  const counts = data?.conteos ?? { pendientes: 0, decididasHoy: 0, quedan: 0, porFarmacia: [], laboratorios: [], formas: [] };
  const selectableOnPage = rows.filter(r => r.estado === 'PROPUESTA' && !r.aviso).map(r => r.id);
  const selectableAll = data?.seleccionablesIds ?? [];
  const totalPages = Math.max(1, data?.paginacion?.totalPaginas ?? 1);

  const toggleOne = id => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else if (next.size < 1000) next.add(id);
    return next;
  });
  const selectPage = () => setSelected(new Set(selectableOnPage));
  const selectFiltered = () => setSelected(new Set(selectableAll.slice(0, 1000)));
  const clearSelection = () => { setSelected(new Set()); setReview(null); };

  const setFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(0);
    setSelected(new Set());
    setReview(null);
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
  const allHaveSuggestion = Boolean(review && batchIds.length > 0 && rows.filter(r => selected.has(r.id)).every(r => r.medicamentoSugeridoId));

  return <main className="page-stack catalog-review" aria-labelledby="catalog-review-title">
    <header>
      <h1 id="catalog-review-title">Revisar propuestas de catálogo</h1>
      <p>Aprueba, rechaza o vincula productos nuevos propuestos por farmacias y supervisa las importaciones directas. Nunca se muestran precios, stock ni archivos privados.</p>
      <div role="group" aria-label="Secciones de catálogo administrativo" className="action-row">
        <button type="button" aria-pressed={activeTab === 'propuestas'} onClick={() => setActiveTab('propuestas')}>
          Propuestas históricas
        </button>
        <button type="button" aria-pressed={activeTab === 'importaciones'} onClick={() => setActiveTab('importaciones')}>
          Importaciones de farmacias
        </button>
      </div>
    </header>

    {activeTab === 'importaciones' ? <AdminImportsPanel client={client} /> : <>

    <section className="summary-strip" aria-label="Resumen de revisión">
      <div className="surface-card"><strong>{counts.pendientes}</strong><span>Pendientes</span></div>
      <div className="surface-card"><strong>{counts.decididasHoy}</strong><span>Decididas hoy</span></div>
      <div className="surface-card"><strong>Quedan {counts.quedan}</strong><span>Por revisar</span></div>
    </section>

    {counts.porFarmacia.length > 0 && <div className="pharmacy-chips" role="group" aria-label="Filtrar por farmacia">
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

    {error && <p role="alert">{error}</p>}
    {summary && <div role="status" className="surface-card">
      <strong>Decisión aplicada:</strong> {summary.aprobadas} aprobadas · {summary.rechazadas} rechazadas · {summary.vinculadas} vinculadas · {summary.automaticas} vinculadas solas en otras farmacias (D-09).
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
          onClick={() => setRejectMode({ ids: [...selected], label: `${selected.size} propuestas seleccionadas` })}>
          Rechazar selección
        </button>
      </div>
    </section>}

    {review && <section className="surface-card sample-review" aria-labelledby="sample-title">
      <h2 id="sample-title">Muestra aleatoria de la selección ({review.muestra.length} de {review.total})</h2>
      <p>Revisa cada ficha de la muestra elegida al azar por el servidor. Al marcar todas como <strong>Correcta</strong> se habilita la aprobación del lote (vence {dateTime(review.expiresAt)}).</p>
      {sampleHasError && <p role="alert">Marcaste al menos una ficha como incorrecta: la aprobación del lote queda bloqueada. Revisa la ficha y decide individualmente o corrige la selección.</p>}
      <ul className="sample-list">{review.muestra.map(item => <li key={item.id} className="surface-card sample-card">
        <p><strong>{productName(item.nombre)}</strong> · {item.concentracion} · {item.presentacion}</p>
        <p>Principio activo: {productName(item.principioActivo)} · Forma: {DOSAGE_FORM_LABELS[item.formaFarmaceutica] ?? 'Sin forma'} · Condición: {item.clasificacion}</p>
        <p>Laboratorio: <strong>{item.laboratorio || 'Sin laboratorio'}</strong> · Marca: <strong>{item.marca || 'Genérico'}</strong> · Farmacia: {item.farmaciaNombre}</p>
        <div className="action-row">
          <button type="button" aria-pressed={item.resultado === 'CORRECTA'} disabled={busy}
            onClick={() => void markItem(item.id, 'CORRECTA')}>Correcta</button>
          <button type="button" className="secondary-button" aria-pressed={item.resultado === 'INCORRECTA'} disabled={busy}
            onClick={() => void markItem(item.id, 'INCORRECTA')}>Incorrecta</button>
          <span>Estado: {item.resultado}</span>
        </div>
      </li>)}</ul>
      <div className="action-row">
        <button type="button" disabled={busy || !sampleComplete}
          onClick={() => void runDecision({ propuestaIds: batchIds, accion: 'APROBAR', revisionId: review.revisionId })}>
          Aprobar selección ({batchIds.length})
        </button>
        {allHaveSuggestion && <button type="button" className="secondary-button" disabled={busy || !sampleComplete}
          onClick={() => void runDecision({ propuestaIds: batchIds, accion: 'VINCULAR', revisionId: review.revisionId })}>
          Vincular a sugeridos ({batchIds.length})
        </button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setReview(null)}>Cancelar muestra</button>
      </div>
    </section>}

    {rejectMode && <section className="surface-card" aria-labelledby="reject-title">
      <h2 id="reject-title">Rechazar {rejectMode.label}</h2>
      <label htmlFor="catalog-reject-reason">Motivo del rechazo (8 a 500 caracteres)</label>
      <textarea id="catalog-reject-reason" rows={3} minLength={8} maxLength={500} value={rejectReason}
        onChange={e => setRejectReason(e.target.value)} placeholder="Indica claramente qué dato debe corregir la farmacia…" />
      <div className="action-row">
        <button type="button" disabled={busy || rejectReason.trim().length < 8}
          onClick={() => void runDecision({ propuestaIds: rejectMode.ids, accion: 'RECHAZAR', motivo: rejectReason.trim() })}>
          Confirmar rechazo
        </button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setRejectMode(null)}>Cancelar</button>
      </div>
    </section>}

    {!data ? <p role="status">Cargando propuestas…</p> : rows.length === 0 ? <p role="status">No hay propuestas con los filtros actuales.</p> : <>
      <div className="table-scroll"><table className="data-table">
        <caption>Propuestas de productos nuevos</caption>
        <thead>
          <tr><th>Sel.</th><th>Producto</th><th>Principio activo</th><th>Forma</th><th>Laboratorio</th><th>Marca</th><th>Farmacia</th><th>Aviso / Estado</th><th>Acciones</th></tr>
        </thead>
        <tbody>{rows.map(item => <tr key={item.id}>
          <td>
            {item.estado === 'PROPUESTA' && !item.aviso
              ? <input type="checkbox" aria-label={`Seleccionar ${item.nombre}`} checked={selected.has(item.id)} onChange={() => toggleOne(item.id)} />
              : <span aria-label="Decisión individual">—</span>}
          </td>
          <td><strong>{productName(item.nombre)}</strong><br /><small>{item.concentracion} · {item.presentacion} · {item.clasificacion}</small></td>
          <td>{productName(item.principioActivo)}</td>
          <td>{DOSAGE_FORM_LABELS[item.formaFarmaceutica] ?? 'Sin forma'}</td>
          <td>{item.laboratorio || 'Sin laboratorio'}</td>
          <td>{item.marca || 'Genérico'}</td>
          <td>{item.farmaciaNombre ?? '—'}</td>
          <td>
            {item.aviso ? <strong>{PROPOSAL_WARNING_LABELS[item.aviso] ?? item.aviso} (una a una)</strong> : (PROPOSAL_STATE_LABELS[item.estado] ?? item.estado)}
            {item.motivo && <><br /><small>{item.motivo}</small></>}
          </td>
          <td>
            {item.estado === 'PROPUESTA' ? <div className="action-row">
              <button type="button" disabled={busy} onClick={() => void runDecision({ propuestaIds: [item.id], accion: 'APROBAR' })}>Aprobar</button>
              <button type="button" className="secondary-button" disabled={busy}
                onClick={() => setRejectMode({ ids: [item.id], label: productName(item.nombre) })}>Rechazar</button>
              <details>
                <summary>Ya existe</summary>
                <input type="text" aria-label={`ID medicamento para vincular ${item.nombre}`} placeholder="UUID del producto"
                  value={linkTarget[item.id] ?? item.medicamentoSugeridoId ?? ''}
                  onChange={e => setLinkTarget(prev => ({ ...prev, [item.id]: e.target.value }))} />
                <button type="button" className="secondary-button" disabled={busy || !(linkTarget[item.id] ?? item.medicamentoSugeridoId ?? '').trim()}
                  onClick={() => void runDecision({ propuestaIds: [item.id], accion: 'VINCULAR', medicamentoId: (linkTarget[item.id] ?? item.medicamentoSugeridoId).trim() })}>
                  Vincular
                </button>
              </details>
            </div> : '—'}
          </td>
        </tr>)}</tbody>
      </table></div>
      <Pager label="Páginas de revisión de catálogo" page={page} pages={totalPages} onPage={setPage} />
    </>}
    </>}
  </main>;
}
