import React, { useEffect, useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { buildPreference, preferenceChoices } from './preference.js';
import { capitalizeLabel, formatSaleOption, formatSoles, formatUnitRefPrice } from '../shared/fractional-format.js';
import { DosageFormIllustration } from '../design/illustrations/DosageFormIllustration.jsx';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * F04 / Spec 036c / Spec 037 (Fase 3 · T023): formulario de solicitud de reserva con ilustración
 * de forma farmacéutica, selector destacado de nivel (caja/blíster/unidad) y precio congelado.
 */
export function CreateReservation({
  pharmacyId,
  medicationId: initialMedicationId = '',
  onCreate,
  loadOfferOptions,
  busy,
}) {
  const [medicationId, setMedicationId] = useState(initialMedicationId);
  const [quantity, setQuantity] = useState('1');
  const [saleLevel, setSaleLevel] = useState('ENVASE');
  const [offerInfo, setOfferInfo] = useState(null);
  const [optionsError, setOptionsError] = useState('');
  const [kind, setKind] = useState('none');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!loadOfferOptions || !pharmacyId || !UUID_RE.test(pharmacyId) || !UUID_RE.test(medicationId)) {
      setOfferInfo(null);
      setOptionsError('');
      return undefined;
    }
    let active = true;
    setOptionsError('');
    loadOfferOptions(pharmacyId, medicationId)
      .then(offer => {
        if (!active) return;
        setOfferInfo(offer);
        const opts = Array.isArray(offer?.opcionesVenta) ? offer.opcionesVenta : [];
        if (opts.length > 0 && !opts.some(o => o.nivel === saleLevel)) {
          setSaleLevel(opts[0].nivel);
        }
      })
      .catch(() => {
        if (!active) return;
        setOfferInfo(null);
        setOptionsError('No se pudieron cargar las opciones de venta disponibles para esta oferta.');
      });
    return () => { active = false; };
  }, [pharmacyId, medicationId, loadOfferOptions]); // eslint-disable-line react-hooks/exhaustive-deps

  const saleOptions = Array.isArray(offerInfo?.opcionesVenta) && offerInfo.opcionesVenta.length > 0
    ? offerInfo.opcionesVenta
    : null;
  const selectedOption = saleOptions?.find(o => o.nivel === saleLevel) ?? saleOptions?.[0] ?? null;
  const numericQty = Math.max(1, Number(quantity) || 1);

  return (
    <form
      className="surface-card create-reservation-card"
      onSubmit={e => {
        e.preventDefault();
        const preference = buildPreference({ kind, start, end });
        if (!preference.ok) { setProblem(preference.error); return; }
        setProblem('');
        if (saleOptions) {
          void onCreate(medicationId, Number(quantity), preference.value, selectedOption?.nivel ?? saleLevel);
        } else {
          void onCreate(medicationId, Number(quantity), preference.value);
        }
      }}
    >
      <div className="section-title-row">
        <PackageCheck size={20} strokeWidth={2} aria-hidden="true" />
        <h3>Solicitar reserva</h3>
      </div>
      <p className="field-hint">
        La farmacia confirmará físicamente la disponibilidad. El vencimiento se mostrará cuando la farmacia confirme.
      </p>

      {offerInfo?.medicamento && (
        <div className="reservation-offer-banner">
          <div className="offer-visual">
            <DosageFormIllustration formaFarmaceutica={offerInfo.medicamento.formaFarmaceutica} size={46} />
          </div>
          <div>
            <strong>{offerInfo.medicamento.nombreComercial}</strong>
            <p className="field-hint">
              {offerInfo.medicamento.concentracion} · {offerInfo.medicamento.presentacion}
            </p>
          </div>
        </div>
      )}

      <label htmlFor="reservation-medication">Identificador del medicamento</label>
      <input id="reservation-medication" required value={medicationId} onChange={e => setMedicationId(e.target.value)} />

      {saleOptions && (
        <div className="reservation-level-box">
          <label htmlFor="reservation-sale-level">Presentación o nivel de venta</label>
          <select id="reservation-sale-level" value={selectedOption?.nivel ?? saleLevel} onChange={e => setSaleLevel(e.target.value)}>
            {saleOptions.map(opt => (
              <option key={opt.nivel} value={opt.nivel}>{formatSaleOption(opt)}</option>
            ))}
          </select>
          <div className="reservation-level-pills" role="group" aria-label="Elegir presentación rápida">
            {saleOptions.map(opt => (
              <button
                type="button"
                key={opt.nivel}
                className="secondary-button"
                aria-pressed={(selectedOption?.nivel ?? saleLevel) === opt.nivel}
                onClick={() => setSaleLevel(opt.nivel)}
              >
                <span>{capitalizeLabel(opt.etiqueta)}{opt.unidadesPorNivel > 1 ? ` ×${opt.unidadesPorNivel}` : ''}</span>
                {' · '}
                <strong>{formatSoles(opt.precioCentavos)}</strong>
              </button>
            ))}
          </div>
          {selectedOption && (
            <p className="reservation-price-summary" role="status">
              Precio del momento: <strong>{formatSoles(selectedOption.precioCentavos)}</strong>
              {' · '}Total por {numericQty}: <strong>{formatSoles(selectedOption.precioCentavos * numericQty)}</strong>
              {selectedOption.unidadesPorNivel > 1 && <> · {formatUnitRefPrice(selectedOption.precioUnitarioRefCentavos)}</>}
            </p>
          )}
        </div>
      )}

      {optionsError && <p className="notice" role="status">{optionsError}</p>}

      <label htmlFor="reservation-quantity">Cantidad</label>
      <input
        id="reservation-quantity"
        type="number"
        min="1"
        max="1000"
        step="1"
        required
        value={quantity}
        onChange={e => setQuantity(e.target.value)}
      />

      <label htmlFor="reservation-preference">¿Cuándo crees que podrías recoger? (opcional)</label>
      <select id="reservation-preference" value={kind} onChange={e => setKind(e.target.value)}>
        {preferenceChoices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>

      {kind === 'window' && (
        <div className="search-filters">
          <label htmlFor="reservation-start">Desde (hora de hoy)
            <input id="reservation-start" type="time" value={start} onChange={e => setStart(e.target.value)} />
          </label>
          <label htmlFor="reservation-end">Hasta (hora de hoy)
            <input id="reservation-end" type="time" value={end} onChange={e => setEnd(e.target.value)} />
          </label>
        </div>
      )}

      {kind !== 'none' && (
        <p className="field-hint">Es solo una orientación para la farmacia: no es una cita y no cambia el vencimiento de la reserva.</p>
      )}
      {problem && <p className="notice-error" role="alert">{problem}</p>}

      <button type="submit" disabled={busy || !pharmacyId}>
        {busy ? 'Procesando solicitud…' : 'Solicitar reserva'}
      </button>
    </form>
  );
}
