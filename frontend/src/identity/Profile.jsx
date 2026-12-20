import React, { useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, CheckCircle2, Lock, Mail, MailPlus, MonitorSmartphone, ShieldCheck, Store, User } from 'lucide-react';
import { createProfileClient } from './profile-client.js';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { ConfirmDialog } from '../design/Primitives.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { MyInvitations } from './MyInvitations.jsx';
import { hasPharmacyAccount } from '../app/navigation.js';
import { dateTime } from '../inventory/format.jsx';

const defaultClient = createProfileClient();
const minimum = 12;
const profileSections = [
  { id: 'datos', label: 'Datos personales', icon: User },
  { id: 'seguridad', label: 'Seguridad', icon: Lock },
  { id: 'sesiones', label: 'Sesiones', icon: MonitorSmartphone },
  { id: 'avisos', label: 'Avisos', icon: Bell },
];
/** F08.3 (D-04 A): el aviso de éxito se oculta solo tras 6 segundos; los errores no se ocultan. */
export const NOTICE_AUTO_HIDE_MS = 6000;

const failureText = (error, fallback) => (error?.status === 429 ? 'Demasiados intentos. Espera unos minutos.'
  : error?.status === 401 ? 'La contraseña actual no es correcta.' : fallback);

function describeProfileChange(previous, next) {
  const prevName = (previous?.displayName ?? '').trim();
  const nextName = (next.displayName ?? '').trim();
  const prevPhone = (previous?.phone ?? '').trim();
  const nextPhone = (next.phone ?? '').trim();
  const nameChanged = prevName !== nextName;
  const phoneChanged = prevPhone !== nextPhone;
  if (nameChanged && phoneChanged) return 'Tu nombre y tu teléfono se actualizaron.';
  if (nameChanged) return 'Tu nombre se actualizó.';
  if (phoneChanged) return nextPhone ? 'Tu teléfono se actualizó.' : 'Tu teléfono se quitó.';
  return 'Tus datos personales están al día.';
}

function describeNoticesChange(previous, next) {
  const resChanged = Boolean(previous?.notifyReservations) !== Boolean(next.notifyReservations);
  const secChanged = Boolean(previous?.notifySecurity) !== Boolean(next.notifySecurity);
  if (resChanged && secChanged) return 'Tus avisos de reservas y de seguridad se actualizaron.';
  if (resChanged) return next.notifyReservations ? 'Activaste los avisos de reservas.' : 'Desactivaste los avisos de reservas.';
  if (secChanged) return next.notifySecurity ? 'Activaste los avisos de seguridad.' : 'Desactivaste los avisos de seguridad.';
  return 'Tus preferencias de avisos están al día.';
}

