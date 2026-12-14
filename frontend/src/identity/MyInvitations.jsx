import React, { useEffect, useState } from 'react';
import { MailPlus } from 'lucide-react';
import { createStaffClient } from './staff-client.js';
import { ConfirmDialog, EmptyState } from '../design/Primitives.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';

const client = createStaffClient();
const noop = () => {};

/**
 * Invitaciones recibidas: la vinculación solo ocurre si la persona acepta (F011-FR-004).
 * Spec 037 (Fase 3 · T022): tarjeta limpia con confirmación destructiva en rojo al rechazar.
 */
export function MyInvitations({ api = client, onAccepted = noop, initialInvitations, onInvitationsChange = noop, showEmpty = false }) {
  const [invitations, setInvitations] = useState(() => Array.isArray(initialInvitations) ? initialInvitations : []);
  const [busyId, setBusyId] = useState(null);
  const [declineTarget, setDeclineTarget] = useState(null);
  const [message, setMessage] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Array.isArray(initialInvitations)) {
      setInvitations(initialInvitations);
      return undefined;
    }
    let active = true;
    api.listMine().then(rows => {
      if (active) { setInvitations(rows); onInvitationsChange(rows); }
    }).catch(() => {
      if (active) { setInvitations([]); onInvitationsChange([]); }
    });
    return () => { active = false; };
  }, [api, initialInvitations, onInvitationsChange]);

  function replaceInvitations(rows) {
    setInvitations(rows);
    onInvitationsChange(rows);
  }

  async function respond(id, action) {
    setBusyId(id); setMessage(null); setFailed(false);
    try {
      await (action === 'accept' ? api.accept(id) : api.decline(id));
      replaceInvitations(await api.listMine());
      if (action === 'accept') { setMessage('Ya formas parte de la farmacia.'); onAccepted(); }
      else setMessage('Invitación rechazada.');
    } catch {
      setFailed(true);
      setMessage('No se pudo completar la acción. La invitación pudo haber vencido o cambiado.');
      try { replaceInvitations(await api.listMine()); } catch { replaceInvitations([]); }
    } finally { setBusyId(null); }
  }

  if (invitations.length === 0 && !message && !showEmpty) return null;

  return (
    <section className="card" aria-labelledby="my-invitations-title">
      <div className="section-title-row">
        <MailPlus size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="my-invitations-title">Mis invitaciones</h2>
      </div>
      {message && <p className={failed ? 'notice-error' : 'notice-ok'} role={failed ? 'alert' : 'status'}>{message}</p>}
      {invitations.length === 0 && showEmpty && (
        <EmptyState title="No tienes invitaciones pendientes.">
          Cuando una farmacia te invite, la invitación aparecerá aquí.
        </EmptyState>
      )}
      {invitations.length > 0 && (
        <ul className="application-list">
          {invitations.map(item => (
            <li key={item.id} className="invitation-item">
              <div className="application-item-head">
                <strong>{item.pharmacyName}</strong>
                <StatusBadge tone="warning">Pendiente</StatusBadge>
              </div>
              <p className="field-hint">Vence el {new Date(item.expiresAt).toLocaleDateString('es-PE')}</p>
              <div className="card-actions">
                <button type="button" disabled={busyId === item.id} onClick={() => void respond(item.id, 'accept')}>
                  Aceptar
                </button>
                <button
                  type="button"
                  className="ff-btn ff-btn--danger"
                  disabled={busyId === item.id}
                  onClick={() => setDeclineTarget(item)}
                >
                  Rechazar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(declineTarget)}
        title="Rechazar invitación"
        variant="danger"
        confirmLabel="Sí, rechazar invitación"
        cancelLabel="Volver"
        busy={busyId !== null}
        onCancel={() => setDeclineTarget(null)}
        onConfirm={() => {
          const target = declineTarget;
          setDeclineTarget(null);
          if (target) void respond(target.id, 'decline');
        }}
      >
        {declineTarget
          ? `¿Seguro que deseas rechazar la invitación de «${declineTarget.pharmacyName}»?`
          : null}
      </ConfirmDialog>
    </section>
  );
}
