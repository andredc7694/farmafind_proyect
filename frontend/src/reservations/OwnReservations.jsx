import React from 'react';
import { describePreference } from './preference.js';
import { formatReservationSummary } from '../shared/fractional-format.js';

export function OwnReservations({ items, onCancel, busy }) {
  return <section aria-labelledby="own-reservations-title">
    <h3 id="own-reservations-title">Mis reservas</h3>
    {items.length === 0 ? <p role="status">No tienes reservas.</p> : <ul className="reservation-queue">
      {items.map(item => {
        const levelSummary = formatReservationSummary(item);
        return <li className="surface-card" key={item.id}>
          <strong>{item.state}</strong>
          {item.medication && <p>{item.medication}</p>}
          <p>{levelSummary ?? `${item.quantity} unidad(es)`}</p>
          {item.pickupPreference && <p>{describePreference(item.pickupPreference)}</p>}
          {item.pickupExpiresAt && <p>Esta reserva vence el <time dateTime={item.pickupExpiresAt}>{new Date(item.pickupExpiresAt).toLocaleString('es-PE')}</time></p>}
          {['PENDIENTE', 'CONFIRMADA'].includes(item.state) && <button type="button" disabled={busy} onClick={() => onCancel(item.id)}>Cancelar reserva</button>}
        </li>;
      })}
    </ul>}
  </section>;
}
