import React, { useCallback, useEffect, useState } from 'react';
import { createPlatformLocationClient } from './my-pharmacy-clients.js';
import { distanceMessage, distanceWarning } from './distance-check.js';
import { ConfirmDialog } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { dateTime } from '../inventory/format.jsx';

const defaultClient = createPlatformLocationClient();
const FILTERS = [['PENDIENTE', 'Pendientes'], ['APROBADA', 'Aprobadas'], ['RECHAZADA', 'Rechazadas'], ['REEMPLAZADA', 'Reemplazadas']];
const DECISION_LABEL = { APROBADA: 'Aprobada', RECHAZADA: 'Rechazada', REEMPLAZADA: 'Reemplazada', PENDIENTE: 'Pendiente' };
const EMPTY_LABEL = { APROBADA: 'aprobadas', RECHAZADA: 'rechazadas', REEMPLAZADA: 'reemplazadas' };
/** F07.2 (FR-008, FR-009): mismo aviso de distancia que ve el dueño; solo alerta, no impide decidir. */
function DistanceNotice({ city, latitude, longitude }) {
  const warning = distanceWarning(city, { latitude: Number(latitude), longitude: Number(longitude) });
  return warning ? <p className="state-badge state-pending distance-warning" role="status">{distanceMessage(warning)}</p> : null;
}
const when = value => (value ? dateTime(value) : '—');
const coords = (lat, lng) => `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;

/** Formulario de decisión ordenado (F071-FR-018): etiquetas encima y casilla en su propia línea. */
function DecisionForm({ item, busy, onDecide }) {
  const id = item.propuestaId;
  return <form className="stacked-form decision-form" onSubmit={event => { event.preventDefault(); onDecide(item, event.currentTarget); }}>
    <div className="form-field">
      <label htmlFor={`decision-${id}`}>Decisión</label>
      <select id={`decision-${id}`} name="decision" defaultValue="APROBAR">
        <option value="APROBAR">Aprobar y publicar</option><option value="RECHAZAR">Rechazar</option></select>
    </div>
    <label className="check-field" htmlFor={`evidence-${id}`}>
      <input id={`evidence-${id}`} type="checkbox" name="evidencia" /> Comprobé la dirección y el punto</label>
    <div className="form-field">
      <label htmlFor={`reason-${id}`}>Motivo</label>
      <input id={`reason-${id}`} name="motivo" required maxLength={500} placeholder="Ej.: la dirección coincide con la fachada" />
    </div>
    <button type="submit" disabled={busy}>Registrar decisión</button>
  </form>;
}

/**
 * F071-FR-005/017: el administrador de plataforma revisa ubicaciones y consulta el historial con solo
 * datos de ubicación. El servidor decide qué ve (nunca su propia farmacia) y rechaza autoaprobaciones.
 */
export function LocationReview({ client = defaultClient }) {
  const [filter, setFilter] = useState('PENDIENTE');
  const [page, setPage] = useState(1);
  const [state, setState] = useState('loading');
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState(null);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingRejection, setPendingRejection] = useState(null);
  const fail = error => setState(error?.status === 403 ? 'denied' : error?.status === 401 ? 'anonymous' : 'error');
  const load = useCallback(({ keepVisible = false } = {}) => {
    if (!keepVisible) setState('loading');
    if (filter === 'PENDIENTE') client.list().then(list => { setItems(list); setState('ready'); }).catch(fail);
    else client.history(filter, page).then(value => { setHistory(value); setState('ready'); }).catch(fail);
  }, [client, filter, page]);
  useEffect(() => { load(); }, [load]);
  function prepareDecision(item, form) {
    const data = new FormData(form);
    const decision = String(data.get('decision'));
    const input={ decision, version:item.version, evidenciaConfirmada:data.get('evidencia') === 'on', motivo:String(data.get('motivo')).trim() };
    if(decision === 'RECHAZAR') setPendingRejection({item,input});
    else void decide(item,input);
  }
  async function decide(item, input) {
    const {decision}=input;
    setBusy(true); setMessage(''); setFailed(false);
    try {
      await client.decide(item.propuestaId, input);
      setMessage(decision === 'APROBAR' ? `Ubicación de ${item.farmaciaNombre} verificada y publicada.` : `Propuesta de ${item.farmaciaNombre} rechazada.`);
      load({ keepVisible: true });
    } catch (error) { setFailed(true); setMessage(error.message); } finally { setBusy(false); }
  }
  const pages = history ? Math.max(1, Math.ceil(history.total / history.porPagina)) : 1;
  return <main className="page-stack location-review">
    <h1>Revisar ubicaciones</h1>
    <p className="notice">Solo ves datos públicos de ubicación. No puedes revisar farmacias de las que formas parte.</p>
    <div role="group" aria-label="Filtrar propuestas" className="review-filter">
      {FILTERS.map(([value, label]) => <button type="button" key={value} aria-pressed={filter === value}
        onClick={() => { setFilter(value); setPage(1); setMessage(''); }}>{label}</button>)}
    </div>
    {state === 'loading' && <><SkeletonCard lines={4} /><p role="status" className="visually-hidden">Cargando…</p></>}
    {state === 'anonymous' && <p role="status">Inicia sesión para revisar ubicaciones. <a href="/identity">Entrar</a></p>}
    {state === 'denied' && <p role="alert">No tienes permiso para revisar ubicaciones.</p>}
    {state === 'error' && <p role="alert">No se pudo cargar la información.</p>}
    {message && <p className={failed ? 'notice-error' : 'notice-ok'} role={failed ? 'alert' : 'status'}>{message}</p>}
    {state === 'ready' && filter === 'PENDIENTE' && (items.length === 0 ? <p>No hay ubicaciones pendientes de revisión.</p>
      : <ul className="offer-grid">{items.map(item => <li key={item.propuestaId} className="surface-card">
        <h2>{item.farmaciaNombre}</h2>
        <p>{item.direccionPublicable}, {item.ciudad}</p>
        <p>Coordenadas: {coords(item.latitud, item.longitud)}</p>
        <p>Fuente: {item.fuente}{item.evidenciaReferencia ? ` · Referencia: ${item.evidenciaReferencia}` : ''}</p>
        <p>Enviada el {when(item.propuestaAt)}</p>
        <DistanceNotice city={item.ciudad} latitude={item.latitud} longitude={item.longitud} />
        <DecisionForm item={item} busy={busy} onDecide={prepareDecision} />
      </li>)}</ul>)}
    {state === 'ready' && filter !== 'PENDIENTE' && history && (history.filas.length === 0
      ? <p>No hay propuestas {EMPTY_LABEL[filter] ?? ''}.</p>
      : <>
        <ul className="offer-grid history-list">{history.filas.map(row => <li key={row.propuestaId} className="surface-card">
          <h2>{row.farmaciaNombre}</h2>
          <DistanceNotice city={row.ciudad} latitude={row.latitud} longitude={row.longitud} />
          <dl className="history-facts">
            <dt>Dirección</dt><dd>{row.direccion}, {row.ciudad}</dd>
            <dt>Coordenadas</dt><dd>{coords(row.latitud, row.longitud)}</dd>
            <dt>Decisión</dt><dd>{DECISION_LABEL[row.decision] ?? row.decision}</dd>
            <dt>Motivo</dt><dd>{row.motivo ?? '—'}</dd>
            <dt>Enviada</dt><dd>{when(row.enviadaAt)}</dd>
            <dt>{row.decision === 'REEMPLAZADA' ? 'Reemplazada' : 'Decidida'}</dt><dd>{when(row.decididaAt)}</dd>
            <dt>Decidió</dt><dd>{row.decididoPor ?? '—'}</dd>
          </dl>
        </li>)}</ul>
        <nav aria-label="Páginas del historial" className="result-pagination">
          <button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Anterior</button>
          <span>Página {page} de {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(value => value + 1)}>Siguiente</button>
        </nav>
      </>)}
    <ConfirmDialog open={Boolean(pendingRejection)} title="Rechazar propuesta" variant="danger"
      description="La propuesta de ubicación será rechazada." confirmLabel="Confirmar rechazo" busy={busy}
      onCancel={()=>setPendingRejection(null)} onConfirm={()=>{const pending=pendingRejection;setPendingRejection(null);if(pending)void decide(pending.item,pending.input);}} />
  </main>;
}
