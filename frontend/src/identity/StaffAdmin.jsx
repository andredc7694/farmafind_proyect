import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Mail, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { createStaffClient } from './staff-client.js';
import { ConfirmDialog, EmptyState, StatusNotice } from '../design/Primitives.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';

const client = createStaffClient();

const capabilityLabels = [
  ['reservation.read', 'Ver reservas'],
  ['reservation.accept', 'Confirmar reservas'],
  ['reservation.deliver', 'Entregar reservas'],
  ['inventory.read', 'Ver inventario'],
  ['inventory.write', 'Editar inventario'],
  ['inventory.import.preview', 'Preparar importaciones'],
  ['inventory.import.confirm', 'Confirmar importaciones'],
  ['inventory.history', 'Ver historial de inventario'],
];

const stateLabel = { PENDIENTE: 'pendiente', ACEPTADA: 'aceptada', RECHAZADA: 'rechazada', VENCIDA: 'vencida', REVOCADA: 'revocada' };

/**
 * El nombre para mostrar «parece un usuario» cuando es una sola palabra con dígitos, punto, guion o
 * guion bajo (p. ej. «JOSE_01») y no coincide con el usuario real: el trabajador podría confundirlos al entrar.
 */
export function nameLooksLikeUsername(displayName, alias) {
  const name = String(displayName ?? '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(name) && /[0-9._-]/.test(name)
    && name.toLowerCase() !== String(alias ?? '').trim().toLowerCase();
}

function LoginHint({ alias }) {
  return alias
    ? <>Usuario para entrar: <code>{alias}</code></>
    : <>Entra con su correo</>;
}

function CapabilityChecklist({ selected, onToggle, idPrefix }) {
  return (
    <div className="staff-cap-grid">
      {capabilityLabels.map(([code, label]) => (
        <label key={code} htmlFor={`${idPrefix}-${code}`} className="check-field">
          <input id={`${idPrefix}-${code}`} type="checkbox" checked={selected.includes(code)} onChange={() => onToggle(code)} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}

function MemberRow({ member, busy, onSave, onRequestRevoke, onReissue }) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(member.capabilities);
  useEffect(() => { setSelected(member.capabilities); }, [member.capabilities]);
  const toggle = code => setSelected(current => (current.includes(code) ? current.filter(item => item !== code) : [...current, code]));
  const active = member.state === 'ACTIVA';

  return (
    <li className="surface-card staff-member-card">
      <div className="panel-card-head">
        <div>
          <strong>{member.displayName ?? 'sin nombre'}</strong>
          <p className="field-hint"><LoginHint alias={member.alias} /></p>
        </div>
        <div className="panel-card-head__badges">
          <StatusBadge status={member.state}>{member.state}</StatusBadge>
          {member.pendingTemporaryKey && <StatusBadge tone="warning">Contraseña temporal pendiente de usar</StatusBadge>}
        </div>
      </div>

      {active && (
        <div className="card-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(value => !value)}>
            <ShieldCheck size={16} strokeWidth={2} aria-hidden="true" />
            <span>{editing ? 'Cerrar permisos' : 'Permisos'}</span>
          </button>
          {onReissue && member.alias && (
            <button type="button" className="secondary-button" disabled={busy} onClick={() => onReissue(member)}>
              <KeyRound size={16} strokeWidth={2} aria-hidden="true" />
              <span>Emitir nueva contraseña temporal</span>
            </button>
          )}
          <button type="button" className="ff-btn ff-btn--danger" disabled={busy} onClick={() => onRequestRevoke(member)}>
            Revocar acceso
          </button>
        </div>
      )}

      {active && editing && (
        <fieldset className="staff-cap-fieldset">
          <legend>Permisos de {member.alias ?? member.displayName}</legend>
          <CapabilityChecklist selected={selected} onToggle={toggle} idPrefix={`cap-${member.membershipId}`} />
          <div className="card-actions">
            <button type="button" disabled={busy} onClick={() => onSave(member, selected)}>Guardar permisos</button>
          </div>
        </fieldset>
      )}
    </li>
  );
}

/**
 * Solo una respuesta correcta del servidor revela esta vista; el navegador no concede nada.
 * Spec 037 (Fase 4 · T032): unificación «contraseña temporal», tarjeta única con copiar y ConfirmDialog rojo.
 */
export function StaffAdmin({ pharmacyId, api = client }) {
  const [status, setStatus] = useState('loading');
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [alias, setAlias] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [capabilities, setCapabilities] = useState([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [notice, setNotice] = useState(null);
  const [issued, setIssued] = useState(null);
  const [copied, setCopied] = useState(false);
  const [revokeMember, setRevokeMember] = useState(null);
  const [revokeInvite, setRevokeInvite] = useState(null);

  async function refresh() {
    setMembers(await api.list(pharmacyId));
    setInvitations(api.listInvitations ? await api.listInvitations(pharmacyId) : []);
  }

  useEffect(() => {
    let active = true;
    setStatus('loading'); setMembers([]); setInvitations([]); setIssued(null); setNotice(null); setCopied(false);
    Promise.all([api.list(pharmacyId), api.listInvitations ? api.listInvitations(pharmacyId) : Promise.resolve([])])
      .then(([rows, invites]) => { if (active) { setMembers(rows); setInvitations(invites); setStatus('ready'); } })
      .catch(() => { if (active) setStatus('denied'); });
    return () => { active = false; setIssued(null); };
  }, [pharmacyId, api]);

  function toggle(code) {
    setCapabilities(current => (current.includes(code) ? current.filter(item => item !== code) : [...current, code]));
  }

  async function copyPassword() {
    if (!issued?.temporaryPassword || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(issued.temporaryPassword);
      setCopied(true);
    } catch { /* el usuario puede copiarla manualmente */ }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setMessage(null); setNotice(null); setCopied(false);
    try {
      const created = await api.create(pharmacyId, { alias: alias.trim(), displayName: displayName.trim(), capabilities });
      setIssued({ alias: created.alias, displayName: displayName.trim(), temporaryPassword: created.temporaryPassword, expiresAt: created.expiresAt });
      setAlias(''); setDisplayName(''); setCapabilities([]);
      await refresh();
    } catch (error) {
      setMessage(error?.status === 409 ? 'Ese usuario no está disponible. Prueba con otro.'
        : 'No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo.');
    } finally { setBusy(false); }
  }

  async function invite(event) {
    event.preventDefault();
    setBusy(true); setMessage(null); setNotice(null);
    try {
      await api.invite(pharmacyId, inviteEmail.trim());
      setInviteEmail('');
      setNotice('Si existe una cuenta con ese correo, recibirá la invitación en «Mis invitaciones». No se confirma si la cuenta existe.');
      await refresh();
    } catch { setMessage('No se pudo enviar la invitación. Revisa el correo e inténtalo de nuevo.'); }
    finally { setBusy(false); }
  }

  async function run(action, failure) {
    setBusy(true); setMessage(null); setNotice(null);
    try { await action(); await refresh(); }
    catch { setMessage(failure); try { await refresh(); } catch { /* se conserva el estado anterior */ } }
    finally { setBusy(false); }
  }

  async function reissue(member) {
    setBusy(true); setMessage(null); setNotice(null); setCopied(false);
    try {
      const created = await api.issueTemporaryKey(pharmacyId, member.userId);
      setIssued({ alias: member.alias, displayName: member.displayName, temporaryPassword: created.temporaryPassword, expiresAt: created.expiresAt });
      await refresh();
    } catch { setMessage('No se pudo emitir la contraseña temporal. Solo aplica a trabajadores sin correo de tu farmacia.'); }
    finally { setBusy(false); }
  }

  if (status === 'loading') return <><SkeletonCard lines={3} /><p role="status" className="visually-hidden">Comprobando acceso al personal…</p></>;
  if (status === 'denied') return null;

  return (
    <section className="page-stack" aria-labelledby="staff-admin-title">
      <div className="section-title-row">
        <Users size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="staff-admin-title">Personal de la farmacia</h2>
      </div>

      {issued && (
        <div role="alert" className="notice staff-temp-password surface-card">
          <div className="section-title-row">
            <KeyRound size={20} strokeWidth={2} aria-hidden="true" />
            <h3>Entrega única de contraseña temporal</h3>
          </div>
          <p>
            Contraseña temporal para <strong>{issued.displayName ?? issued.alias}</strong>. Entrega esta contraseña en persona.{' '}
            <strong>Se muestra una sola vez</strong> y vence el {new Date(issued.expiresAt).toLocaleString('es-PE')}.
          </p>
          <p className="login-hint"><LoginHint alias={issued.alias} /></p>
          <div className="mfa-secret-row">
            <code className="mfa-secret-code" aria-label="Contraseña temporal">{issued.temporaryPassword}</code>
            <button type="button" className="secondary-button" onClick={() => void copyPassword()}>
              {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={2} aria-hidden="true" />}
              <span>{copied ? 'Copiada' : 'Copiar contraseña'}</span>
            </button>
          </div>
          {nameLooksLikeUsername(issued.displayName, issued.alias) && (
            <p>Recuérdale que entra con el usuario <code>{issued.alias}</code>, no con su nombre «{issued.displayName}».</p>
          )}
          <div className="card-actions">
            <button type="button" onClick={() => setIssued(null)}>Ya la entregué; ocultar</button>
          </div>
        </div>
      )}

      {message && <StatusNotice kind="error">{message}</StatusNotice>}

      <form className="surface-card panel-section-card stacked-form" onSubmit={submit}>
        <div className="section-title-row">
          <UserPlus size={18} strokeWidth={2} aria-hidden="true" />
          <h3>Nuevo trabajador</h3>
        </div>
        <div className="panel-grid-2">
          <div className="form-field">
            <label htmlFor="staff-alias">Usuario (alias) del trabajador</label>
            <input id="staff-alias" value={alias} onChange={event => setAlias(event.target.value)} required
              minLength={3} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,39}" autoComplete="off" />
          </div>
          <div className="form-field">
            <label htmlFor="staff-name">Nombre para mostrar</label>
            <input id="staff-name" value={displayName} onChange={event => setDisplayName(event.target.value)} required maxLength={120} autoComplete="off"
              aria-describedby={nameLooksLikeUsername(displayName, alias) ? 'staff-name-warning' : undefined} />
          </div>
        </div>
        {nameLooksLikeUsername(displayName, alias) && (
          <p id="staff-name-warning" className="field-warning" aria-live="polite">
            Este nombre parece un usuario. Para entrar, el trabajador usará el usuario
            {alias.trim() ? <> <code>{alias.trim().toLowerCase()}</code></> : ' que escribas arriba'}, no este nombre.
            Puedes usar su nombre real, por ejemplo «José Pérez».
          </p>
        )}
        <fieldset className="staff-cap-fieldset">
          <legend>Permisos iniciales</legend>
          <CapabilityChecklist selected={capabilities} onToggle={toggle} idPrefix="new-cap" />
        </fieldset>
        <div className="card-actions">
          <button type="submit" disabled={busy}>Crear cuenta de trabajador</button>
        </div>
      </form>

      {api.invite && (
        <form className="surface-card panel-section-card stacked-form" onSubmit={invite} aria-labelledby="invite-title">
          <div className="section-title-row">
            <Mail size={18} strokeWidth={2} aria-hidden="true" />
            <h3 id="invite-title">Invitar a una cuenta existente</h3>
          </div>
          <div className="form-field">
            <label htmlFor="invite-email">Correo de la persona</label>
            <div className="input-with-action">
              <input id="invite-email" type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)}
                required maxLength={254} autoComplete="off" />
              <button type="submit" disabled={busy}>Enviar invitación</button>
            </div>
          </div>
          {notice && <StatusNotice kind="info">{notice}</StatusNotice>}
        </form>
      )}

      {invitations.length > 0 && (
        <section className="surface-card panel-section-card page-stack">
          <h3>Invitaciones enviadas</h3>
          <ul className="reservation-queue">
            {invitations.map(item => (
              <li key={item.id} className="invitation-item">
                <div className="panel-card-head">
                  <span>{item.destination}</span>
                  <StatusBadge status={item.state}>{stateLabel[item.state] ?? item.state}</StatusBadge>
                </div>
                {item.state === 'PENDIENTE' && (
                  <div className="card-actions">
                    <button type="button" className="ff-btn ff-btn--danger" disabled={busy} onClick={() => setRevokeInvite(item)}>
                      Revocar invitación
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {members.length === 0 ? (
        <EmptyState title="Aún no hay trabajadores registrados en esta farmacia.">
          Crea una cuenta con alias o invita a una persona por correo para delegar tareas.
        </EmptyState>
      ) : (
        <ul className="reservation-queue">
          {members.map(member => (
            <MemberRow
              key={member.membershipId}
              member={member}
              busy={busy}
              onSave={(row, selected) => void run(() => api.setCapabilities(pharmacyId, row.membershipId, selected), 'No se pudieron guardar los permisos.')}
              onRequestRevoke={setRevokeMember}
              onReissue={api.issueTemporaryKey ? row => void reissue(row) : undefined}
            />
          ))}
        </ul>
      )}

      {revokeMember && (
        <ConfirmDialog
          title="Revocar acceso del trabajador"
          description={`¿Seguro que deseas revocar el acceso de ${revokeMember.displayName ?? revokeMember.alias ?? 'este trabajador'} a tu farmacia? Dejará de poder operar de inmediato.`}
          variant="danger"
          confirmLabel="Confirmar revocación"
          cancelLabel="Cancelar"
          busy={busy}
          onCancel={() => setRevokeMember(null)}
          onConfirm={() => {
            const target = revokeMember;
            setRevokeMember(null);
            void run(() => api.revokeMembership(pharmacyId, target.membershipId), 'No se pudo revocar el acceso.');
          }}
        />
      )}

      {revokeInvite && (
        <ConfirmDialog
          title="Revocar invitación"
          description={`¿Seguro que deseas revocar la invitación enviada a ${revokeInvite.destination}?`}
          variant="danger"
          confirmLabel="Confirmar revocación"
          cancelLabel="Cancelar"
          busy={busy}
          onCancel={() => setRevokeInvite(null)}
          onConfirm={() => {
            const target = revokeInvite;
            setRevokeInvite(null);
            void run(() => api.revokeInvitation(pharmacyId, target.id), 'No se pudo revocar la invitación.');
          }}
        />
      )}
    </section>
  );
}
