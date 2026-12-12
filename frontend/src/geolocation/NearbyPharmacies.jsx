import React, { useState } from 'react';
import { Map, MapPin, Navigation, Shield } from 'lucide-react';
import { createGeolocationClient } from './geolocation-client.js';
import { PharmacyMap } from './PharmacyMap.jsx';
import { PharmacyDirections } from './PharmacyDirections.jsx';
import { F07_MAP_SOURCE } from './map-source.js';
import { EmptyState } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { PublicOpeningHours, usePublicOpeningHours } from './OpeningHours.jsx';

function devicePosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Ubicación no disponible')); return; }
    navigator.geolocation.getCurrentPosition(
      position => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      reject,
      { enableHighAccuracy: false, maximumAge: 0, timeout: 8000 },
    );
  });
}

/**
 * F07 / Spec 037 (Fase 2 · T014): búsqueda pública de farmacias cercanas sin avisos TEST/DEMO,
 * con tarjetas Arctic Cyan, consentimiento unificado de mapa y esqueletos de carga.
 */
export function NearbyPharmacies({ client = createGeolocationClient(), getPosition = devicePosition, loadLeaflet }) {
  const [city, setCity] = useState('');
  const [term, setTerm] = useState(() => {
    try { return (new URLSearchParams(window.location.search).get('q') ?? '').slice(0, 120); }
    catch { return ''; }
  });
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const [radius, setRadius] = useState('10');
  const [device, setDevice] = useState(null);
  const [result, setResult] = useState(null);
  const hours = usePublicOpeningHours(result?.farmacias?.map(pharmacy => pharmacy.farmaciaId) ?? []);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [showMap, setShowMap] = useState(false);

  async function requestPosition() {
    setMessage('');
    try {
      const position = await getPosition();
      setDevice(position);
      setMessage('Ubicación temporal disponible para esta consulta.');
    } catch {
      setDevice(null);
      setMessage('No se obtuvo permiso. Puedes buscar por ciudad o introducir coordenadas manualmente.');
    }
  }

  function clearPosition() {
    setDevice(null); setResult(null); setShowMap(false);
    setMessage('Ubicación temporal borrada. Puedes continuar por ciudad.');
  }

  async function submit(event) {
    event.preventDefault();
    setStatus('loading'); setMessage(''); setResult(null); setShowMap(false);
    try {
      let data;
      if (device || manualLatitude !== '' || manualLongitude !== '') {
        if (!device && (manualLatitude === '' || manualLongitude === '')) throw new Error('Introduce ambas coordenadas manuales.');
        const latitude = device?.latitude ?? Number(manualLatitude);
        const longitude = device?.longitude ?? Number(manualLongitude);
        data = await client.searchNearby({ latitude, longitude, radiusKm: Number(radius), term: term.trim() || undefined });
      } else {
        if (city.trim().length < 2) throw new Error('Escribe una ciudad de al menos dos caracteres.');
        data = await client.searchCity({ city: city.trim(), term: term.trim() || undefined });
      }
      setResult(data); setStatus('ready');
    } catch (error) { setStatus('error'); setMessage(error.message); }
  }

  return (
    <main className="bootstrap search" aria-labelledby="geo-title">
      <p className="eyebrow">FarmaFind</p>
      <h1 id="geo-title">Farmacias cercanas</h1>
      <p className="search-subtitle">
        Busca por ciudad o comparte tu ubicación solo para esta consulta. La distancia es lineal estimada, no una ruta.
      </p>

      <form className="search-form" onSubmit={submit}>
        <div className="search-filters">
          <label htmlFor="geo-city">Ciudad
            <input
              id="geo-city"
              value={city}
              onChange={event => setCity(event.target.value)}
              minLength="2"
              maxLength="120"
              autoComplete="address-level2"
              placeholder="Ej.: Ayacucho"
            />
          </label>
          <label htmlFor="geo-product">Producto público (opcional)
            <input
              id="geo-product"
              value={term}
              onChange={event => setTerm(event.target.value)}
              minLength="2"
              maxLength="120"
              placeholder="Ej.: paracetamol"
            />
          </label>
        </div>

        <div className="search-filters">
          <label htmlFor="geo-lat">Latitud manual (opcional)
            <input
              id="geo-lat"
              type="number"
              step="any"
              min="-90"
              max="90"
              value={manualLatitude}
              onChange={event => setManualLatitude(event.target.value)}
            />
          </label>
          <label htmlFor="geo-lon">Longitud manual (opcional)
            <input
              id="geo-lon"
              type="number"
              step="any"
              min="-180"
              max="180"
              value={manualLongitude}
              onChange={event => setManualLongitude(event.target.value)}
            />
          </label>
          <label htmlFor="geo-radius">Radio (km)
            <input
              id="geo-radius"
              type="number"
              min="1"
              max="50"
              step="1"
              value={radius}
              onChange={event => setRadius(event.target.value)}
            />
          </label>
        </div>

        <div className="card-actions">
          <button type="button" className="secondary-button" onClick={requestPosition}>
            <Navigation size={16} strokeWidth={2} aria-hidden="true" />
            <span>Usar mi ubicación una vez</span>
          </button>
          {device && (
            <button type="button" className="secondary-button" onClick={clearPosition}>
              Borrar mi ubicación
            </button>
          )}
          <button type="submit" disabled={status === 'loading'}>
            {status === 'loading' ? 'Buscando…' : 'Buscar farmacias'}
          </button>
        </div>
      </form>

      {message && <p role="alert">{message}</p>}

      {status === 'loading' && (
        <section aria-busy="true" aria-label="Buscando farmacias">
          <div className="offer-grid">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </div>
        </section>
      )}

      {result && status !== 'loading' && (
        <section aria-live="polite">
          <p className="notice">{result.aviso}</p>
          {result.farmacias.some(value => value.ubicacionVerificada && Number.isFinite(value.latitud) && Number.isFinite(value.longitud)) && (
            <div className="map-consent">
              <div className="map-consent-head">
                <Shield size={18} strokeWidth={2} aria-hidden="true" />
                <p>
                  El mapa usa teselas de {F07_MAP_SOURCE.name}. Al cargarlo, el proveedor recibirá tu IP y el área visible de farmacias públicas. No se enviará tu posición personal precisa. Consulta su{' '}
                  <a href={F07_MAP_SOURCE.privacy} target="_blank" rel="noopener noreferrer">política de privacidad</a>.
                </p>
              </div>
              <button type="button" onClick={() => setShowMap(value => !value)}>
                <Map size={16} strokeWidth={2} aria-hidden="true" />
                <span>{showMap ? 'Ocultar mapa' : 'Cargar mapa de OpenStreetMap'}</span>
              </button>
            </div>
          )}

          {showMap && <PharmacyMap pharmacies={result.farmacias} loadLeaflet={loadLeaflet} />}

          {result.farmacias.length === 0 ? (
            <EmptyState title="Sin farmacias públicas" illustration="search">
              <span>No hay farmacias públicas para esta consulta.</span> Prueba con otra ciudad o un radio distinto.
            </EmptyState>
          ) : (
            <ul className="offer-grid">
              {result.farmacias.map(pharmacy => (
                <li className="offer" key={pharmacy.farmaciaId}>
                  <div className="offer-head-row">
                    <h2>{pharmacy.nombre}</h2>
                    {pharmacy.ubicacionVerificada ? (
                      <StatusBadge tone="success">Ubicación verificada</StatusBadge>
                    ) : (
                      <StatusBadge tone="warning">Ubicación en revisión</StatusBadge>
                    )}
                  </div>
                  <p className="nearby-address">
                    <MapPin size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{pharmacy.direccion}</span>
                  </p>
                  <PublicOpeningHours days={hours[pharmacy.farmaciaId]} />
                  {pharmacy.distanciaLinealKm !== undefined && (
                    <p className="nearby-distance">Distancia lineal estimada: {pharmacy.distanciaLinealKm.toFixed(2)} km</p>
                  )}
                  {!pharmacy.ubicacionVerificada && (
                    <p className="offer-unverified">Ubicación en revisión; sin distancia ni marcador.</p>
                  )}
                  {pharmacy.ofertas?.map(offer => (
                    <p className="nearby-offer" key={offer.productoId}>
                      Oferta pública referencial: <strong>S/ {(offer.precioCentavos / 100).toFixed(2)}</strong>
                      {' · '}revisada {new Date(offer.revisadoEn).toLocaleString('es-PE')}
                    </p>
                  ))}
                  <PharmacyDirections pharmacy={pharmacy} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
