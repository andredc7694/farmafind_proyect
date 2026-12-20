import React, { useEffect, useState } from 'react';
import { AuthView } from './AuthView.jsx';
import { AccessLayout } from './AccessLayout.jsx';
import { PasswordReset } from './PasswordReset.jsx';
import { ForcedPasswordChange } from './ForcedPasswordChange.jsx';
import { MfaEnroll } from './MfaEnroll.jsx';
import { createSessionClient } from './session-client.js';
import { ReservationsView } from '../reservations/ReservationsView.jsx';

const identity = createSessionClient();

/**
 * F01.1 / F08.2 / Spec 037 (Fase 3 · T019): punto de acceso unificado «Mi cuenta» con títulos
 * en español sencillo, puerta de seguridad intacta y estilos Arctic Cyan.
 */
const replaceLocation = destination => window.location.replace(destination);

export function IdentityApp({ reservationsMode = false, onRedirect = replaceLocation }) {
  const returnTo = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('return') === '/farmacias/solicitar'
    ? '/farmacias/solicitar' : null;
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState(null);
  const [profile, setProfile] = useState(null);
  const [registering, setRegistering] = useState(false);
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

  // Sesión lista: entrada directa al destino, sin vistas intermedias.
  const leaving = status === 'authenticated' && !securityGate && !reservationsMode;
  useEffect(() => {
    if (leaving) onRedirect(returnTo ?? '/mi-perfil');
  }, [leaving, returnTo, onRedirect]);

  useEffect(() => {
    if (status !== 'authenticated') return undefined;
    const verifyOnFocus = () => {
      void recheckSession();
    };
    window.addEventListener('focus', verifyOnFocus);
    return () => window.removeEventListener('focus', verifyOnFocus);
  }, [status]);

  async function recheckSession() {
    try {
      const session = await identity.session();
      if (session) { setProfile(session); return true; }
      setProfile(null);
      setStatus('expired');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    } catch {
      setProfile(null);
      setError(false);
      setStatus('unavailable');
      window.dispatchEvent(new Event('farmafind:session-changed'));
    }
    return false;
  }

  async function register(credentials) {
    setError(false); setNotice(null); setRegistering(true);
    try {
      await identity.register(credentials);
      setNotice('Solicitud recibida. Si corresponde, ya puedes iniciar sesión.');
      setStatus('anonymous');
    } catch {
      setError(true); setStatus('anonymous');
    } finally {
      setRegistering(false);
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

  const pageTitle = reservationsMode ? 'Mis reservas' : 'Mi cuenta';
  const showAccessLayout = status !== 'authenticated' || securityGate;

  // /reservations: con sesión normal muestra solo las reservas; sin sesión, el acceso en la misma URL (conserva la oferta).
  if (reservationsMode && status === 'loading') {
    return <main className="page-stack reservations-page"><p role="status">Cargando reservas…</p></main>;
  }
  if (reservationsMode && status === 'authenticated' && !securityGate) {
    return <main className="page-stack reservations-page"><ReservationsView /></main>;
  }

  if (status === 'loading' || leaving) {
    return (
      <main className="page-stack identity-shell" aria-busy="true">
        <p role="status" className="identity-loading">Cargando tu cuenta…</p>
      </main>
    );
  }

  return (
    <main className={showAccessLayout ? "page-stack identity-shell access-page" : "page-stack identity-shell"}>
      <h1 className={showAccessLayout && !reservationsMode ? "visually-hidden" : undefined}>{pageTitle}</h1>

      {status === 'anonymous' && reservationsMode && (
        <p className="search-subtitle">Inicia sesión para consultar tus reservas o solicitar una desde una oferta pública.</p>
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
      {status !== 'authenticated' && !(status === 'anonymous' && resetting) && (
        <AuthView
          status={registering ? 'loading' : status}
          error={error}
          notice={notice}
          onRegister={register}
          onLogin={login}
          onForgotPassword={() => setResetting(true)}
        />
      )}
    </main>
  );
}
