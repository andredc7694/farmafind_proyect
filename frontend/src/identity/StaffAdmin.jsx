import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { createStaffClient } from './staff-client.js';
import { ConfirmDialog, EmptyState, StatusNotice } from '../design/Primitives.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { Tabs } from '../design/Tabs.jsx';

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
  const groups = [
    ['Reservas', capabilityLabels.slice(0, 3)],
    ['Inventario', capabilityLabels.slice(3, 5).concat([capabilityLabels[7]])],
    ['Importaciones', capabilityLabels.slice(5, 7)],
  ];
  return (
    <div className="staff-cap-areas">{groups.map(([name, items]) => <fieldset key={name}><legend>{name}</legend>{items.map(([code,label]) => (
      <div key={code} className="staff-switch-row"><label htmlFor={`${idPrefix}-${code}`} className="staff-switch">
        <input id={`${idPrefix}-${code}`} type="checkbox" checked={selected.includes(code)} onChange={() => onToggle(code)} />
        <span>{label}</span>
      </label><span className="staff-cap-help" title={`Permite: ${label.toLowerCase()}`} aria-label={`Ayuda: ${label}`}>i</span></div>
    ))}</fieldset>)}</div>
  );
}

function MemberRow({ member, busy, onSave, onRequestRevoke, onReissue }) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(member.capabilities);
  useEffect(() => { setSelected(member.capabilities); }, [member.capabilities]);
  const toggle = code => setSelected(current => (current.includes(code) ? current.filter(item => item !== code) : [...current, code]));
  const active = member.state === 'ACTIVA';
  const memberStatus = active ? 'Activa' : member.state === 'PENDIENTE' ? 'Invitación pendiente' : member.state;
  const displayName = member.displayName?.trim() || member.alias?.trim() || 'Usuario';
  const initials = displayName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  return (
    <li role="row" className="surface-card staff-member-card">
      <div role="cell" className="staff-person">
        <span className="staff-person__initials" aria-hidden="true">{initials}</span><div><strong>{displayName}</strong>
        <p className="field-hint"><LoginHint alias={member.alias} /></p>
        </div>
      </div>
      <span role="cell" className="staff-role">Trabajador</span>
      <div role="cell" className="staff-permission-chips" aria-label="Permisos por área">{[
        ['Reservas', ['reservation.read','reservation.accept','reservation.deliver']],
        ['Inventario', ['inventory.read','inventory.write','inventory.history']],
        ['Importaciones', ['inventory.import.preview','inventory.import.confirm']],
      ].map(([area,codes]) => { const count=codes.filter(code => member.capabilities.includes(code)).length; return count ? <span className="staff-permission-chip" key={area}>{area}</span> : null; })}</div>
      <div role="cell" className="staff-member-state"><StatusBadge tone={active ? 'success' : member.state === 'REVOCADA' ? 'danger' : 'warning'}>{memberStatus}</StatusBadge>
        {member.pendingTemporaryKey && <StatusBadge tone="warning">Contraseña temporal pendiente de usar</StatusBadge>}</div>

      {active && (
        <details role="cell" className="staff-actions-menu"><summary aria-label={`Acciones para ${displayName}`}>•••</summary><div className="staff-actions-menu__items">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(value => !value)}>
            <ShieldCheck size={16} strokeWidth={2} aria-hidden="true" />
            <span>{editing ? 'Cerrar permisos' : 'Editar permisos'}</span>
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
        </div></details>
      )}

      {active && editing && (
        <div role="cell" className="staff-member-editor"><fieldset className="staff-cap-fieldset">
          <legend>Permisos de {member.alias ?? member.displayName}</legend>
          <CapabilityChecklist selected={selected} onToggle={toggle} idPrefix={`cap-${member.membershipId}`} />
          <div className="card-actions"><button type="button" disabled={busy} onClick={() => onSave(member, selected)}>Guardar permisos</button></div>
        </fieldset></div>
      )}
    </li>
  );
}

/**
 * Solo una respuesta correcta del servidor revela esta vista; el navegador no concede nada.
 * Spec 037 (Fase 4 · T032): unificación «contraseña temporal», tarjeta única con copiar y ConfirmDialog rojo.
 */
