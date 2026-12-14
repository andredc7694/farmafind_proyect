import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, MapPin, Search } from 'lucide-react';
import { createLocationAdminClient } from './location-admin-client.js';
import { createAddressSuggestionClient, createLocationStatusClient } from './my-pharmacy-clients.js';
import { distanceMessage, distanceWarning, findCityCenter } from './distance-check.js';
import { PointPicker } from './PointPicker.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { Stepper } from '../design/Stepper.jsx';

const defaultStatusClient = createLocationStatusClient();
const defaultSuggestionClient = createAddressSuggestionClient();
/** F071-FR-004: límites aproximados del Perú (el servidor y la base los vuelven a comprobar). */
export const PERU_BOUNDS = { minLatitude: -18.4, maxLatitude: 0.1, minLongitude: -81.4, maxLongitude: -68.6 };
export const insidePeru = (lat, lng) => lat >= PERU_BOUNDS.minLatitude && lat <= PERU_BOUNDS.maxLatitude
  && lng >= PERU_BOUNDS.minLongitude && lng <= PERU_BOUNDS.maxLongitude;

const stateLabel = { SIN_UBICACION: 'Sin ubicación publicada', EN_REVISION: 'En revisión', VERIFICADA: 'Verificada', RECHAZADA: 'Rechazada' };
const actionLabel = { PROPUESTA: 'Propuesta enviada', APROBACION: 'Aprobada', RECHAZO: 'Rechazada', REEMPLAZADA: 'Reemplazada' };
/** F071-FR-015: la fuente se rellena sola según el origen del punto. */
export const SOURCE_LABEL = { gps: 'GPS del dispositivo', map: 'Punto marcado en el mapa', keyboard: 'Punto marcado en el mapa',
  search: 'Dirección buscada', typed: 'Coordenadas escritas' };

/** F07.2 (FR-001): «firma» de lo enviado; mientras el formulario no cambie, no se reenvía. */
const proposalSignature = ({ address, city, point, source, evidence }) => point ? JSON.stringify([address.trim(), city.trim().toLowerCase(),
  point.latitude.toFixed(6), point.longitude.toFixed(6), source, evidence.trim()]) : '';

/** F08.3 (D-01 B): ciudad sugerida a partir de la provincia del perfil privado; si está en la lista, usa su ortografía. */
function suggestedFromProfile(profile) {
  if (!profile) return null;
  const address = String(profile.direccion ?? '').trim();
  const rawCity = String(profile.provincia ?? '').trim();
  const cityMatch = rawCity ? findCityCenter(rawCity) : null;
  const city = cityMatch ? cityMatch.name : rawCity;
  const mapCenter = cityMatch ?? (profile.distrito ? findCityCenter(profile.distrito) : null);
  return { address, city, focus: mapCenter ? { latitude: mapCenter.latitude, longitude: mapCenter.longitude, zoom: 16 } : null };
}

