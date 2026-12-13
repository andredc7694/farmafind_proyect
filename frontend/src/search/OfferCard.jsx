import React, { useState } from 'react';
import { Clock, MapPin, Navigation } from 'lucide-react';
import { describeToday } from './today-hours.js';
import { DOSAGE_FORM_LABELS } from '../inventory/catalog-proposals-client.js';
import { formatSaleOption, formatUnitRefPrice } from '../shared/fractional-format.js';
import { DosageFormIllustration } from '../design/illustrations/DosageFormIllustration.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { PublicOpeningHours } from '../geolocation/OpeningHours.jsx';
import { PharmacyDirections } from '../geolocation/PharmacyDirections.jsx';

export const money = cents => `S/ ${(cents / 100).toFixed(2)}`;
export const reservationHref = (offer, level) =>
  `/reservations?pharmacyId=${encodeURIComponent(offer.farmacia.id)}&medicationId=${encodeURIComponent(offer.medicamento.id)}${level ? `&saleLevel=${encodeURIComponent(level)}` : ''}`;

function updatedLabel(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha de actualización no disponible';
  const fmt = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit' });
  return fmt.format(date) === fmt.format(now) && date.getFullYear() === now.getFullYear() ? 'Actualizado hoy' : `Actualizado el ${fmt.format(date)}`;
}

/**
 * F03.1/F02.2/Spec 036c/Spec 037 (Fase 2 · T012): tarjeta de resultado con ilustración SVG
 * por forma farmacéutica, chips de venta fraccionada y equivalencia unitaria referencial.
 */
export function OfferCard({
  offer,
  days,
  comparables,
  gapCents,
  compared,
  compareDisabled,
  onCompare,
  selected,
  onSelect,
  showMapButton,
  now,
}) {
  const located = offer.farmacia.ubicacion !== null && offer.farmacia.ubicacion !== undefined;
  const med = offer.medicamento;
  const formLabel = med.formaFarmaceutica ? (DOSAGE_FORM_LABELS[med.formaFarmaceutica] ?? med.formaFarmaceutica) : '';
  const identityBits = [med.marca, med.laboratorio, formLabel].filter(Boolean);
  const saleOptions = Array.isArray(offer.opcionesVenta) && offer.opcionesVenta.length > 0 ? offer.opcionesVenta : null;
  const unitPrice = opt => opt.precioUnitarioRefCentavos != null && Number.isFinite(Number(opt.precioUnitarioRefCentavos)) ? Number(opt.precioUnitarioRefCentavos) :
    (Number(opt.unidadesPorNivel) > 0 && Number.isFinite(Number(opt.precioCentavos)) ? Number(opt.precioCentavos) / Number(opt.unidadesPorNivel) : Infinity);
  const best = saleOptions?.reduce((a, b) => unitPrice(b) < unitPrice(a) ? b : a, saleOptions[0]) ?? null;
  const [chosenLevel, setChosenLevel] = useState(() => best?.nivel ?? null);
  const chosen = saleOptions?.find(option => option.nivel === chosenLevel) ?? best;
  const unit = chosen ? unitPrice(chosen) : offer.precioUnitarioRefCentavos;
  const unitRefText = unit != null && Number.isFinite(Number(unit)) ? formatUnitRefPrice(unit) : '';

  return (
    <li className={`offer${selected ? ' is-selected' : ''}`} data-pharmacy={offer.farmacia.id} aria-current={selected ? 'true' : undefined}>
      <div className="offer-header">
        <div className="offer-visual">
          <DosageFormIllustration formaFarmaceutica={med.formaFarmaceutica} size={48} />
        </div>
        <div className="offer-head-text">
          <div className="offer-head-row">
            <h2 className="offer-pharmacy">{offer.farmacia.nombre}</h2>
            <StatusBadge tone="success">Disponible</StatusBadge>
          </div>
          <p className="offer-product">
            <strong>{med.nombreComercial}</strong> · {med.principioActivo} · {med.concentracion} · {med.presentacion}
          </p>
          {identityBits.length > 0 && <p className="offer-identity">{identityBits.join(' · ')}</p>}
        </div>
      </div>

      {saleOptions ? (
        <div className="offer-options">
          <ul className="offer-options-list" aria-label="Opciones de venta disponibles">
            {saleOptions.map(opt => (
              <li key={opt.nivel} className={`offer-option-item offer-option-item--${String(opt.nivel ?? '').toLowerCase()}`}>
                <button type="button" aria-pressed={chosen?.nivel === opt.nivel} onClick={() => setChosenLevel(opt.nivel)}>{formatSaleOption(opt)}</button>
              </li>
            ))}
          </ul>
          {unitRefText && (
            <p className="offer-unit-ref">
              <small>{unitRefText}</small>
            </p>
          )}
        </div>
      ) : (
        <p className="offer-price">{money(offer.precioReferencialCentavos)}</p>
      )}

      <ul className="offer-facts">
        {offer.distanciaKm !== null && offer.distanciaKm !== undefined && (
          <li>
            <Navigation size={14} strokeWidth={2} aria-hidden="true" />
            <span>A {offer.distanciaKm.toFixed(1)} km aprox.</span>
          </li>
        )}
        <li>
          {Array.isArray(days) && days.length > 0 ? (
            <PublicOpeningHours days={days} now={now} summaryLabel={describeToday(days, now)} />
          ) : (
            <>
              <Clock size={14} strokeWidth={2} aria-hidden="true" />
              <span>{describeToday(days, now)}</span>
            </>
          )}
        </li>
        <li>
          <MapPin size={14} strokeWidth={2} aria-hidden="true" />
          <span>{offer.farmacia.direccion}</span>
        </li>
        {!located && (
          <li className="offer-unverified">
            <StatusBadge tone="warning">Ubicación no verificada</StatusBadge>
          </li>
        )}
      </ul>

      {located && (
        <PharmacyDirections
          pharmacy={{
            ubicacionVerificada: true,
            latitud: offer.farmacia.ubicacion.latitud,
            longitud: offer.farmacia.ubicacion.longitud,
          }}
        />
      )}

      {comparables.length > 0 && (
        <p className="comparables">
          {gapCents === 0 ? 'Es el precio más bajo de esta página. ' : `${money(gapCents)} más que el más bajo de esta página. `}
          También en: {comparables.map(other => `${other.pharmacy} (${money(other.priceCents)})`).join(', ')}.
        </p>
      )}

      <p className="offer-meta">{updatedLabel(offer.ultimaRevision, now)}</p>

      <div className="offer-actions">
        {showMapButton && located && (
          <button type="button" className="ff-btn ff-btn--secondary" onClick={() => onSelect(offer.farmacia.id)} aria-pressed={selected}>
            Ver farmacia
          </button>
        )}
        <a className="ff-btn ff-btn--primary" href={reservationHref(offer, chosen?.nivel)}>Reservar</a>
        <label className="compare-select">
          <input type="checkbox" checked={compared} disabled={compareDisabled} onChange={onCompare} />
          {' '}Comparar
        </label>
      </div>
    </li>
  );
}