/** Aviso claro de lo que pasó; nunca dice si el correo ya tenía cuenta. */
function inviteNotice(outcome, email) {
  if (outcome === 'YA_MIEMBRO') return `${email} ya forma parte de tu farmacia. No se envió ninguna invitación.`;
  if (outcome === 'CORREO_PROPIO') return 'Ese es tu propio correo. No se envió ninguna invitación.';
  const lead = outcome === 'YA_PENDIENTE'
    ? `Ya había una invitación pendiente para ${email}; intentamos enviar el correo otra vez.`
    : `Invitación creada para ${email}. Le enviamos un correo con los pasos para aceptarla.`;
  return `${lead} Si no le llega, que revise la carpeta de spam; la invitación dura 7 días.`;
}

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
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState('create');
  const addTrigger = useRef(null);
  const addDialog = useRef(null);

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

  useEffect(() => {
    if (!addOpen) return undefined;
    const prior = document.activeElement;
    addDialog.current?.querySelector('input')?.focus();
    const escape = event => { if (event.key === 'Escape') { event.preventDefault(); setAddOpen(false); setTimeout(() => addTrigger.current?.focus(), 0); } };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); if (prior && prior.isConnected) prior.focus?.(); };
  }, [addOpen]);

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
      setAddOpen(false);
    } catch (error) {
      setMessage(error?.status === 409 ? 'Ese usuario no está disponible. Prueba con otro.'
        : 'No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo.');
    } finally { setBusy(false); }
  }

  async function invite(event) {
    event.preventDefault();
    setBusy(true); setMessage(null); setNotice(null);
    try {
      const email = inviteEmail.trim();
      const answer = await api.invite(pharmacyId, email);
      setInviteEmail('');
      setNotice(inviteNotice(answer?.resultado, email));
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
  if (status === 'denied') {
    return <StatusNotice kind="warning">No se pudo mostrar el personal. Puede que tu cuenta no tenga permiso o que haya un problema de conexión.</StatusNotice>;
  }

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

      <div className="staff-heading-actions"><button ref={addTrigger} type="button" onClick={() => { setAddTab('create'); setAddOpen(true); }}><UserPlus size={17} aria-hidden="true" /> Agregar persona</button></div>

      {addOpen && <div className="staff-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setAddOpen(false); }}><section ref={addDialog} className="staff-add-modal surface-card" role="dialog" aria-modal="true" aria-labelledby="staff-add-title">
        <header><div><UserPlus size={22} aria-hidden="true"/><h3 id="staff-add-title">Agregar persona</h3></div><button type="button" className="ff-icon-button" aria-label="Cerrar" onClick={() => setAddOpen(false)}>×</button></header>
        <p>Crea una nueva cuenta o invita a un usuario por correo.</p>
        <Tabs variant="underline" ariaLabel="Tipo de alta" activeId={addTab} onChange={setAddTab}
          tabs={[{ id: 'create', label: 'Crear cuenta nueva' }, ...(api.invite ? [{ id: 'invite', label: 'Invitar por correo' }] : [])]} />
        {addTab==='create' ? <form className="stacked-form" onSubmit={submit}>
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
          <div className="staff-templates" aria-label="Plantillas de permisos"><strong>Plantillas rápidas</strong><button type="button" className="secondary-button" onClick={() => setCapabilities(['reservation.read','reservation.accept','reservation.deliver'])}>Atención de reservas</button><button type="button" className="secondary-button" onClick={() => setCapabilities(['inventory.read','inventory.write','inventory.history'])}>Almacén</button><button type="button" className="secondary-button" onClick={() => setCapabilities(capabilityLabels.map(([code]) => code))}>Encargado</button></div>
          <CapabilityChecklist selected={capabilities} onToggle={toggle} idPrefix="new-cap" />
        </fieldset>
        <div className="card-actions">
          <button type="button" className="secondary-button" onClick={() => setAddOpen(false)}>Cancelar</button><button type="submit" disabled={busy}>Crear cuenta</button>
        </div>
      </form> : <form className="stacked-form" onSubmit={invite}>
        <div className="form-field"><label htmlFor="invite-email">Correo de la persona</label><input id="invite-email" type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} required maxLength={254} autoComplete="off"/></div>
        {notice && <StatusNotice kind="info">{notice}</StatusNotice>}{message && <StatusNotice kind="error">{message}</StatusNotice>}
        <div className="card-actions"><button type="button" className="secondary-button" onClick={() => setAddOpen(false)}>Cancelar</button><button type="submit" disabled={busy}>Enviar invitación</button></div>
      </form>}
      </section></div>}
      {members.length === 0 && invitations.length === 0 ? (
        <EmptyState title="Aún no hay trabajadores registrados en esta farmacia.">
          Crea una cuenta con alias o invita a una persona por correo para delegar tareas.
        </EmptyState>
      ) : (
        <div role="table" aria-label="Personal de la farmacia" className="staff-table">
          <div role="rowgroup"><div role="row" className="staff-table-header">{['Persona','Rol','Permisos','Estado','Acción'].map(label=><span role="columnheader" key={label}>{label}</span>)}</div></div>
          <ul role="rowgroup" className="staff-table-rows">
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
            {invitations.map(item => (
              <li key={item.id} role="row" className="surface-card staff-member-card">
                <div role="cell" className="staff-person">
                  <span className="staff-person__initials" aria-hidden="true">{item.destination?.trim()?.[0]?.toUpperCase() ?? 'I'}</span>
                  <div><strong>{item.destination?.trim() || 'Invitación por correo'}</strong><p className="field-hint">Correo invitado</p></div>
                </div>
                <span role="cell" className="staff-role">Trabajador</span>
                <div role="cell" className="staff-permission-chips"><span className="staff-permission-chip">Sin permisos asignados</span></div>
                <div role="cell" className="staff-member-state"><StatusBadge tone="warning">{item.state === 'PENDIENTE' ? 'Invitación pendiente' : stateLabel[item.state] ?? item.state}</StatusBadge></div>
                <details role="cell" className="staff-actions-menu"><summary aria-label={`Acciones para ${item.destination || 'invitación'}`}>•••</summary>
                  {item.state === 'PENDIENTE' && <div className="staff-actions-menu__items"><button type="button" className="ff-btn ff-btn--danger" disabled={busy} onClick={() => setRevokeInvite(item)}>Revocar invitación</button></div>}
                </details>
              </li>
            ))}
          </ul>
        </div>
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
