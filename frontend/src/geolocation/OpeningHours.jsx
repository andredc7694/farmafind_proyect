import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { DAY_NAMES, createOpeningHoursClient, describeDay, limaIsoDay } from './my-pharmacy-clients.js';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { StatusNotice } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';

const defaultClient = createOpeningHoursClient();
const emptyWeek = () => DAY_NAMES.map((_, index) => ({
  dia: index + 1,
  cerrado: index === 6,
  abre: index === 6 ? null : '08:00',
  cierra: index === 6 ? null : '21:00',
}));

/** F071-FR-008 / Spec 037 (Fase 4 · T028): editor del horario (un tramo por día o «Cerrado»). */
export function OpeningHoursEditor({ pharmacyId, canWrite = false, client = defaultClient }) {
  const [state, setState] = useState('loading');
  const [version, setVersion] = useState(0);
  const [days, setDays] = useState(emptyWeek());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedDays, setSavedDays] = useState(null);

  useEffect(() => {
    let current = true;
    setState('loading');
    setMessage('');
    client.read(pharmacyId).then(value => {
      if (!current) return;
      setVersion(value.version);
      setDays(value.dias.length === 7 ? value.dias : emptyWeek());
      setSavedDays(value.dias.length === 7 ? value.dias : emptyWeek());
      setState('ready');
    }).catch(() => { if (current) setState('error'); });
    return () => { current = false; };
  }, [pharmacyId, client]);

  const update = (index, patch) => setDays(list => list.map((day, i) => (i === index ? { ...day, ...patch } : day)));
  const invalid = days.some(day => !day.cerrado && (!day.abre || !day.cierra || day.abre >= day.cierra));
  const dirty = Boolean(savedDays && JSON.stringify(days) !== JSON.stringify(savedDays));
  const hoursFor = day => day.cerrado ? 0 : Math.max(0, (Number(day.cierra.slice(0, 2)) * 60 + Number(day.cierra.slice(3)) - Number(day.abre.slice(0, 2)) * 60 - Number(day.abre.slice(3))) / 60);
  const weeklyHours = days.reduce((sum, day) => sum + hoursFor(day), 0);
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
      {state === 'ready' && (canWrite ? (
        <form onSubmit={save} className="opening-hours-form">
          <div className="opening-hours-toolbar"><button type="button" className="secondary-button" onClick={() => copyDay(0, [1, 2, 3, 4])}>Copiar lunes a días hábiles</button><span>Lunes a viernes 8:00–21:00</span></div>
          <div className="opening-hours-editor">
          <div className="opening-hours-grid">
            {days.map((day, index) => (
              <fieldset key={day.dia} className="opening-day">
                <legend>
                  <span>{DAY_NAMES[index]}</span>
                  <StatusBadge tone={day.cerrado ? 'neutral' : 'success'}>
                    {day.cerrado ? 'Cerrado' : 'Abierto'}
                  </StatusBadge>
                  <button type="button" className="opening-copy-day" aria-label={`Copiar ${DAY_NAMES[index]} a otros días`} onClick={() => copyDay(index, days.map((_, target) => target).filter(target => target !== index))}>Copiar día</button>
                </legend>
                <label className="opening-toggle">
                  <input
                    type="checkbox"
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
                    <div className="opening-day__bar" aria-label={`${DAY_NAMES[index]}: ${hoursFor(day)} horas`}><span style={{ left: `${(Number(day.abre.slice(0, 2)) * 60 + Number(day.abre.slice(3))) / 1440 * 100}%`, width: `${hoursFor(day) / 24 * 100}%` }} /></div>
                    {day.abre && day.cierra && day.abre >= day.cierra && (
                      <span className="field-error" role="alert">El cierre debe ser después de la apertura.</span>
                    )}
                  </div>
                )}
              </fieldset>
            ))}
          </div>
          <aside className="opening-weekly-summary"><h4>Vista semanal</h4>{days.map((day,index)=><div key={day.dia}><span>{DAY_NAMES[index]}</span><i><b style={{width:`${Math.min(100,hoursFor(day)/24*100)}%`}} /></i><strong>{hoursFor(day)} h</strong></div>)}<p><strong>{weeklyHours} horas</strong><span>{openDays} de 7 días abiertos</span></p></aside>
          </div>
          {dirty && <div className="unsaved-bar"><strong>Cambios sin guardar</strong><div><button type="button" className="secondary-button" onClick={() => setDays(savedDays)}>Cancelar</button><button type="submit" disabled={busy || invalid}>{busy ? 'Guardando…' : 'Guardar horario'}</button></div></div>}
        </form>
      ) : (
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

/** Pide los horarios públicos de una lista de farmacias (máximo 50) sin bloquear la vista. */
export function usePublicOpeningHours(pharmacyIds, client = defaultClient) {
  const [hours, setHours] = useState({});
  const key = [...new Set(pharmacyIds)].sort().join(',');
  useEffect(() => {
    let current = true;
    if (!key) { setHours({}); return undefined; }
    client.publicHours(key.split(',')).then(value => { if (current) setHours(value); }).catch(() => { if (current) setHours({}); });
    return () => { current = false; };
  }, [key, client]);
  return hours;
}
