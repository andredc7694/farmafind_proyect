import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { chosenOption, levelName, presentationLine, unitCentsOf, unitSoles } from './offer-view.js';
import { reservationHref } from './OfferCard.jsx';

export const MAX_COMPARED = 3;

/** Bandeja fija abajo con las ofertas marcadas. `items`: [{ key, offer, level }]. */
export function CompareTray({ items, overLimit = false, onRemove, onClear, onOpen }) {
  return (
    <section className="compare-tray" aria-label="Comparación">
      <p className="compare-tray__title" role="status">
        Comparando {items.length}
        {items.length < 2 && <small>Marca otra oferta para comparar.</small>}
        {items.length >= MAX_COMPARED && !overLimit && <small>Máximo {MAX_COMPARED}.</small>}
      </p>
      {overLimit && <p className="compare-tray__warning" role="alert">Solo puedes comparar {MAX_COMPARED} ofertas. Quita una para añadir otra.</p>}
      <ul className="compare-tray__items">
        {items.map(({ key, offer }) => (
          <li key={key}>
            <span>{offer.medicamento.nombreComercial} · {offer.farmacia.nombre}</span>
            <button type="button" aria-label={`Quitar ${offer.medicamento.nombreComercial} de ${offer.farmacia.nombre}`} onClick={() => onRemove(key)}>
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="compare-tray__actions">
        <button type="button" className="ff-btn ff-btn--secondary" onClick={onClear}>Quitar todo</button>
        <button type="button" className="ff-btn ff-btn--primary" disabled={items.length < 2} onClick={onOpen}>Ver comparación</button>
      </div>
    </section>
  );
}

function rowsFor(items) {
  const rows = items.map(({ key, offer, level }) => ({ key, offer, option: chosenOption(offer, level), unit: unitCentsOf(offer, level) }));
  return rows.sort((a, b) => (a.unit ?? Infinity) - (b.unit ?? Infinity));
}

/** Diálogo modal: una fila por oferta, ordenadas por precio por unidad de la forma elegida. */
export function CompareDialog({ items, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (dialog.showModal) {
      try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
    } else dialog.setAttribute('open', '');
    dialog.querySelector('button')?.focus();
    // El foco vuelve al botón después de cerrar: con el diálogo modal abierto el resto de la página es inerte.
    return () => { if (dialog.open && dialog.close) dialog.close(); opener?.focus?.(); };
  }, []);

  const rows = rowsFor(items);
  const units = rows.map(row => row.unit).filter(unit => unit !== null);
  const min = Math.min(...units);
  const max = Math.max(...units);

  return (
    <dialog
      ref={ref}
      className="compare-dialog"
      aria-labelledby="compare-dialog-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="compare-dialog__pane">
        <div className="compare-dialog__head">
          <h2 id="compare-dialog-title">Comparación de ofertas</h2>
          <button type="button" className="ff-btn ff-btn--secondary" onClick={onClose}>Cerrar</button>
        </div>
        <p className="compare-dialog__note">Ordenadas por precio por unidad. Precios y disponibilidad referenciales; confirma con la farmacia.</p>
        <ol className="compare-rows">
          {rows.map(({ key, offer, option, unit }) => {
            const best = unit !== null && unit === min;
            return (
              <li key={key} className={`compare-row${best ? ' is-best' : ''}`}>
                <div>
                  <p className="compare-row__name">{offer.medicamento.nombreComercial}</p>
                  <p className="compare-row__detail">{offer.farmacia.nombre} · {presentationLine(offer.medicamento)}</p>
                </div>
                <div>
                  {best && <span className="compare-row__best">Más barato por unidad</span>}
                  {!best && unit !== null && (
                    <span className="compare-row__diff">+{unitSoles(unit - min)} c/u{min > 0 ? ` (+${Math.round(((unit - min) / min) * 100)} %)` : ''}</span>
                  )}
                  {unit === null && <span className="compare-row__detail">Sin precio por unidad</span>}
                  {unit !== null && (
                    <span className="compare-row__bar" aria-hidden="true"><span style={{ width: `${max > 0 ? Math.max(8, (unit / max) * 100) : 8}%` }} /></span>
                  )}
                </div>
                <div className="compare-row__price">
                  <strong>{unit === null ? '—' : unitSoles(unit)}</strong>
                  <p className="compare-row__detail">
                    c/u · {option ? `${levelName(option)} a ${unitSoles(option.precioCentavos)}` : `precio ${unitSoles(offer.precioReferencialCentavos)}`}
                  </p>
                </div>
                <a className="ff-btn ff-btn--primary compare-row__action" href={reservationHref(offer, option?.nivel)}
                  aria-label={`Reservar ${option ? `${levelName(option).toLowerCase()} de ` : ''}${offer.medicamento.nombreComercial} en ${offer.farmacia.nombre}`}>
                  {option ? `Reservar ${levelName(option).toLowerCase()}` : 'Reservar'}
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </dialog>
  );
}
