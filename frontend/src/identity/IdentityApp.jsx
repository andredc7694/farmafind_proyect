import React, { useEffect, useState } from 'react';
import { ArrowRight, Store, UserCheck } from 'lucide-react';
import { AuthView } from './AuthView.jsx';
import { AccessLayout } from './AccessLayout.jsx';
import { PharmacySelector } from './PharmacySelector.jsx';
import { MyInvitations } from './MyInvitations.jsx';
import { PasswordReset } from './PasswordReset.jsx';
import { ForcedPasswordChange } from './ForcedPasswordChange.jsx';
import { MfaEnroll } from './MfaEnroll.jsx';
import { createSessionClient } from './session-client.js';
import { InventoryView } from '../inventory/InventoryView.jsx';
import { ReservationsView } from '../reservations/ReservationsView.jsx';
import { LocationAdmin } from '../geolocation/LocationAdmin.jsx';
import { panelSections } from '../app/navigation.js';

const identity = createSessionClient();

/**
 * F01.1 / F08.2 / Spec 037 (Fase 3 · T019): punto de acceso unificado «Mi cuenta» con títulos
 * en español sencillo, puerta de seguridad intacta y estilos Arctic Cyan.
 */
export function IdentityApp({ inventoryMode = false, reservationsMode = false, locationMode = false }) {
  const returnTo = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('return') === '/farmacias/solicitar'
    ? '/farmacias/solicitar' : null;
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState(null);
  const [profile, setProfile] = useState(null);
  const [pharmacies, setPharmacies] = useState([]);
  const [pharmacyStatus, setPharmacyStatus] = useState('loading');
  const [activePharmacyId, setActivePharmacyId] = useState(null);
  const [selectingPharmacyId, setSelectingPharmacyId] = useState(null);
  const [membershipsVersion, setMembershipsVersion] = useState(0);
  const [resetting, setResetting] = useState(() => typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).has('reset'));
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState(false);

  const restricted = Boolean(profile?.restriction);
  const mfaPending = profile?.restriction === 'MFA_PENDIENTE' || profile?.mfaRequirement === 'VERIFY';
  const mfaEnrollRequired = !restricted && profile?.mfaRequirement === 'ENROLL';
  const securityGate = restricted || mfaEnrollRequired;

  useEffect(() => {
    let current = true;
    identity.session().then(session => {
      if (current) {
        setProfile(session);
        setStatus(session ? 'authenticated' : 'anonymous');
        window.dispatchEvent(new Event('farmafind:session-changed'));
      }
    }).catch(() => {
      if (current) { setError(false); setStatus('unavailable'); }
    });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (status !== 'authenticated' || securityGate) {
      setPharmacies([]);
      setActivePharmacyId(null);
      return;
    }
    let current = true;
    setPharmacyStatus(previous => (previous === 'ready' ? previous : 'loading'));
    identity.memberships().then(own => {
      if (current) { setPharmacies(own); setPharmacyStatus('ready'); }
    }).catch(async () => {
      if (!current) return;
      setPharmacies([]);
      if (await recheckSession()) setPharmacyStatus('denied');
    });
    return () => { current = false; };
  }, [status, securityGate, membershipsVersion]);

  useEffect(() => {
    if (status !== 'authenticated') return undefined;
    const verifyOnFocus = () => {
      void recheckSession().then(alive => { if (alive) setMembershipsVersion(value => value + 1); });
    };
    window.addEventListener('focus', verifyOnFocus);
    return () => window.removeEventListener('focus', verifyOnFocus);
  }, [status]);

  async function recheckSession() {
    try {
      const session = await identity.session();
      if (session) { setProfile(session); return true; }
      setProfile(null);
      setActivePharmacyId(null);
      setStatus('expired');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    } catch {
      setProfile(null);
      setActivePharmacyId(null);
      setError(false);
      setStatus('unavailable');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    }
    return false;
  }

  async function register(credentials) {
    setError(false); setNotice(null); setStatus('loading');
    try {
      await identity.register(credentials);
      setNotice('Solicitud recibida. Si corresponde, ya puedes iniciar sesión.');
      setStatus('anonymous');
    } catch {
      setError(true); setStatus('anonymous');
    }
  }

  async function login(credentials) {
    setError(false); setNotice(null); setStatus('loading');
    try {
      await identity.login(credentials);
      const session = await identity.session();
      if (!session) throw new Error('Sesión no disponible');
      setProfile(session); setStatus('authenticated');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    } catch {
      setProfile(null); setError(true); setStatus('anonymous');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    }
  }

  async function changePassword(newPassword) {
    setPasswordBusy(true); setPasswordError(false);
    try {
      await identity.changeTemporaryPassword(newPassword);
      const session = await identity.session();
      if (!session) throw new Error('Sesión no disponible');
      setProfile(session);
      window.dispatchEvent(new Event('farmafind:session-changed'));
    } catch { setPasswordError(true); }
    finally { setPasswordBusy(false); }
  }

  async function logout() {
    setError(false); setNotice(null); setStatus('loading');
    try {
      await identity.logout();
      setProfile(null); setNotice('Sesión cerrada.'); setStatus('anonymous');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    } catch {
      if (await recheckSession()) { setError(true); setStatus('authenticated'); }
    }
  }

  async function selectPharmacy(pharmacyId) {
    setSelectingPharmacyId(pharmacyId);
    try {
      const selected = await identity.selectPharmacy(pharmacyId);
      setActivePharmacyId(selected.pharmacyId);
      setPharmacies(await identity.memberships());
      setPharmacyStatus('ready');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    } catch {
      setActivePharmacyId(null); setPharmacies([]);
      if (await recheckSession()) setPharmacyStatus('denied');
    } finally { setSelectingPharmacyId(null); }
  }

  const pageTitle = inventoryMode ? 'Inventario'
    : reservationsMode ? 'Mis reservas'
    : locationMode ? 'Ubicación de mi farmacia'
    : 'Mi cuenta';

  const showAccessLayout = status !== 'authenticated' || securityGate;

  return (
    <main className={showAccessLayout ? "page-stack identity-shell access-page" : "page-stack identity-shell"}>
      <h1 className={showAccessLayout && !reservationsMode ? "visually-hidden" : undefined}>{pageTitle}</h1>

      {status === 'anonymous' && reservationsMode && (
        <p className="search-subtitle">Inicia sesión para consultar tus reservas o solicitar una desde una oferta pública.</p>
      )}
      {status === 'anonymous' && (inventoryMode || locationMode) && (
        <p className="search-subtitle">Inicia sesión con una membresía autorizada para acceder a esta área.</p>
      )}

      {status === 'authenticated' && mfaPending && (
        <AccessLayout>
          <MfaEnroll
            mode="verify"
            api={identity}
            onLogout={logout}
            onDone={() => { void recheckSession(); window.dispatchEvent(new Event('farmafind:session-changed')); }}
          />
        </AccessLayout>
      )}
      {status === 'authenticated' && mfaEnrollRequired && (
        <AccessLayout>
          <MfaEnroll
            mode="enroll"
            autoStart
            api={identity}
            onLogout={logout}
            onDone={() => { void recheckSession(); window.dispatchEvent(new Event('farmafind:session-changed')); }}
          />
        </AccessLayout>
      )}
      {status === 'authenticated' && restricted && !mfaPending && (
        <AccessLayout>
          <ForcedPasswordChange busy={passwordBusy} error={passwordError} onSubmit={changePassword} onLogout={logout} />
        </AccessLayout>
      )}
      {status === 'anonymous' && resetting && (
        <AccessLayout>
          <PasswordReset
            api={identity}
            onDone={() => setResetting(false)}
            initialToken={typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('reset') ?? '' : ''}
          />
        </AccessLayout>
      )}
      {!(status === 'authenticated' && securityGate) && !(status === 'anonymous' && resetting) && (
        <AuthView
          status={status}
          error={error}
          notice={notice}
          profile={profile}
          returnTo={returnTo}
          onRegister={register}
          onLogin={login}
          onLogout={logout}
          onForgotPassword={() => setResetting(true)}
        />
      )}

      {status === 'authenticated' && !securityGate && !inventoryMode && !reservationsMode && !locationMode && (
        <p className="profile-link">
          <UserCheck size={18} strokeWidth={2} aria-hidden="true" />
          <span>
            <a href="/mi-perfil">Mi perfil</a> — datos, correo, contraseña, sesiones y avisos.
          </span>
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" className="profile-link-arrow" />
        </p>
      )}

      {status === 'authenticated' && !securityGate && !inventoryMode && !reservationsMode && !locationMode && (
        <MyInvitations onAccepted={() => setMembershipsVersion(value => value + 1)} />
      )}

      {status === 'authenticated' && !securityGate && (
        <PharmacySelector
          pharmacies={pharmacies}
          activePharmacyId={activePharmacyId}
          selectingPharmacyId={selectingPharmacyId}
          status={pharmacyStatus}
          onSelect={selectPharmacy}
          emptyNotice={inventoryMode || locationMode ? 'Esta área es para cuentas que trabajan en una farmacia. Tu cuenta todavía no tiene ninguna.' : null}
        />
      )}

      {status === 'authenticated' && !securityGate && reservationsMode && (
        <ReservationsView
          pharmacyId={activePharmacyId}
          capabilities={pharmacies.find(item => item.pharmacyId === activePharmacyId)?.delegationCodes ?? []}
        />
      )}

      {status === 'authenticated' && !securityGate && locationMode && (
        <LocationAdmin
          pharmacyId={activePharmacyId}
          delegationCodes={pharmacies.find(item => item.pharmacyId === activePharmacyId)?.delegationCodes ?? []}
        />
      )}
      {status === 'authenticated' && !securityGate && locationMode && activePharmacyId
        && !(pharmacies.find(item => item.pharmacyId === activePharmacyId)?.delegationCodes ?? [])
          .some(code => code === 'GEO_LOCATION_PROPOSE' || code === 'GEO_LOCATION_REVIEW') && (
        <p role="status">No tienes permiso para administrar la ubicación de esta farmacia.</p>
      )}

      {status === 'authenticated' && !securityGate && !inventoryMode && !reservationsMode && !locationMode
        && (pharmacies.some(item => panelSections(item.delegationCodes ?? []).length > 0) || Boolean(activePharmacyId)) && (
        <section className="surface-card identity-panel-shortcut" aria-labelledby="identity-panel-link-title">
          <div className="section-title-row">
            <Store size={20} strokeWidth={2} aria-hidden="true" />
            <h2 id="identity-panel-link-title">Gestión de tu farmacia</h2>
          </div>
          <p className="card-hint">
            Administra inventario, importaciones, reservas, ubicación y personal desde un solo lugar.
          </p>
          <div className="card-actions">
            <a className="button-link" href="/farmacias/panel">
              Ir a mi panel de farmacia
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </a>
          </div>
        </section>
      )}

      {status === 'authenticated' && !securityGate && activePharmacyId && !reservationsMode && !locationMode && inventoryMode && (
        <InventoryView
          pharmacyId={activePharmacyId}
          capabilities={pharmacies.find(item => item.pharmacyId === activePharmacyId)?.delegationCodes ?? []}
        />
      )}
    </main>
  );
}
