import React from 'react';
import { describeToday } from './today-hours.js';
import { DOSAGE_FORM_LABELS } from '../inventory/catalog-proposals-client.js';
import { formatSaleOption, formatUnitRefPrice } from '../shared/fractional-format.js';

export const money = cents => `S/ ${(cents / 100).toFixed(2)}`;
export const reservationHref = offer =>
  `/reservations?pharmacyId=${encodeURIComponent(offer.farmacia.id)}&medicationId=${encodeURIComponent(offer.medicamento.id)}`;

/**
 * F03.1/F02.2/Spec 036c: tarjeta de un resultado. Muestra opciones reales publicadas y precio unitario de referencia.
 */
export function OfferCard({ offer, days, comparables, gapCents, compared, compareDisabled, onCompare, selected, onSelect, showMapButton, now }) {
  const located = offer.farmacia.ubicacion !== null && offer.farmacia.ubicacion !== undefined;
  const med = offer.medicamento;
  const formLabel = med.formaFarmaceutica ? (DOSAGE_FORM_LABELS[med.formaFarmaceutica] ?? med.formaFarmaceutica) : '';
  const identityBits = [med.marca, med.laboratorio, formLabel].filter(Boolean);
  const saleOptions = Array.isArray(offer.opcionesVenta) && offer.opcionesVenta.length > 0 ? offer.opcionesVenta : null;
  const unitRefText = offer.precioUnitarioRefCentavos !== undefined && offer.precioUnitarioRefCentavos !== null
    ? formatUnitRefPrice(offer.precioUnitarioRefCentavos)
    : '';
  return <li className={`offer${selected ? ' is-selected' : ''}`} data-pharmacy={offer.farmacia.id} aria-current={selected ? 'true' : undefined}>
    <h2 className="offer-pharmacy">{offer.farmacia.nombre}</h2>
    <p className="offer-product"><strong>{med.nombreComercial}</strong> · {med.principioActivo} · {med.concentracion} · {med.presentacion}</p>
    {identityBits.length > 0 && <p className="offer-identity">{identityBits.join(' · ')}</p>}
    {saleOptions ? (
      <div className="offer-options">
        <ul aria-label="Opciones de venta disponibles">
          {saleOptions.map(opt => <li key={opt.nivel} className="offer-option-item">{formatSaleOption(opt)}</li>)}
        </ul>
        {unitRefText && <p className="offer-unit-ref"><small>{unitRefText}</small></p>}
      </div>
    ) : (
      <p className="offer-price">{money(offer.precioReferencialCentavos)}</p>
    )}
    <ul className="offer-facts">
      {offer.distanciaKm !== null && offer.distanciaKm !== undefined && <li>A {offer.distanciaKm.toFixed(1)} km aprox.</li>}
      <li>{describeToday(days, now)}</li>
      <li>{offer.farmacia.direccion}</li>
      {!located && <li className="offer-unverified">Ubicación no verificada</li>}
    </ul>
    {comparables.length > 0 && <p className="comparables">{gapCents === 0 ? 'Es el precio más bajo de esta página. ' : `${money(gapCents)} más que el más bajo de esta página. `}
      También en: {comparables.map(other => `${other.pharmacy} (${money(other.priceCents)})`).join(', ')}.</p>}
    <p className="offer-meta">Disponible · revisado {new Date(offer.ultimaRevision).toLocaleString('es-PE')}</p>
    <div className="offer-actions">
      <a className="button-link" href={reservationHref(offer)}>Reservar</a>
      {showMapButton && located && <button type="button" onClick={() => onSelect(offer.farmacia.id)} aria-pressed={selected}>Ver en el mapa</button>}
      <label className="compare-select"><input type="checkbox" checked={compared} disabled={compareDisabled} onChange={onCompare} /> Comparar</label>
    </div>
  </li>;
}
