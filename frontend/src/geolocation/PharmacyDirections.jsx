import React from 'react';
import { ExternalLink, Map } from 'lucide-react';

/** Voluntary destination-only link. No visitor origin, route or travel time is fabricated. */
export function PharmacyDirections({ pharmacy, compact = false }) {
  if (!pharmacy.ubicacionVerificada || !Number.isFinite(pharmacy.latitud) || !Number.isFinite(pharmacy.longitud)) {
    return <p className="offer-meta">Consulta la dirección textual de la farmacia para llegar.</p>;
  }
  const url = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(pharmacy.latitud)}&mlon=${encodeURIComponent(pharmacy.longitud)}#map=16/${pharmacy.latitud}/${pharmacy.longitud}`;
  if (compact) {
    return (
      <a className="ff-btn ff-btn--secondary" href={url} target="_blank" rel="noopener noreferrer" aria-label="Cómo llegar (abre OpenStreetMap)">
        <Map size={16} strokeWidth={2} aria-hidden="true" />
        <span>Cómo llegar</span>
      </a>
    );
  }
  return (
    <p className="pharmacy-directions">
      <a href={url} target="_blank" rel="noopener noreferrer">
        <span>Ver destino en OpenStreetMap (se abre solo al pulsar)</span>
        <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
      </a>
    </p>
  );
}
