import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  History as HistoryIcon,
  RefreshCw,
} from 'lucide-react';
import { createPoller } from './polling.js';
import { describePreference } from './preference.js';
import { formatReservationSummary } from '../shared/fractional-format.js';
import { ConfirmDialog, EmptyState, StatusNotice } from '../design/Primitives.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { Tabs } from '../design/Tabs.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapClosedReservations } from '../design/charts/chart-mappers.js';

const stateLabels = { PENDIENTE: 'Pendiente', CONFIRMADA: 'Confirmada', ENTREGADA: 'Entregada', CANCELADA: 'Cancelada', EXPIRADA: 'Expirada' };
const minutesLeft = (iso, nowMs) => Math.max(0, Math.ceil((Date.parse(iso) - nowMs) / 60000));

const closeReasonLabels = {
  FALTA_FISICA: 'Falta física',
  VENCIMIENTO: 'Venció el plazo',
  CANCELADA_POR_USUARIO: 'Cancelada por el cliente',
  FARMACIA_SUSPENDIDA: 'Farmacia suspendida',
};

/** «45 min», «2 h» o «7 h 5 min». */
export function formatRemaining(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  const hours = Math.floor(minutes / 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function QueueItem({ item, nowMs, busy, can, onAction, onRequestShortage }) {
  const expires = item.expiresAt ?? item.pickupExpiresAt ?? null;
  const remaining = expires !== null ? minutesLeft(expires, nowMs) : null;
  const overdue = expires !== null && Date.parse(expires) <= nowMs;
  const levelSummary = formatReservationSummary(item);

  return (
    <li className="surface-card reservation-item-card" data-reservation-id={item.id}>
      <div className="panel-card-head">
        <div className="panel-card-head__left">
          <StatusBadge status={item.state}>{item.state}</StatusBadge>
          {item.medication && <strong>{item.medication}</strong>}
        </div>
        {expires && (
          <StatusBadge tone={overdue || remaining <= 15 ? 'danger' : 'warning'} icon={Clock}>
            {overdue ? 'Vencida' : `Faltan ${formatRemaining(remaining)}`}
          </StatusBadge>
        )}
      </div>
      <p className="reservation-qty">
        {levelSummary ? levelSummary : `Cantidad: ${item.quantity}`}
      </p>
      {expires && (
        <p className="reservation-expiry">
          <Clock size={15} strokeWidth={2} aria-hidden="true" />
          <span>
            {item.state === 'PENDIENTE' ? 'responder antes de' : 'vence'} {new Date(expires).toLocaleString('es-PE')}
            {overdue ? ' (vencida; el servidor rechazará la acción y la lista se actualizará sola)' : ` (faltan ${formatRemaining(remaining)})`}
          </span>
        </p>
      )}
      {item.pickupPreference && <p className="field-hint">{describePreference(item.pickupPreference)}</p>}
      <div className="reservation-actions card-actions">
        {item.state === 'PENDIENTE' && can('reservation.accept') && (
          <>
            <button type="button" disabled={busy} onClick={() => onAction(c => c.confirm, item.id, 'Reserva confirmada.')}>
              <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
              <span>Confirmar</span>
            </button>
            <button
              type="button"
              className="ff-btn ff-btn--danger"
              disabled={busy}
              onClick={() => onRequestShortage(item)}
            >
              <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
              <span>Falta física</span>
            </button>
          </>
        )}
        {item.state === 'CONFIRMADA' && can('reservation.deliver') && (
          <button type="button" disabled={busy} onClick={() => onAction(c => c.deliver, item.id, 'Entrega registrada.')}>
            <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
            <span>Entregar</span>
          </button>
        )}
      </div>
    </li>
  );
}

function History({ client, pharmacyId }) {
  const [state, setState] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [status, setStatus] = useState('idle');
  const [note, setNote] = useState('');
  const filters = () => ({
    estado: state || undefined,
    desde: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    hasta: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
  });

  async function load(reset) {
    setStatus('loading'); setNote('');
    try {
      const page = await client.history(pharmacyId, { ...filters(), limite: 25, cursor: reset ? undefined : cursor ?? undefined });
      setItems(current => {
        const known = new Set((reset ? [] : current).map(item => item.id));
        return [...(reset ? [] : current), ...page.items.filter(item => !known.has(item.id))];
      });
      setCursor(page.nextCursor); setStatus('ready');
    } catch { setStatus('error'); }
  }
  async function download() {
    setNote('');
    try {
      const { text, truncated } = await client.exportHistory(pharmacyId, filters());
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = 'historial-reservas.csv'; link.click(); URL.revokeObjectURL(url);
      setNote(truncated ? 'Se descargaron las primeras 5000 filas; acota las fechas para ver el resto.' : 'Archivo descargado (sin datos personales de los clientes).');
    } catch { setNote('No se pudo descargar el archivo.'); }
  }
  useEffect(() => { void load(true); }, [pharmacyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const closedChart = useMemo(() => mapClosedReservations(items), [items]);

  return (
    <div className="page-stack">
      <form className="surface-card panel-filter-card stacked-form" onSubmit={event => { event.preventDefault(); void load(true); }} aria-label="Filtros del historial">
        <div className="panel-grid-3">
          <div className="form-field">
            <label htmlFor="history-state">Estado</label>
            <select id="history-state" value={state} onChange={event => setState(event.target.value)}>
              <option value="">Todos los cerrados</option>
              <option value="ENTREGADA">Entregadas</option>
              <option value="CANCELADA">Canceladas</option>
              <option value="EXPIRADA">Expiradas</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="history-from">Desde</label>
            <input id="history-from" type="date" value={from} onChange={event => setFrom(event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="history-to">Hasta</label>
            <input id="history-to" type="date" value={to} onChange={event => setTo(event.target.value)} />
          </div>
        </div>
        <div className="card-actions">
          <button type="submit" disabled={status === 'loading'}>Buscar</button>
          <button type="button" className="secondary-button" onClick={() => void download()}>
            <Download size={16} strokeWidth={2} aria-hidden="true" />
            <span>Descargar CSV</span>
          </button>
        </div>
      </form>

      {note && <StatusNotice kind={note.startsWith('No se pudo') ? 'error' : 'info'}>{note}</StatusNotice>}
      {status === 'error' && <StatusNotice kind="error">No se pudo cargar el historial.</StatusNotice>}

      {items.length > 0 && (
        <LazyChartCanvas
          type="doughnut"
          height={210}
          title="Reservas cerradas por resultado"
          subtitle={`Basado en los ${items.length} registros cargados con los filtros actuales${cursor ? ' (hay más por cargar)' : ''}.`}
          labels={closedChart.labels}
          datasets={closedChart.datasets}
          centerLabel={{ value: closedChart.total, label: 'Cargadas' }}
        />
      )}

      {status === 'loading' && items.length === 0 && (
        <><SkeletonCard lines={3} /><p role="status" className="visually-hidden">Cargando historial…</p></>
      )}

      {status === 'ready' && items.length === 0 && (
        <EmptyState title="No hay reservas cerradas con esos filtros.">
          Prueba ampliando el rango de fechas o cambiando el estado seleccionado.
        </EmptyState>
      )}
      <ul className="reservation-queue">
        {items.map(item => {
          const levelSummary = formatReservationSummary(item);
          return (
            <li className="surface-card reservation-item-card" key={item.id}>
              <div className="panel-card-head">
                <strong>{stateLabels[item.state] ?? item.state}</strong>
                <StatusBadge status={item.state}>{stateLabels[item.state] ?? item.state}</StatusBadge>
              </div>
              <p className="reservation-qty">
                {item.code} · {levelSummary ? `${levelSummary} · ${item.medication}` : `${item.quantity} × ${item.medication}`}
              </p>
              <p className="field-hint">
                creada {new Date(item.createdAt).toLocaleString('es-PE')}
                {item.closeReason ? ` · ${closeReasonLabels[item.closeReason] ?? item.closeReason}` : ''}
              </p>
              {item.pickupPreference && <p className="field-hint">{describePreference(item.pickupPreference)}</p>}
            </li>
          );
        })}
      </ul>
      {cursor && (
        <div className="card-actions">
          <button type="button" className="secondary-button" disabled={status === 'loading'} onClick={() => void load(false)}>
            Cargar más
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Visibilidad de presentación solamente; F04 y PostgreSQL RLS autorizan cada petición.
 * Spec 037 (Fase 4 · T031): cola con chips y temporizadores, ConfirmDialog rojo en «Falta física» y gráfico G-07 en historial.
 */
export function PharmacyReservations({ client, pharmacyId, onChanged, capabilities = null, intervalMs = 30000, initialTab = 'queue', showTabs = true, showSettings = true }) {
  const [queue, setQueue] = useState([]);
  const [hours, setHours] = useState(4);
  const [savedHours, setSavedHours] = useState(4);
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState('status');
  const [tab, setTab] = useState(initialTab);
  const [stateFilter, setStateFilter] = useState('');
  const [sync, setSync] = useState({ state: 'ok', at: null });
  const [nowMs, setNowMs] = useState(Date.now());
  const [shortageTarget, setShortageTarget] = useState(null);
  const pollerRef = useRef(null);
  const filterRef = useRef('');
  const can = capability => capabilities === null || capabilities.includes(capability);
  const canRead = can('reservation.read');
  const hasCenter = typeof client.center === 'function';

  filterRef.current = stateFilter;
  const loadQueue = useCallback(async () => {
    if (hasCenter) return client.center(pharmacyId, { estado: filterRef.current || undefined });
    return { generatedAt: new Date().toISOString(), items: await client.queue(pharmacyId) };
  }, [client, pharmacyId, hasCenter]);

  useEffect(() => {
    if (!canRead) return undefined;
    let active = true;
    setStatus('loading');
    client.settings(pharmacyId).then(settings => { if (active) { setHours(settings.pickupWindowHours); setSavedHours(settings.pickupWindowHours); } }).catch(() => undefined);
    const poller = createPoller({
      intervalMs,
      load: loadQueue,
      onData: snapshot => { if (!active) return; setQueue(snapshot.items); setNowMs(Date.parse(snapshot.generatedAt) || Date.now()); setStatus('ready'); },
      onStatus: value => { if (!active) return; setSync(value); if (value.state === 'offline') setStatus(current => (current === 'loading' ? 'denied' : current)); },
    });
    pollerRef.current = poller; poller.start();
    const back = () => poller.refresh();
    window.addEventListener('online', back); document.addEventListener('visibilitychange', back);
    return () => { active = false; poller.stop(); window.removeEventListener('online', back); document.removeEventListener('visibilitychange', back); };
  }, [client, pharmacyId, canRead, loadQueue, intervalMs]);

  useEffect(() => { pollerRef.current?.refresh(); }, [stateFilter]);

  async function action(pick, id, success) {
    setBusy(true); setMessage('');
    try {
      await pick(client)(pharmacyId, id);
      pollerRef.current?.refresh();
      onChanged?.();
      setMessageKind('status'); setMessage(success);
    } catch {
      setMessageKind('alert');
      setMessage('La operación no se completó. Comprueba el estado y tus permisos antes de reintentar.');
    } finally { setBusy(false); }
  }

  async function saveHours(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await client.saveSettings(pharmacyId, Number(hours)); setSavedHours(Number(hours)); setMessageKind('status'); setMessage('Plazo guardado por la farmacia.'); }
    catch { setMessageKind('alert'); setMessage('La operación no se completó. Comprueba el estado y tus permisos antes de reintentar.'); }
    finally { setBusy(false); }
  }

  if (!canRead || status === 'denied') return <StatusNotice kind="warning">La administración de reservas no está autorizada para esta sesión.</StatusNotice>;
  if (status === 'loading') return <><SkeletonCard lines={3} /><p role="status" className="visually-hidden">Cargando reservas de la farmacia…</p></>;

  return (
    <section className="page-stack" aria-labelledby="pharmacy-reservations-title">
      <div className="section-title-row">
        <ClipboardCheck size={20} strokeWidth={2} aria-hidden="true" />
        <h3 id="pharmacy-reservations-title">Centro de atención</h3>
      </div>

      {hasCenter && showTabs && (
        <Tabs
          ariaLabel="Vistas de reservas"
          activeId={tab}
          onChange={setTab}
          tabs={[
            { id: 'queue', label: 'Cola', icon: ClipboardCheck },
            { id: 'history', label: 'Historial', icon: HistoryIcon },
          ]}
        />
      )}

      {message && <StatusNotice kind={messageKind === 'alert' ? 'error' : 'ok'}>{message}</StatusNotice>}

      {showSettings && can('reservation.settings') && (
        <form className="surface-card stacked-form form-pattern-layout" onSubmit={saveHours}>
          <div className="form-pattern-aside"><Clock size={24} aria-hidden="true"/><h3>Ajustes de reservas</h3><p>Define el plazo de recogida para reservas confirmadas.</p></div><div className="form-pattern-fields">
          <div className="form-field">
            <label htmlFor="pickup-hours">Plazo de recogida (1 a 8 horas)</label>
            <input id="pickup-hours" type="number" min="1" max="8" value={hours} onChange={event => setHours(event.target.value)} />
          </div>
          {Number(hours) !== Number(savedHours) && <div className="unsaved-bar"><strong>Tienes cambios sin guardar</strong><div><button type="button" className="secondary-button" onClick={() => setHours(savedHours)}>Descartar</button><button type="submit" disabled={busy}>Guardar cambios</button></div></div>}
          </div>
        </form>
      )}

      {tab === 'history' && hasCenter ? (
        <History client={client} pharmacyId={pharmacyId} />
      ) : (
        <>
          {hasCenter && (
            <div className="surface-card panel-filter-card">
              <div className="input-with-action">
                <div className="form-field">
                  <label htmlFor="queue-state">Mostrar</label>
                  <select id="queue-state" value={stateFilter} onChange={event => setStateFilter(event.target.value)}>
                    <option value="">Pendientes y confirmadas</option>
                    <option value="PENDIENTE">Solo pendientes</option>
                    <option value="CONFIRMADA">Solo confirmadas</option>
                  </select>
                </div>
                <button type="button" className="secondary-button" onClick={() => pollerRef.current?.refresh()}>
                  <RefreshCw size={16} strokeWidth={2} aria-hidden="true" />
                  <span>Actualizar</span>
                </button>
              </div>
              <p className="field-hint" role="status" aria-live="polite">
                {sync.state === 'offline'
                  ? 'Sin conexión: se reintentará sola. Lo que ves puede estar desactualizado.'
                  : `Se actualiza sola cada ${Math.round(intervalMs / 1000)} s${sync.at ? ` · última: ${new Date(sync.at).toLocaleTimeString('es-PE')}` : ''}.`}
              </p>
            </div>
          )}

          {queue.length === 0 ? (
            <EmptyState title="No hay reservas de esta farmacia en este momento.">
              Cuando un cliente solicite una reserva aparecerá automáticamente aquí.
            </EmptyState>
          ) : (
            <ul className="reservation-queue">
              {queue.map(item => (
                <QueueItem
                  key={item.id}
                  item={item}
                  nowMs={nowMs}
                  busy={busy}
                  can={can}
                  onAction={action}
                  onRequestShortage={setShortageTarget}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {shortageTarget && (
        <ConfirmDialog
          title="Registrar falta física"
          description={`¿Confirmas que no hay stock físico disponible para ${shortageTarget.medication ?? 'esta reserva'}? La reserva se cerrará como falta física y el producto pasará a 0 unidades disponibles.`}
          variant="danger"
          confirmLabel="Sí, registrar falta física"
          cancelLabel="Volver"
          busy={busy}
          onCancel={() => setShortageTarget(null)}
          onConfirm={() => {
            const target = shortageTarget;
            setShortageTarget(null);
            void action(c => c.shortage, target.id, 'Falta física registrada.');
          }}
        />
      )}
    </section>
  );
}
