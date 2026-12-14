import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import { describePreference } from './preference.js';
import { formatReservationSummary } from '../shared/fractional-format.js';
import { ConfirmDialog, EmptyState } from '../design/Primitives.jsx';
import { dateTime } from '../inventory/format.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';

/**
 * F04 / Spec 037 (Fase 3 · T023): listado de reservas propias con chips semánticos (máx. 4 colores),
 * estado vacío ilustrado y diálogo de confirmación en rojo antes de cancelar.
 */
export function OwnReservations({ items, onCancel, busy, showHeading = true }) {
  const [cancelTarget, setCancelTarget] = useState(null);

  return (
    <section className="own-reservations" aria-labelledby={showHeading ? 'own-reservations-title' : 'reservations-title'}>
      {showHeading && <h2 id="own-reservations-title">Mis reservas</h2>}
      {items.length === 0 ? (
        <div role="status">
          <EmptyState title="No tienes reservas." kind="reservations"
            action={<a className="button-link" href="/search">Buscar medicamentos</a>}>
            Tus reservas aparecerán aquí con su estado y hora de vencimiento.
          </EmptyState>
        </div>
      ) : (
        <ul className="reservation-queue">
          {items.map(item => {
            const levelSummary = formatReservationSummary(item);
            return (
              <li className="surface-card reservation-item-card" key={item.id}>
                <div className="offer-head-row">
                  <strong>{item.medication || 'Reserva'}</strong>
                  <StatusBadge status={item.state}>{item.state}</StatusBadge>
                </div>
                <p className="reservation-qty">{levelSummary ?? `${item.quantity} unidad(es)`}</p>
                {item.pickupPreference && <p className="field-hint">{describePreference(item.pickupPreference)}</p>}
                {item.pickupExpiresAt && ['PENDIENTE', 'CONFIRMADA', 'EXPIRADA'].includes(item.state) && (
                  <p className="reservation-expiry">
                    <Clock size={14} strokeWidth={2} aria-hidden="true" />
                    <span>
                      {item.state === 'EXPIRADA' ? 'Esta reserva venció el' : 'Esta reserva vence el'}{' '}
                      <time dateTime={item.pickupExpiresAt}>{dateTime(item.pickupExpiresAt)}</time>
                    </span>
                  </p>
                )}
                {['PENDIENTE', 'CONFIRMADA'].includes(item.state) && (
                  <div className="card-actions">
                    <button
                      type="button"
                      className="ff-btn ff-btn--danger"
                      disabled={busy}
                      onClick={() => setCancelTarget(item)}
                    >
                      Cancelar reserva
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancelar reserva"
        variant="danger"
        confirmLabel="Sí, cancelar reserva"
        cancelLabel="Volver"
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          if (target) onCancel(target.id);
        }}
      >
        {cancelTarget
          ? `¿Seguro que deseas cancelar esta reserva${cancelTarget.medication ? ` de «${cancelTarget.medication}»` : ''}? El stock reservado volverá a liberarse.`
          : null}
      </ConfirmDialog>
    </section>
  );
}
