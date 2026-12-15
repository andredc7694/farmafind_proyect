import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import { describeToday } from './today-hours.js';
import { formatSaleOption } from '../shared/fractional-format.js';
import { chosenOption, levelName, presentationLine, saleOptionsOf, unitCentsOf, unitSoles } from './offer-view.js';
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

const hoursTone = label => (label.startsWith('Abierto') ? 'open' : label === 'Horario no publicado' ? 'unknown' : 'closed');

/**
 * F03.1/F02.2/Spec 036c/Spec 037 (búsqueda v2): tarjeta compacta. Nombre y presentación, precio de la
 * forma elegida, una línea de datos y las acciones. La forma elegida puede controlarla la lista.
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
  level,
  onLevelChange,
  now,
}) {
  const located = offer.farmacia.ubicacion !== null && offer.farmacia.ubicacion !== undefined;
  const med = offer.medicamento;
  const saleOptions = saleOptionsOf(offer);
  const [ownLevel, setOwnLevel] = useState(null);
  const chosen = chosenOption(offer, level ?? ownLevel);
  const unit = unitCentsOf(offer, chosen?.nivel);
  const price = chosen ? chosen.precioCentavos : offer.precioReferencialCentavos;
  const pack = chosen ? Number(chosen.unidadesPorNivel ?? 1) : null;
  const todayLabel = describeToday(days, now);
  const choose = next => { setOwnLevel(next); onLevelChange?.(next); };

  return (
    <li className={`offer offer-card${selected ? ' is-selected' : ''}${compared ? ' is-compared' : ''}`} data-pharmacy={offer.farmacia.id} aria-current={selected ? 'true' : undefined}>
      <div className="offer-visual">
        <DosageFormIllustration formaFarmaceutica={med.formaFarmaceutica} size={40} />
      </div>
      <div className="offer-title">
        <h2 className="offer-name">{med.nombreComercial}</h2>
        <p className="offer-presentation">{presentationLine(med)}</p>
      </div>
      <p className="offer-price-block">
        <strong className="offer-price">{money(price)}</strong>
        {unit !== null && (pack === null || pack > 1) && <span className="offer-unit">{unitSoles(unit)} c/u</span>}
        {pack === 1 && <span className="offer-unit">precio por unidad</span>}
        {chosen && <span className="offer-form">{levelName(chosen)}</span>}
      </p>

      {saleOptions && (
        <div className="offer-options">
          {saleOptions.length > 1 ? (
            <ul className="offer-options-list" aria-label="Opciones de venta disponibles">
              {saleOptions.map(opt => (
                <li key={opt.nivel} className="offer-option-item">
                  <button type="button" aria-label={formatSaleOption(opt)} aria-pressed={chosen?.nivel === opt.nivel} onClick={() => choose(opt.nivel)}>
                    {levelName(opt)} <b>{money(opt.precioCentavos)}</b>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="offer-only">Solo se vende por {levelName(saleOptions[0]).toLowerCase()}</p>
          )}
        </div>
      )}

      <ul className="offer-facts">
        <li><strong className="offer-pharmacy">{offer.farmacia.nombre}</strong></li>
        <li><StatusBadge tone="success">Disponible</StatusBadge></li>
        <li className={`offer-hours is-${hoursTone(todayLabel)}`}>
          {Array.isArray(days) && days.length > 0 ? (
            <PublicOpeningHours days={days} now={now} summaryLabel={todayLabel} />
          ) : (
            <span className="offer-hours-chip">
              <Clock size={14} strokeWidth={2} aria-hidden="true" />
              <span>{todayLabel}</span>
            </span>
          )}
        </li>
        {offer.distanciaKm !== null && offer.distanciaKm !== undefined && <li>A {offer.distanciaKm.toFixed(1)} km aprox.</li>}
        <li>{offer.farmacia.direccion}</li>
        <li>{updatedLabel(offer.ultimaRevision, now)}</li>
        {!located && (
          <li className="offer-unverified">
            <StatusBadge tone="warning">Ubicación no verificada</StatusBadge>
          </li>
        )}
      </ul>

      {comparables.length > 0 && (
        <p className="comparables">
          {gapCents === 0 ? 'Es el precio más bajo de los resultados cargados. ' : `${money(gapCents)} más que el más bajo de los resultados cargados. `}
          También en: {comparables.map(other => `${other.pharmacy} (${money(other.priceCents)})`).join(', ')}.
        </p>
      )}

      <div className="offer-actions">
        <a className="ff-btn ff-btn--primary" href={reservationHref(offer, chosen?.nivel)}>
          {chosen ? `Reservar ${levelName(chosen).toLowerCase()}` : 'Reservar'}
        </a>
        {showMapButton && located && (
          <button type="button" className="ff-btn ff-btn--secondary" onClick={() => onSelect(offer.farmacia.id)} aria-pressed={selected}>
            Ver farmacia
          </button>
        )}
        {located && (
          <PharmacyDirections
            compact
            pharmacy={{ ubicacionVerificada: true, latitud: offer.farmacia.ubicacion.latitud, longitud: offer.farmacia.ubicacion.longitud }}
          />
        )}
        <label className="compare-select">
          <input type="checkbox" checked={compared} disabled={compareDisabled} onChange={onCompare} />
          {' '}Comparar
        </label>
      </div>
    </li>
  );
}