export function Profile({
  api = defaultClient,
  roles = [],
  security,
  memberships = [],
  showReservations = true,
  adminHref = null,
  invitations = [],
  invitationApi,
  onInvitationsChange,
  onInvitationAccepted,
  mfaRequirement = null,
}) {
  const [section, setSection] = useState('datos');
  const [closing, setClosing] = useState(null);
  const [state, setState] = useState('loading');
  const [profile, setProfile] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [form, setForm] = useState({ displayName: '', phone: '', notifyReservations: true, notifySecurity: true });
  const [message, setMessage] = useState({});
  const [saved, setSaved] = useState({ profile: false, email: false, password: false, notices: false });
  const [busy, setBusy] = useState(false);
  const [emailForm, setEmailForm] = useState({ newEmail: '', currentPassword: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', repeat: '' });
  const [verifyCode, setVerifyCode] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [changeCode, setChangeCode] = useState('');
  const emailPassword = useRef(null);
  const timers = useRef({});

  const clearTimer = section => {
    if (timers.current[section]) { clearTimeout(timers.current[section]); delete timers.current[section]; }
  };

  useEffect(() => () => { Object.keys(timers.current).forEach(clearTimer); }, []);

  const say = (section, kind, text) => {
    clearTimer(section);
    setMessage(current => ({ ...current, [section]: { kind, text } }));
    if (kind === 'ok') {
      timers.current[section] = setTimeout(() => {
        delete timers.current[section];
        setMessage(current => (current[section]?.kind === 'ok' ? { ...current, [section]: null } : current));
      }, NOTICE_AUTO_HIDE_MS);
    }
  };

  const markDirty = section => setSaved(current => (current[section] ? { ...current, [section]: false } : current));
  const fill = value => setForm({
    displayName: value.displayName ?? '',
    phone: value.phone ?? '',
    notifyReservations: value.notifyReservations,
    notifySecurity: value.notifySecurity,
  });

  useEffect(() => {
    let active = true;
    Promise.all([api.get(), api.listSessions()]).then(([own, list]) => {
      if (!active) return;
      setProfile(own); fill(own); setSessions(list); setState('ready');
    }).catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, [api]);

  async function guarded(section, work, success, failure, markSaved = false) {
    setBusy(true); clearTimer(section);
    setMessage(current => ({ ...current, [section]: null }));
    try {
      await work();
      say(section, 'ok', typeof success === 'function' ? success() : success);
      if (markSaved) setSaved(current => ({ ...current, [section]: true }));
    } catch (error) {
      say(section, 'error', failureText(error, failure));
    } finally { setBusy(false); }
  }

  const saveProfile = event => {
    event.preventDefault();
    const okText = describeProfileChange(profile, form);
    void guarded('profile', async () => {
      const own = await api.update({ displayName: form.displayName, phone: form.phone === '' ? null : form.phone });
      setProfile(own); fill(own);
    }, okText, 'No se pudieron guardar los datos. Revisa el teléfono y el nombre.', true);
  };

  const saveNotices = event => {
    event.preventDefault();
    const okText = describeNoticesChange(profile, form);
    void guarded('notices', async () => {
      const own = await api.update({ notifyReservations: form.notifyReservations, notifySecurity: form.notifySecurity });
      setProfile(own); fill(own);
    }, okText, 'No se pudieron guardar los avisos.', true);
  };

  const requestCode = () => guarded(
    'email',
    () => api.requestEmailVerification(),
    'Te enviamos un código de verificación.',
    'No se pudo enviar el código. Inténtalo más tarde.',
  );

  const verify = event => {
    event.preventDefault();
    void guarded('email', async () => {
      await api.verifyEmail(verifyCode.trim()); setVerifyCode(''); setProfile(await api.get());
    }, 'Tu correo quedó verificado.', 'El código no es válido o ya venció.');
  };

  const changeEmail = event => {
    event.preventDefault();
    const value = { newEmail: emailForm.newEmail.trim(), currentPassword: emailForm.currentPassword };
    setEmailForm({ newEmail: '', currentPassword: '' });
    void guarded(
      'email',
      async () => { await api.changeEmail(value); setPendingEmail(value.newEmail); setResending(false); setChangeCode(''); },
      'Si el correo está disponible, te enviamos un código. El cambio se aplica cuando lo confirmes.',
      'No se pudo pedir el cambio. Revisa que el correo nuevo sea válido y distinto del actual.',
    );
  };

  const confirmEmailChange = event => {
    event.preventDefault();
    void guarded('email', async () => {
      await api.verifyEmail(changeCode.trim());
      setPendingEmail(''); setChangeCode('');
      setProfile(await api.get());
    }, 'Tu correo cambió y quedó verificado.', 'El código no es correcto o ya venció. Puedes pedir otro con «Reenviar código».');
  };

  const resendEmailChange = () => {
    setEmailForm({ newEmail: pendingEmail, currentPassword: '' });
    setResending(true);
    setTimeout(() => emailPassword.current?.focus(), 0);
  };

  const changePassword = event => {
    event.preventDefault();
    if (passwordForm.newPassword.length < minimum) {
      say('password', 'error', `La contraseña nueva debe tener al menos ${minimum} caracteres.`);
      return;
    }
    if (passwordForm.newPassword !== passwordForm.repeat) {
      say('password', 'error', 'Las dos contraseñas nuevas no coinciden.');
      return;
    }
    const value = { currentPassword: passwordForm.currentPassword, newPassword: passwordForm.newPassword };
    setPasswordForm({ currentPassword: '', newPassword: '', repeat: '' });
    void guarded(
      'password',
      async () => { await api.changePassword(value); setSessions(await api.listSessions()); },
      'Tu contraseña se cambió y se cerraron las demás sesiones.',
      'No se pudo cambiar la contraseña.',
      true,
    );
  };

  const closeOne = id => guarded(
    'sessions',
    async () => { await api.revokeSession(id); setSessions(await api.listSessions()); },
    'Sesión cerrada.',
    'No se pudo cerrar la sesión.',
  );
  const closeOthers = () => guarded(
    'sessions',
    async () => { await api.revokeOtherSessions(); setSessions(await api.listSessions()); },
    'Se cerraron las demás sesiones.',
    'No se pudieron cerrar las demás sesiones.',
  );

  if (state === 'loading') return <><SkeletonCard lines={4} /><p role="status" className="visually-hidden">Cargando tu perfil…</p></>;
  if (state === 'error') return <p className="notice-error" role="alert">No se pudo cargar tu perfil.</p>;

  const profileDirty = (form.displayName ?? '') !== (profile?.displayName ?? '') || (form.phone ?? '') !== (profile?.phone ?? '');
  const noticesDirty = Boolean(form.notifyReservations) !== Boolean(profile?.notifyReservations)
    || Boolean(form.notifySecurity) !== Boolean(profile?.notifySecurity);

  const identityName = profile.displayName?.trim() || profile.email || 'Cuenta';
  const initials = profile.displayName?.trim()
    ? profile.displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('es-PE')
    : identityName.slice(0, 1).toLocaleUpperCase('es-PE');
  const lastAccess = sessions.find(item => item.current)?.lastUsedAt;
  const hasPharmacy = hasPharmacyAccount(memberships);
  // La sección sigue abierta al responder la última invitación; su entrada del menú se va al salir de ella.
  const activeSection = section;
  const groups = [
    { title: 'Mi cuenta', items: profileSections.map(item => ({ ...item, count: item.id === 'sesiones' ? sessions.length : null })) },
    { title: 'Actividad', items: [
      ...(showReservations ? [{ id: 'reservations', label: 'Mis reservas', icon: CalendarDays, href: '/reservations' }] : []),
      ...(invitations.length || activeSection === 'invitations' ? [{ id: 'invitations', label: 'Mis invitaciones', icon: MailPlus, count: invitations.length }] : []),
    ] },
    { title: 'Accesos', items: [
      ...(hasPharmacy ? [{ id: 'pharmacy', label: 'Panel de farmacia', icon: Store, href: '/farmacias/panel' }] : []),
      ...(adminHref ? [{ id: 'administration', label: 'Administración', icon: ShieldCheck, href: adminHref }] : []),
    ] },
  ];
  const sessionColumns = [
    { key: 'session', label: 'Sesión', render: item => (
      <StatusBadge tone={item.current ? 'info' : 'neutral'}>
        {item.current ? 'Esta sesión' : 'Otra sesión'}
      </StatusBadge>
    ) },
    { key: 'createdAt', label: 'Inicio', render: item => dateTime(item.createdAt) },
    { key: 'action', label: 'Acción', render: item => !item.current && (
      <button type="button" className="ff-btn ff-btn--danger" disabled={busy}
        onClick={() => setClosing({ action: () => closeOne(item.id), title: 'Cerrar sesión', text: 'Confirma que quieres cerrar la sesión seleccionada.' })}>Cerrar</button>
    ) },
  ];

  const note = section => {
    const item = message[section];
    return (
      <>
        <div className="profile-live-region" role="status" aria-live="polite" aria-atomic="true">
          {item?.kind === 'ok' && (
            <div className="ff-toast ff-toast--ok profile-toast">
              <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" className="ff-toast__icon" />
              <p className="ff-toast__text">{item.text}</p>
            </div>
          )}
        </div>
        {item?.kind === 'error' && <p className="notice-error" role="alert">{item.text}</p>}
      </>
    );
  };

  return (
    <div className="profile-layout">
      <aside className="profile-navigation">
        <section className="surface-card profile-summary" aria-label="Identidad de tu cuenta">
        <span className="profile-initials" aria-hidden="true">{initials}</span>
        <h2>{identityName}</h2>
        {profile.email && (
          <>
            <p>{profile.email}</p>
            <StatusBadge tone={profile.emailVerified ? 'success' : 'warning'}>
              {profile.emailVerified ? 'Correo verificado' : 'Correo sin verificar'}
            </StatusBadge>
          </>
        )}
        <div className="profile-roles">
          {(roles.length ? roles : ['Cuenta personal']).map(role => <StatusBadge key={role}>{role}</StatusBadge>)}
        </div>
        </section>
        <nav className="profile-menu" aria-label="Secciones de Mi perfil">
          {groups.map(group => group.items.length > 0 && (
            <section className="profile-menu-group" key={group.title} aria-label={group.title}>
              <h2>{group.title}</h2>
              <ul>
                {group.items.map(item => {
                  const Icon = item.icon;
                  const active = item.id === activeSection;
                  const content = <>
                    <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>{item.label}</span>
                    {item.count > 0 && <span className="profile-menu-count" aria-label={`${item.count} ${item.label.toLocaleLowerCase('es-PE')}`}>{item.count}</span>}
                  </>;
                  return (
                    <li key={item.id}>
                      {item.href
                        ? <a className="profile-menu-item" href={item.href}>{content}</a>
                        : <button type="button" className="profile-menu-item" aria-current={active ? 'page' : undefined}
                          onClick={() => setSection(item.id)}>{content}</button>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
      <div className="profile-content">
        <div id="profile-data" role="region" aria-label="Datos personales" hidden={activeSection !== 'datos'}>
          <section className="card" aria-labelledby="pf-data-title">
            <div className="section-title-row">
              <User size={20} strokeWidth={2} aria-hidden="true" />
              <h2 id="pf-data-title">Datos personales</h2>
            </div>
            <form onSubmit={saveProfile} aria-label="Datos personales" className="stacked-form profile-form">
              <div className="form-field">
                <label htmlFor="pf-name">Nombre</label>
                <input
                  id="pf-name"
                  value={form.displayName}
                  maxLength={120}
                  onChange={event => { markDirty('profile'); setForm({ ...form, displayName: event.target.value }); }}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pf-phone">Teléfono (opcional)</label>
                <input
                  id="pf-phone"
                  value={form.phone}
                  maxLength={20}
                  inputMode="tel"
                  onChange={event => { markDirty('profile'); setForm({ ...form, phone: event.target.value }); }}
                />
              </div>
              <div className={profileDirty ? 'unsaved-bar profile-save-bar' : 'profile-save-bar'}>
                {profileDirty && <strong>Tienes cambios sin guardar</strong>}
                <div>
                  {profileDirty && <button type="button" className="secondary-button" disabled={busy} onClick={() => setForm(value => ({ ...value, displayName: profile.displayName ?? '', phone: profile.phone ?? '' }))}>Descartar</button>}
                  <button type="submit" className={saved.profile ? 'saved-button' : undefined} disabled={busy || saved.profile || !profileDirty}>
                    {saved.profile ? '✓ Guardado' : 'Guardar datos'}
                  </button>
                </div>
              </div>
              {note('profile')}
            </form>
            {(mfaRequirement || profile.createdAt || lastAccess) && (
              <dl className="profile-readonly-data" aria-label="Datos de la cuenta">
                {mfaRequirement && <div><dt>Segundo factor</dt><dd>{mfaRequirement === 'ACTIVE' ? 'Activado' : 'No activado'}</dd></div>}
                {profile.createdAt && <div><dt>Cuenta creada</dt><dd>{new Date(profile.createdAt).toLocaleDateString('es-PE')}</dd></div>}
                {lastAccess && <div><dt>Último acceso</dt><dd>{dateTime(lastAccess)}</dd></div>}
              </dl>
            )}
          </section>

        </div>
        <div id="profile-security" className="profile-tab-stack" role="region" aria-label="Seguridad" hidden={activeSection !== 'seguridad'}>
          <section className="card" aria-labelledby="pf-email-title">
            <div className="offer-head-row">
              <div className="section-title-row">
                <Mail size={20} strokeWidth={2} aria-hidden="true" />
                <h2 id="pf-email-title">Correo</h2>
              </div>
              {profile.email && (
                <StatusBadge tone={profile.emailVerified ? 'success' : 'warning'}>
                  {profile.emailVerified ? 'Verificado' : 'Sin verificar'}
                </StatusBadge>
              )}
            </div>
            <p>
              {profile.email
                ? <>Correo actual: <strong>{profile.email}</strong> — {profile.emailVerified ? 'verificado' : 'sin verificar'}</>
                : 'Esta cuenta no tiene correo.'}
            </p>
            {!pendingEmail && profile.email && !profile.emailVerified && (
              <div className="profile-verify-box">
                <p className="field-hint">Si una farmacia te invitó, verifica tu correo para ver la invitación en «Mis invitaciones».</p>
                <button type="button" className="secondary-button" disabled={busy} onClick={() => void requestCode()}>
                  Enviar código de verificación
                </button>
                <form onSubmit={verify} aria-label="Verificar correo">
                  <label htmlFor="pf-code">Código recibido</label>
                  <input id="pf-code" value={verifyCode} onChange={event => setVerifyCode(event.target.value)} autoComplete="off" required />
                  <button type="submit" disabled={busy}>Verificar</button>
                </form>
              </div>
            )}
            {pendingEmail && !resending && (
              <div className="profile-verify-box">
                <p>Te enviamos un código a <strong className="profile-pending-email">{pendingEmail}</strong></p>
                <form onSubmit={confirmEmailChange} aria-label="Confirmar correo nuevo" className="stacked-form profile-form">
                  <div className="form-field">
                    <label htmlFor="pf-change-code">Código de verificación</label>
                    <input id="pf-change-code" value={changeCode} onChange={event => setChangeCode(event.target.value)} autoComplete="one-time-code" required />
                  </div>
                  <p className="field-hint">Revisa también la carpeta de spam. Para pedir otro código, espera al menos un minuto.</p>
                  <div className="card-actions">
                    <button type="submit" className="ff-btn ff-btn--primary" disabled={busy}>Confirmar</button>
                    <button type="button" className="ff-btn ff-btn--secondary" disabled={busy} onClick={resendEmailChange}>Reenviar código</button>
                  </div>
                </form>
              </div>
            )}
            {(!pendingEmail || resending) && (
            <form onSubmit={changeEmail} aria-label="Cambiar correo" className="stacked-form profile-form">
              <div className="form-field">
                <label htmlFor="pf-new-email">{profile.email ? 'Correo nuevo' : 'Agregar un correo'}</label>
                <input
                  id="pf-new-email"
                  type="email"
                  value={emailForm.newEmail}
                  maxLength={254}
                  required
                  autoComplete="off"
                  onChange={event => { setEmailForm({ ...emailForm, newEmail: event.target.value }); }}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pf-email-pass">Tu contraseña actual</label>
                <input
                  id="pf-email-pass"
                  ref={emailPassword}
                  type="password"
                  value={emailForm.currentPassword}
                  autoComplete="current-password"
                  required
                  onChange={event => { setEmailForm({ ...emailForm, currentPassword: event.target.value }); }}
                />
              </div>
              <div className="profile-save-bar">
                <button type="submit" disabled={busy}>Pedir cambio de correo</button>
                {resending && (
                  <button type="button" className="ff-btn ff-btn--secondary" disabled={busy} onClick={() => setResending(false)}>Volver al código</button>
                )}
              </div>
            </form>
            )}
            {note('email')}
          </section>

          <section className="card" aria-labelledby="pf-password-title">
            <div className="section-title-row">
              <Lock size={20} strokeWidth={2} aria-hidden="true" />
              <h2 id="pf-password-title">Contraseña</h2>
            </div>
            <form onSubmit={changePassword} aria-label="Cambiar contraseña" className="stacked-form profile-form">
              <div className="form-field">
                <label htmlFor="pf-cur">Contraseña actual</label>
                <input
                  id="pf-cur"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={passwordForm.currentPassword}
                  onChange={event => { markDirty('password'); setPasswordForm({ ...passwordForm, currentPassword: event.target.value }); }}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pf-new">Contraseña nueva (mínimo {minimum} caracteres)</label>
                <input
                  id="pf-new"
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={128}
                  value={passwordForm.newPassword}
                  onChange={event => { markDirty('password'); setPasswordForm({ ...passwordForm, newPassword: event.target.value }); }}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pf-rep">Repite la contraseña nueva</label>
                <input
                  id="pf-rep"
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={128}
                  value={passwordForm.repeat}
                  onChange={event => { markDirty('password'); setPasswordForm({ ...passwordForm, repeat: event.target.value }); }}
                />
              </div>
              <div className="profile-save-bar">
                <button type="submit" className={saved.password ? 'saved-button' : undefined} disabled={busy || saved.password}>
                  {saved.password ? '✓ Guardado' : 'Cambiar contraseña'}
                </button>
              </div>
            </form>
            {note('password')}
          </section>

          {security}
        </div>
        <div id="profile-sessions" role="region" aria-label="Sesiones" hidden={activeSection !== 'sesiones'}>
          <section className="card" aria-labelledby="pf-sessions-title">
            <div className="section-title-row">
              <MonitorSmartphone size={20} strokeWidth={2} aria-hidden="true" />
              <h2 id="pf-sessions-title">Mis sesiones</h2>
            </div>
            <ResponsiveTable columns={sessionColumns} rows={sessions} />
            <div className="card-actions">
              {sessions.some(item => !item.current) && (
                <button type="button" className="ff-btn ff-btn--danger" disabled={busy} onClick={() => setClosing({ action: closeOthers, title: 'Cerrar las demás sesiones', text: 'Se cerrarán todas tus demás sesiones. Esta seguirá abierta.' })}>
                  Cerrar las demás sesiones
                </button>
              )}
              {sessions.some(item => item.current) && <p className="field-hint">Para cerrar esta sesión, usa «Cerrar sesión» en el menú Mi cuenta.</p>}
            </div>
            {note('sessions')}
          </section>

        </div>
        <div id="profile-notices" role="region" aria-label="Avisos" hidden={activeSection !== 'avisos'}>
          <section className="card" aria-labelledby="pf-notices-title">
            <div className="section-title-row">
              <Bell size={20} strokeWidth={2} aria-hidden="true" />
              <h2 id="pf-notices-title">Avisos</h2>
            </div>
            <form onSubmit={saveNotices} aria-label="Avisos" className="stacked-form profile-form">
              <label className="check-row" htmlFor="pf-n-res">
                <input
                  id="pf-n-res"
                  type="checkbox"
                  checked={form.notifyReservations}
                  onChange={event => { markDirty('notices'); setForm({ ...form, notifyReservations: event.target.checked }); }}
                />
                <span>Avisos de reservas</span>
              </label>
              <label className="check-row" htmlFor="pf-n-sec">
                <input
                  id="pf-n-sec"
                  type="checkbox"
                  checked={form.notifySecurity}
                  onChange={event => { markDirty('notices'); setForm({ ...form, notifySecurity: event.target.checked }); }}
                />
                <span>Avisos de seguridad</span>
              </label>
              <div className={noticesDirty ? 'unsaved-bar profile-save-bar' : 'profile-save-bar'}>
                {noticesDirty && <strong>Tienes cambios sin guardar</strong>}
                <div>
                  {noticesDirty && <button type="button" className="secondary-button" disabled={busy} onClick={() => setForm(value => ({ ...value, notifyReservations: profile.notifyReservations, notifySecurity: profile.notifySecurity }))}>Descartar</button>}
                  <button type="submit" className={saved.notices ? 'saved-button' : undefined} disabled={busy || saved.notices || !noticesDirty}>
                    {saved.notices ? '✓ Guardado' : 'Guardar avisos'}
                  </button>
                </div>
              </div>
              {note('notices')}
            </form>
          </section>
        </div>
        <div id="profile-invitations" role="region" aria-label="Mis invitaciones" hidden={activeSection !== 'invitations'}>
          <MyInvitations
            showEmpty
            api={invitationApi}
            initialInvitations={invitations}
            onInvitationsChange={onInvitationsChange}
            onAccepted={onInvitationAccepted}
          />
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(closing)}
        title={closing?.title}
        description={closing?.text}
        variant="danger"
        confirmLabel="Sí, cerrar"
        onCancel={() => setClosing(null)}
        onConfirm={() => { closing.action(); setClosing(null); }}
      />
    </div>
  );
}
