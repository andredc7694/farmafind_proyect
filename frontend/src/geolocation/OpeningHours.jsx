import React, { useEffect, useState } from 'react';
import { Clock, Copy } from 'lucide-react';
import { DAY_NAMES, createOpeningHoursClient, describeDay, limaIsoDay } from './my-pharmacy-clients.js';
import { StatusNotice } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';

const defaultClient = createOpeningHoursClient();
const emptyWeek = () => DAY_NAMES.map((_, index) => ({
  dia: index + 1,
  cerrado: index === 6,
  abre: index === 6 ? null : '08:00',
  cierra: index === 6 ? null : '21:00',
}));

const formatDuration = minutes => {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} h ${remainingMinutes} min` : `${hours} h`;
};

/** «Hoy: 8:00–21:00» o «Hoy: cerrado», según el día en Lima y solo con el horario guardado. */
function todayText(days, now) {
  const today = days?.find(day => day.dia === limaIsoDay(now));
  if (!today) return 'Todavía no guardaste un horario.';
  if (today.cerrado) return 'Hoy: cerrado';
  const short = time => String(time).slice(0, 5).replace(/^0/, '');
  return `Hoy: ${short(today.abre)}–${short(today.cierra)}`;
}

/** F071-FR-008 / Spec 037 (Fase 4 · T028): editor del horario (un tramo por día o «Cerrado»). */
export function OpeningHoursEditor({ pharmacyId, canWrite = false, client = defaultClient, now = new Date() }) {
  const [state, setState] = useState('loading');
  const [version, setVersion] = useState(0);
  const [days, setDays] = useState(emptyWeek());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedDays, setSavedDays] = useState(null);
  // Horario que existe en el servidor; la semana por defecto del editor no cuenta.
  const [published, setPublished] = useState(null);

  useEffect(() => {
    let current = true;
    setState('loading');
    setMessage('');
    client.read(pharmacyId).then(value => {
      if (!current) return;
      setVersion(value.version);
      setDays(value.dias.length === 7 ? value.dias : emptyWeek());
      setSavedDays(value.dias.length === 7 ? value.dias : emptyWeek());
      setPublished(value.dias.length === 7 ? value.dias : null);
      setState('ready');
    }).catch(() => { if (current) setState('error'); });
    return () => { current = false; };
  }, [pharmacyId, client]);

  const update = (index, patch) => setDays(list => list.map((day, i) => (i === index ? { ...day, ...patch } : day)));
  const invalid = days.some(day => !day.cerrado && (!day.abre || !day.cierra || day.abre >= day.cierra));
  const dirty = Boolean(savedDays && JSON.stringify(days) !== JSON.stringify(savedDays));
  const minutesFor = day => day.cerrado || !day.abre || !day.cierra ? 0 : Math.max(0, Number(day.cierra.slice(0, 2)) * 60 + Number(day.cierra.slice(3)) - Number(day.abre.slice(0, 2)) * 60 - Number(day.abre.slice(3)));
  const weeklyMinutes = days.reduce((sum, day) => sum + minutesFor(day), 0);
  const openDays = days.filter(day => !day.cerrado).length;
  const copyDay = (sourceIndex, targets) => setDays(list => list.map((day, index) => targets.includes(index) ? { ...list[sourceIndex], dia: day.dia } : day));

  async function save(event) {
    event.preventDefault();
    if (invalid || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const saved = await client.save(pharmacyId, {
        version,
        dias: days.map(day => (day.cerrado
          ? { dia: day.dia, cerrado: true, abre: null, cierra: null }
          : { dia: day.dia, cerrado: false, abre: day.abre, cierra: day.cierra })),
      });
      setVersion(saved.version);
      setDays(saved.dias);
      setSavedDays(saved.dias);
      setPublished(saved.dias);
      setMessage('Horario guardado. Ya se muestra en la búsqueda y el mapa.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface-card panel-section-card" aria-labelledby="opening-hours-title">
      <div className="section-title-row">
        <Clock size={20} strokeWidth={2} aria-hidden="true" />
        <h3 id="opening-hours-title">Horario de atención</h3>
      </div>
      {state === 'loading' && (
        <>
          <SkeletonCard lines={3} />
          <p role="status" className="visually-hidden">Cargando horario…</p>
        </>
      )}
      {state === 'error' && <StatusNotice kind="error">No se pudo cargar el horario.</StatusNotice>}
      {state === 'ready' && <p className="opening-today">{todayText(published, now)}</p>}
      {state === 'ready' && (canWrite ? (
        <form onSubmit={save} className="opening-hours-form">
          <div className="opening-hours-toolbar"><button type="button" className="secondary-button opening-hours-toolbar__copy" onClick={() => copyDay(0, [1, 2, 3, 4])}>Copiar lunes a días hábiles</button>{!published && <span>La semana de abajo es una sugerencia sin publicar.</span>}</div>
          <div className="opening-hours-editor">
          <div className="opening-hours-grid">
            {days.map((day, index) => (
              <div key={day.dia} className={`opening-day${day.cerrado ? ' is-closed' : ''}`}>
                <strong className="opening-day__name">{DAY_NAMES[index]}</strong>
                <label className="opening-toggle">
                  <input
                    type="checkbox"
                    aria-label={`${DAY_NAMES[index]}: ${day.cerrado ? 'cerrado' : 'abierto'}`}
                    checked={!day.cerrado}
                    onChange={event => update(index, event.target.checked
                      ? { cerrado: false, abre: day.abre ?? '08:00', cierra: day.cierra ?? '21:00' }
                      : { cerrado: true, abre: null, cierra: null })}
                  />
                  <span>{day.cerrado ? 'Cerrado' : 'Abierto'}</span>
                </label>
                {!day.cerrado && (
                  <div className="opening-day__times">
                    <label>
                      Abre
                      <input type="time" value={day.abre ?? ''} required onChange={event => update(index, { abre: event.target.value })} />
                    </label>
                    <label>
                      Cierra
                      <input type="time" value={day.cierra ?? ''} required onChange={event => update(index, { cierra: event.target.value })} />
                    </label>
                    {day.abre && day.cierra && day.abre >= day.cierra && (
                      <span className="field-error" role="alert">El cierre debe ser después de la apertura.</span>
                    )}
                  </div>
                )}
                <span className="opening-day__total">{formatDuration(minutesFor(day))}</span>
                <button type="button" className="secondary-button opening-copy-day" title={`Copiar ${DAY_NAMES[index]} a otros días`} aria-label={`Copiar ${DAY_NAMES[index]} a otros días`} onClick={() => copyDay(index, days.map((_, target) => target).filter(target => target !== index))}><Copy size={16} aria-hidden="true" /></button>
              </div>
            ))}
          </div>
          <aside className="opening-weekly-summary"><h4>Vista semanal</h4>{days.map((day,index)=><div key={day.dia}><span>{DAY_NAMES[index]}</span><i><b style={{width:`${Math.min(100,minutesFor(day)/(24*60)*100)}%`}} /></i><strong>{formatDuration(minutesFor(day))}</strong></div>)}<p><strong>{formatDuration(weeklyMinutes)}</strong><span>{openDays} de 7 días abiertos</span></p></aside>
          </div>
          {/* Sin horario guardado, la semana sugerida se puede publicar tal cual. */}
          {(dirty || !published) && <div className="unsaved-bar"><strong>{dirty ? 'Cambios sin guardar' : 'Horario sin publicar'}</strong><div>{dirty && <button type="button" className="secondary-button" onClick={() => setDays(savedDays)}>Cancelar</button>}<button type="submit" disabled={busy || invalid}>{busy ? 'Guardando…' : 'Guardar horario'}</button></div></div>}
        </form>
      ) : published && (
        <ul className="opening-hours-readonly">
          {days.map((day, index) => <li key={day.dia}>{DAY_NAMES[index]}: {describeDay(day)}</li>)}
        </ul>
      ))}
      {message && (
        <StatusNotice kind={message.startsWith('Horario guardado') ? 'ok' : 'error'}>
          {message}
        </StatusNotice>
      )}
    </section>
  );
}

/** Muestra pública: «Hoy: 08:00 a 20:00» (o etiqueta personalizada) y la semana completa a demanda. */
export function PublicOpeningHours({ days, now = new Date(), summaryLabel = null }) {
  if (!Array.isArray(days) || days.length === 0) return null;
  const today = days.find(day => day.dia === limaIsoDay(now));
  return (
    <details className="public-hours">
      <summary><Clock size={14} strokeWidth={2} aria-hidden="true" /> {summaryLabel ?? `Hoy: ${describeDay(today)}`}</summary>
      <ul>{days.map(day => <li key={day.dia}>{DAY_NAMES[day.dia - 1]}: {describeDay(day)}</li>)}</ul>
    </details>
  );
}

/** Pide los horarios públicos de una lista de farmacias, en tandas de 50 (límite de la API), sin bloquear la vista. */
export function usePublicOpeningHours(pharmacyIds, client = defaultClient) {
  const [hours, setHours] = useState({});
  const key = [...new Set(pharmacyIds)].sort().join(',');
  useEffect(() => {
    let current = true;
    if (!key) { setHours({}); return undefined; }
    const ids = key.split(',');
    const batches = Array.from({ length: Math.ceil(ids.length / 50) }, (_, index) => ids.slice(index * 50, index * 50 + 50));
    Promise.all(batches.map(batch => client.publicHours(batch)))
      .then(values => { if (current) setHours(Object.assign({}, ...values)); })
      .catch(() => { if (current) setHours({}); });
    return () => { current = false; };
  }, [key, client]);
  return hours;
}