/** Presentation visibility follows F01 capabilities; every write is reauthorized by F07/RLS. Spec 037 (T028): sin banner TEST/DEMO. */
export function LocationAdmin({ pharmacyId, delegationCodes = [], suggestedProfile = null, client = createLocationAdminClient(), statusClient = defaultStatusClient,
  suggestionClient = defaultSuggestionClient }) {
  const canPropose = delegationCodes.includes('GEO_LOCATION_PROPOSE');
  const canReview = delegationCodes.includes('GEO_LOCATION_REVIEW');
  const [status, setStatus] = useState('');
  const [statusKind, setStatusKind] = useState('status');
  const [proposalId, setProposalId] = useState('');
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [origin, setOrigin] = useState(null);
  const [focus, setFocus] = useState(null);
  const [approximate, setApproximate] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');
  const [searching, setSearching] = useState(false);
  const [view, setView] = useState(null);
  const [evidence, setEvidence] = useState('');
  const [sentSignature, setSentSignature] = useState('');
  const [limitNotice, setLimitNotice] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState(null);
  const [editingPending, setEditingPending] = useState(false);
  const [proposalStep, setProposalStep] = useState(0);
  const [proposalStarted, setProposalStarted] = useState(false);
  const sending = useRef(false);
  const reverseTurn = useRef(0);
  const userEdited = useRef(false);
  const prefilled = useRef(false);
  const point = latitude !== '' && longitude !== '' && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))
    ? { latitude: Number(latitude), longitude: Number(longitude) } : null;
  const outside = point && !insidePeru(point.latitude, point.longitude);
  const loadStatus = useCallback(() => {
    if (!pharmacyId || !canPropose) { setView(null); return; }
    statusClient.status(pharmacyId).then(setView).catch(() => setView(null));
  }, [pharmacyId, canPropose, statusClient]);
  useEffect(() => {
    setProposalId(''); setStatus(''); setStatusKind('status'); setAddress(''); setCity(''); setLatitude(''); setLongitude('');
    setOrigin(null); setFocus(null); setApproximate(false); setSearchMessage(''); setEvidence(''); setSentSignature('');
    setLimitNotice(''); setLastSubmitted(null); setEditingPending(false);
    userEdited.current = false; prefilled.current = false;
  }, [pharmacyId]);
  useEffect(() => { loadStatus(); }, [loadStatus]);
  useEffect(() => {
    if (!canPropose || !suggestedProfile || prefilled.current || userEdited.current) return;
    const suggested = suggestedFromProfile(suggestedProfile);
    if (!suggested || (!suggested.address && !suggested.city)) return;
    prefilled.current = true;
    if (suggested.address) setAddress(current => (current === '' ? suggested.address : current));
    if (suggested.city) setCity(current => (current === '' ? suggested.city : current));
    if (suggested.focus) setFocus(current => current ?? suggested.focus);
  }, [canPropose, suggestedProfile, pharmacyId]);
  if (!pharmacyId || (!canPropose && !canReview)) return null;

  function setPoint(next, from) {
    setLatitude(String(Number(next.latitude.toFixed(6)))); setLongitude(String(Number(next.longitude.toFixed(6)))); setOrigin(from);
  }
  async function pickOnMap(next, from) {
    setPoint(next, from); setApproximate(false);
    if (from !== 'map' || !insidePeru(next.latitude, next.longitude)) return;
    const turn = ++reverseTurn.current;
    try {
      const found = await suggestionClient.reverse(pharmacyId, { latitud: Number(next.latitude.toFixed(6)), longitud: Number(next.longitude.toFixed(6)) });
      if (turn !== reverseTurn.current || !found) return;
      if (found.calle) { userEdited.current = true; setAddress(found.calle); }
      if (found.ciudad) { userEdited.current = true; setCity(found.ciudad); }
      if (found.calle || found.ciudad) setApproximate(true);
    } catch { /* sin servicio: el dueño escribe la dirección; no se muestra error */ }
  }
  function changeCity(value) {
    userEdited.current = true;
    setCity(value);
    const place = findCityCenter(value);
    if (place) setFocus({ latitude: place.latitude, longitude: place.longitude, zoom: 16 });
  }
  async function searchAddress() {
    setSearching(true); setSearchMessage('');
    const center = findCityCenter(city);
    setLimitNotice(center ? '' : `No pudimos limitar la búsqueda a «${city.trim()}»: no está en nuestra lista de ciudades.`);
    try {
      const found = await suggestionClient.search(pharmacyId, { direccion: address.trim(), ciudad: city.trim(),
        ...(center ? { centro: { latitud: center.latitude, longitud: center.longitude } } : {}) });
      if (!found) {
        setSearchMessage(center ? `No encontramos esa dirección en ${center.name}. Revisa cómo está escrita o marca el punto tocando el mapa.`
          : 'No encontramos esa dirección. Revisa cómo está escrita o marca el punto tocando el mapa.');
        return;
      }
      setPoint({ latitude: found.latitud, longitude: found.longitud }, 'search'); setApproximate(false);
      setFocus({ latitude: found.latitud, longitude: found.longitud, zoom: 17 });
      setSearchMessage('Dirección encontrada. Revisa el marcador y ajústalo si hace falta.');
    } catch (error) {
      setSearchMessage(error?.status === 503 ? 'La búsqueda de direcciones no está disponible ahora. Elige la ciudad y marca el punto en el mapa.'
        : error?.status === 429 ? 'Espera un momento e inténtalo de nuevo.' : 'No se pudo buscar la dirección. Marca el punto en el mapa.');
    } finally { setSearching(false); }
  }
  async function perform(action) {
    setBusy(true); setStatus('');
    try {
      const result = await action(); setProposalId(result.id); setStatusKind('status');
      if (result.estado === 'PENDIENTE' && action.signature) {
        setSentSignature(action.signature);
        if (action.submitted) setLastSubmitted(action.submitted);
        setEditingPending(false);
      }
      setStatus(result.estado === 'PENDIENTE'
        ? 'Propuesta enviada. Queda «En revisión» hasta que FarmaFind la verifique; la ubicación publicada no cambia mientras tanto.'
        : `Revisión registrada: ${result.estado}.`);
      loadStatus();
      return result;
    } catch (error) { setStatusKind('alert'); setStatus(error.message); return null; } finally { setBusy(false); }
  }
  const source = origin ? SOURCE_LABEL[origin] : null;
  const signature = proposalSignature({ address, city, point, source, evidence });
  const alreadySent = sentSignature !== '' && sentSignature === signature;
  const warning = distanceWarning(city, point);
  const canSearch = address.trim().length >= 3 && city.trim().length >= 2 && !searching;
  const pendingSummary = view?.pendiente
    ? { direccion: view.pendiente.direccion, ciudad: view.pendiente.ciudad, latitud: view.pendiente.latitud, longitud: view.pendiente.longitud,
        fuente: lastSubmitted?.fuente ?? null, referencia: lastSubmitted?.referencia ?? null }
    : lastSubmitted;
  const hasPending = Boolean(pendingSummary);
  const showProposalForm = canPropose && proposalStarted && (!hasPending || editingPending);

  function startCorrection() {
    if (pendingSummary) {
      userEdited.current = true;
      setAddress(pendingSummary.direccion ?? '');
      const matched = pendingSummary.ciudad ? findCityCenter(pendingSummary.ciudad) : null;
      setCity(matched ? matched.name : (pendingSummary.ciudad ?? ''));
      if (Number.isFinite(Number(pendingSummary.latitud)) && Number.isFinite(Number(pendingSummary.longitud))) {
        setLatitude(String(Number(Number(pendingSummary.latitud).toFixed(6))));
        setLongitude(String(Number(Number(pendingSummary.longitud).toFixed(6))));
        setOrigin(current => current ?? 'map');
        setFocus({ latitude: Number(pendingSummary.latitud), longitude: Number(pendingSummary.longitud), zoom: 17 });
      }
    }
    setEditingPending(true);
    setProposalStarted(true);
  }
  return <section className="page-stack" aria-labelledby="location-admin-title">
    <div className="section-title-row">
      <MapPin size={20} strokeWidth={2} aria-hidden="true" />
      <h2 id="location-admin-title">Dirección y ubicación en el mapa</h2>
    </div>
    {view && <div className="surface-card location-status" aria-live="polite">
      <div className="location-status__map" aria-hidden="true"><MapPin size={24}/></div>
      <div className="location-status__body">
        <h3>Ubicación publicada</h3>
        {view.publicada ? <p>{view.publicada.direccion}{view.publicada.ciudad ? `, ${view.publicada.ciudad}` : ''}</p>
          : <p>Tu farmacia aún no aparece en el mapa público; sí aparece en la búsqueda.</p>}
        <StatusBadge status={view.estado}>{stateLabel[view.estado] ?? view.estado}</StatusBadge>
      </div>
      <ol className="location-status__timeline" aria-label="Estado de la ubicación">
        <li className={view.estado === 'SIN_UBICACION' && !view.pendiente ? '' : 'is-done'}><Check size={14} aria-hidden="true"/>Propuesta</li>
        <li className={view.estado === 'EN_REVISION' || view.estado === 'VERIFICADA' ? 'is-done' : ''}><Check size={14} aria-hidden="true"/>En revisión</li>
        <li className={view.estado === 'VERIFICADA' ? 'is-done' : ''}><Check size={14} aria-hidden="true"/>Publicada</li>
      </ol>
      {canPropose && !proposalStarted && <button type="button" className="secondary-button location-status__action" onClick={() => { setProposalStep(0); setProposalStarted(true); }}>Proponer cambio</button>}
      {view.pendiente && <p>En revisión: {view.pendiente.direccion}, {view.pendiente.ciudad}.</p>}
      {view.historial.length > 0 && <details><summary>Historial de cambios</summary>
        <ol className="location-history">{view.historial.map((item, index) => <li key={`${item.fecha}-${index}`}>
          {new Date(item.fecha).toLocaleString('es-PE')} · {actionLabel[item.accion] ?? item.accion} · {item.autor} · {item.direccion}
          {item.motivo ? ` · Motivo: ${item.motivo}` : ''}</li>)}</ol></details>}
    </div>}
    {status && <p className={statusKind === 'alert' ? 'notice-error' : 'notice-ok'} role={statusKind}>{status}</p>}
    {canPropose && hasPending && !editingPending && <div className="surface-card pending-proposal-notice" role="status">
      <div className="panel-card-head">
        <h3>Tu propuesta está en revisión</h3>
        <StatusBadge tone="info">En revisión</StatusBadge>
      </div>
      <p>FarmaFind revisará la dirección y el punto antes de publicarlos. Mientras tanto, tu ubicación publicada no cambia.</p>
      <details className="submitted-details">
        <summary>Ver lo enviado</summary>
        <dl className="detail-grid">
          <div><dt>Dirección</dt><dd>{pendingSummary.direccion}</dd></div>
          <div><dt>Ciudad</dt><dd>{pendingSummary.ciudad}</dd></div>
          <div><dt>Punto</dt><dd>{Number(pendingSummary.latitud).toFixed(5)}, {Number(pendingSummary.longitud).toFixed(5)}</dd></div>
          {pendingSummary.fuente && <div><dt>Fuente</dt><dd>{pendingSummary.fuente}</dd></div>}
          {pendingSummary.referencia && <div><dt>Referencia</dt><dd>{pendingSummary.referencia}</dd></div>}
        </dl>
      </details>
      <div className="card-actions">
        <button type="button" className="secondary-button" onClick={startCorrection}>Corregir la propuesta</button>
      </div>
    </div>}
    {showProposalForm && <form className="surface-card stacked-form" onSubmit={event => {
      event.preventDefault(); if (outside || !point || !source || alreadySent || sending.current) return;
      sending.current = true;
      const reference = evidence.trim();
      const action = () => client.propose(pharmacyId, {
        direccionPublicable: address.trim(), ciudad: city.trim(), latitud: point.latitude, longitud: point.longitude, fuente: source,
        ...(reference ? { evidenciaReferencia: reference } : {}),
      });
      action.signature = signature;
      action.submitted = { direccion: address.trim(), ciudad: city.trim(), latitud: point.latitude, longitud: point.longitude, fuente: source,
        referencia: reference || null };
      void perform(action).finally(() => { sending.current = false; });
    }}>
      <h3>Proponer cambio de ubicación</h3>
      <Stepper currentStep={proposalStep} steps={[{label:'Dirección'},{label:'Punto en el mapa'},{label:'Confirmar y enviar'}]} ariaLabel="Pasos para proponer ubicación" />
      <p className="field-hint">Escribe la dirección y la ciudad, búscala en el mapa o marca el punto. FarmaFind lo revisará antes de publicarlo.</p>
      {proposalStep === 0 && <>
      <div className="form-field">
        <label htmlFor="loc-city">Ciudad o distrito</label>
        <input id="loc-city" name="ciudad" required minLength={2} maxLength={120} value={city} autoComplete="off"
          placeholder="Ej.: Huamanga" onChange={event => changeCity(event.target.value)} />
      </div>
      <div className="form-field">
        <label htmlFor="loc-address">Dirección pública</label>
        <div className="input-with-action">
          <input id="loc-address" name="direccionPublicable" required maxLength={240} value={address} autoComplete="off"
            placeholder="Ej.: Jr. 28 de Julio 145" onChange={event => { userEdited.current = true; setAddress(event.target.value); setApproximate(false); }} />
          <button type="button" onClick={() => void searchAddress()} disabled={!canSearch}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            <span>{searching ? 'Buscando…' : 'Buscar en el mapa'}</span>
          </button>
        </div>
        {approximate && <p className="field-warning" role="status">Ubicación aproximada: completa el número.</p>}
        {searchMessage && <p role="status">{searchMessage}</p>}
        {limitNotice && <p className="field-hint" role="status">{limitNotice}</p>}
        <p className="field-hint">La búsqueda usa datos de © OpenStreetMap (Nominatim) a través de FarmaFind; solo envía la dirección y la ciudad escritas.</p>
      </div>
      <div className="card-actions"><button type="button" onClick={event => { const form=event.currentTarget.closest('form'); const cityInput=form.querySelector('#loc-city'), addressInput=form.querySelector('#loc-address'); if(cityInput.reportValidity() && addressInput.reportValidity()) setProposalStep(1); }}>Continuar</button></div>
      </>}
      {proposalStep === 1 && <>
      <div className="form-field"><label htmlFor="loc-map-search">Buscar dirección en el mapa</label><div className="input-with-action"><input id="loc-map-search" value={address} onChange={event => setAddress(event.target.value)} placeholder="Buscar dirección" autoComplete="off"/><button type="button" onClick={() => void searchAddress()} disabled={!canSearch}><Search size={16} aria-hidden="true"/>Buscar</button></div></div>
      <PointPicker value={point} focus={focus} onChange={(next, from) => void pickOnMap(next, from)} />
      {outside && <p className="notice-error" role="alert">Ese punto está fuera del Perú. Revisa las coordenadas.</p>}
      {source && <p className="field-hint">Fuente: {source}</p>}
      <details className="advanced-options">
        <summary>Ingresar coordenadas</summary>
        <div className="panel-grid-2">
          <div className="form-field">
            <label htmlFor="loc-lat">Latitud</label>
            <input id="loc-lat" name="latitud" type="number" step="any" min={PERU_BOUNDS.minLatitude} max={PERU_BOUNDS.maxLatitude}
              value={latitude} onChange={event => { setLatitude(event.target.value); setOrigin('typed'); }} />
          </div>
          <div className="form-field">
            <label htmlFor="loc-lng">Longitud</label>
            <input id="loc-lng" name="longitud" type="number" step="any" min={PERU_BOUNDS.minLongitude} max={PERU_BOUNDS.maxLongitude}
              value={longitude} onChange={event => { setLongitude(event.target.value); setOrigin('typed'); }} />
          </div>
        </div>
      </details>
      <div className="card-actions"><button type="button" className="secondary-button" onClick={() => setProposalStep(0)}>Atrás</button><button type="button" disabled={!point || outside} onClick={() => setProposalStep(2)}>Continuar</button></div>
      </>}
      {proposalStep === 2 && <>
      <dl className="detail-grid"><div><dt>Dirección</dt><dd>{address}, {city}</dd></div><div><dt>Punto en el mapa</dt><dd>{point ? `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}` : 'Pendiente'}</dd></div></dl>
      <div className="form-field">
        <label htmlFor="loc-evidence">Referencia para encontrar la farmacia (opcional)</label>
        <input id="loc-evidence" name="evidenciaReferencia" maxLength={240} placeholder="Ej.: frente a la Plaza Mayor"
          value={evidence} onChange={event => setEvidence(event.target.value)} />
        <p className="field-hint">No escribas datos personales, documentos ni teléfonos.</p>
      </div>
      <label className="check-field"><input name="confirmaDireccion" type="checkbox" required /> Confirmo que la dirección pública y el punto elegido son correctos</label>
      {!point && <p className="field-hint">Falta elegir el punto: búscalo, márcalo en el mapa o usa tu ubicación.</p>}
      {warning && <p className="field-warning distance-warning" role="status">{distanceMessage(warning)}</p>}
      {alreadySent && <p className="field-hint" role="status">Propuesta enviada; cambia algún dato para enviar otra.</p>}
      <div className="card-actions">
        <button type="button" className="secondary-button" onClick={() => setProposalStep(1)}>Atrás</button><button type="submit" disabled={busy || outside || !point || alreadySent}>Confirmar y enviar</button>
        {hasPending && editingPending && <button type="button" className="secondary-button" onClick={() => setEditingPending(false)}>Cancelar corrección</button>}
      </div>
      </>}
    </form>}
    {canPropose && !proposalStarted && !view && <button type="button" className="secondary-button" onClick={() => { setProposalStep(0); setProposalStarted(true); }}>Proponer cambio</button>}
    {canReview && <form className="surface-card stacked-form" onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      void perform(() => client.review(pharmacyId, String(data.get('propuestaId')),
        { decision: String(data.get('decision')), evidenciaConfirmada: data.get('evidenciaConfirmada') === 'on',
          motivo: String(data.get('motivo')) }));
    }}>
      <h3>Revisar propuesta ajena</h3>
      <div className="form-field"><label>ID de propuesta <input name="propuestaId" required value={proposalId}
        onChange={event => setProposalId(event.target.value)} /></label></div>
      <div className="form-field"><label>Decisión <select name="decision"><option value="APROBAR">Aprobar</option>
        <option value="RECHAZAR">Rechazar</option></select></label></div>
      <label className="check-field"><input name="evidenciaConfirmada" type="checkbox" /> Evidencia comprobada</label>
      <div className="form-field"><label>Motivo <input name="motivo" maxLength={500} required /></label></div>
      <div className="card-actions"><button disabled={busy}>Registrar revisión</button></div>
    </form>}
  </section>;
}
