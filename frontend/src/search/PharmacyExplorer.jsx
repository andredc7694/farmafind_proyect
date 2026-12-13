import React, { useEffect, useState } from 'react';
import { MapPin, Shield } from 'lucide-react';
import { createGeolocationClient } from '../geolocation/geolocation-client.js';
import { PharmacyMap } from '../geolocation/PharmacyMap.jsx';
import { PharmacyDirections } from '../geolocation/PharmacyDirections.jsx';
import { PublicOpeningHours, usePublicOpeningHours } from '../geolocation/OpeningHours.jsx';
import { F07_MAP_SOURCE } from '../geolocation/map-source.js';
import { Button, EmptyState } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { cityLocation } from './search-location.js';

export const RADIUS_OPTIONS = Object.freeze([5, 10, 20]);

const defaultGeoClient = createGeolocationClient();

/**
 * Spec 037 (Fase 2 · Opción A): exploración de farmacias verificadas sin medicamento en vista Mapa
 * dentro de Buscar medicamentos. Usa los endpoints F07 existentes sin campos de latitud/longitud manuales.
 */
export function PharmacyExplorer({
  location,
  onChooseLocation,
  onQuickCity,
  geoClient = defaultGeoClient,
  loadLeaflet,
  now,
  home = false,
  onUseLocation,
}) {
  const [radiusKm, setRadiusKm] = useState(10);
  const [status, setStatus] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const hours = usePublicOpeningHours(result?.farmacias?.map(item => item.farmaciaId) ?? []);

  useEffect(() => {
    if (!location) {
      setResult(null);
      setStatus('idle');
      setError('');
      return undefined;
    }
    let active = true;
    setStatus('loading');
    setError('');
    geoClient
      .searchNearby({ latitude: location.latitude, longitude: location.longitude, radiusKm })
      .then(data => {
        if (!active) return;
        setResult(data);
        setStatus('ready');
      })
      .catch(cause => {
        if (!active) return;
        setResult(null);
        setStatus('error');
        setError(cause instanceof Error ? cause.message : 'No se pudieron consultar las farmacias cercanas.');
      });
    return () => { active = false; };
  }, [location?.latitude, location?.longitude, location?.label, radiusKm, geoClient]);

  const pharmacies = result?.farmacias ?? [];
  const verifiedCount = pharmacies.filter(
    item => item.ubicacionVerificada && Number.isFinite(item.latitud) && Number.isFinite(item.longitud),
  ).length;

  return (
    <section className="pharmacy-explorer" aria-label="Farmacias cercanas en el mapa">
      <div className="pharmacy-explorer-head">
        <div>
          {!home && <h2>Farmacias verificadas cercanas</h2>}
          <p className="field-hint">
            Tu ubicación se usa solo para esta consulta y no se guarda. La distancia es lineal estimada, no una ruta.
          </p>
        </div>
        {(location || !home) && <div className="radius-selector" role="group" aria-label="Radio de búsqueda">
          {RADIUS_OPTIONS.map(km => (
            <button
              type="button"
              className="ff-btn ff-btn--secondary ff-btn--sm"
              key={km}
              aria-pressed={radiusKm === km}
              onClick={() => setRadiusKm(km)}
            >
              {km} km
            </button>
          ))}
        </div>}
      </div>

      {!location && (
        <div className="surface-card pharmacy-explorer-prompt">
          <MapPin className="pharmacy-prompt-art" size={48} aria-hidden="true" />
          <p>Comparte tu ubicación o elige un distrito para ver farmacias cercanas.</p>
          <div className="card-actions">
            {home ? <><Button onClick={onUseLocation}>Usar mi ubicación</Button><Button variant="secondary" onClick={onChooseLocation}>Elegir distrito</Button></> : <Button onClick={onChooseLocation}>Elegir ubicación</Button>}
            {!home && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                const ayacucho = cityLocation('Ayacucho');
                if (ayacucho && onQuickCity) onQuickCity(ayacucho);
              }}
            >
              Ver farmacias en Ayacucho
            </button>)}
          </div>
        </div>
      )}

      {error && <p role="alert">{error}</p>}

      {status === 'loading' && (
        <div className="offer-grid" aria-busy="true" aria-label="Cargando farmacias cercanas">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      )}

      {location && status === 'ready' && result && (
        <div className={`pharmacy-explorer-body${home ? ' pharmacy-explorer-body--home' : ''}`} aria-live="polite">
          <p className="notice">{result.aviso}</p>
          {verifiedCount > 0 && (
            <div className="pharmacy-explorer-map">
              <p className="map-privacy">
                <Shield size={14} strokeWidth={2} aria-hidden="true" />{' '}
                El mapa usa imágenes de {F07_MAP_SOURCE.name}: el proveedor recibe tu IP y la zona visible de farmacias públicas, no tu posición personal.
              </p>
              <PharmacyMap pharmacies={pharmacies} loadLeaflet={loadLeaflet} />
            </div>
          )}

          {pharmacies.length === 0 ? (
            <EmptyState title="Sin farmacias en este radio" illustration="search">
              No encontramos farmacias públicas a {radiusKm} km de {location.label}. Prueba ampliar el radio a 20 km o elegir otro lugar.
            </EmptyState>
          ) : (
            <ul className="offer-grid">
              {pharmacies.map(pharmacy => (
                <li className="offer" key={pharmacy.farmaciaId}>
                  <div className="offer-head-row">
                    <h3>{pharmacy.nombre}</h3>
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
                  <PublicOpeningHours days={hours[pharmacy.farmaciaId]} now={now} />
                  {pharmacy.distanciaLinealKm !== undefined && (
                    <p className="nearby-distance">
                      Distancia lineal estimada: {pharmacy.distanciaLinealKm.toFixed(2)} km
                    </p>
                  )}
                  {!pharmacy.ubicacionVerificada && (
                    <p className="offer-unverified">Ubicación en revisión; sin distancia ni marcador.</p>
                  )}
                  <PharmacyDirections pharmacy={pharmacy} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
