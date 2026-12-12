import React from 'react';
import { LogIn, LogOut, UserPlus } from 'lucide-react';
import { StatusBadge } from '../design/StatusBadge.jsx';

function submitCredentials(event, action) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const credentials = { email: String(data.get('email') ?? ''), password: String(data.get('password') ?? '') };
  form.reset();
  action(credentials);
}

/**
 * Presentation only; session, CSRF and authorization remain server responsibilities.
 * Spec 037 (Fase 3 · T019): acceso/registro Arctic Cyan y terminología unificada («contraseña»).
 */
export function AuthView({
  status = 'anonymous',
  error = false,
  notice = null,
  profile = null,
  returnTo = null,
  onRegister,
  onLogin,
  onLogout,
  onForgotPassword,
}) {
  if (status === 'authenticated') {
    return (
      <section className="account-panel surface-card session-card" aria-labelledby="identity-title">
        <div className="offer-head-row">
          <h2 id="identity-title">Sesión activa</h2>
          <StatusBadge tone="success">Conectado</StatusBadge>
        </div>
        {profile?.email && <p>Correo de tu perfil: <strong>{profile.email}</strong></p>}
        <div className="card-actions">
          {returnTo && (
            <a className="button-link" href={returnTo}>Continuar con la solicitud de farmacia</a>
          )}
          <button type="button" className="secondary-button" onClick={onLogout}>
            <LogOut size={16} strokeWidth={2} aria-hidden="true" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="account-panel" aria-labelledby="identity-title">
      <h2 id="identity-title">Acceso a FarmaFind</h2>
      {status === 'unavailable' && (
        <p className="notice-error" role="alert">
          El servicio de identidad no está disponible temporalmente. Comprueba la conexión e inténtalo de nuevo.{' '}
          <a href="/identity">Reintentar</a>
        </p>
      )}
      {status === 'expired' && (
        <p className="notice" role="status">Tu sesión terminó o expiró. Inicia sesión nuevamente.</p>
      )}
      {notice && <p className="notice-ok" role="status">{notice}</p>}
      {error && (
        <p className="notice-error" role="alert">
          No se pudo completar la solicitud. Revisa los datos e inténtalo de nuevo.
        </p>
      )}

      <div className="auth-forms">
        <form onSubmit={event => submitCredentials(event, onRegister)}>
          <div className="section-title-row">
            <UserPlus size={19} strokeWidth={2} aria-hidden="true" />
            <h3>Crear cuenta</h3>
          </div>
          <label htmlFor="register-email">Correo electrónico</label>
          <input id="register-email" name="email" type="email" autoComplete="email" required maxLength={254} />
          <label htmlFor="register-password">Contraseña</label>
          <input id="register-password" name="password" type="password" autoComplete="new-password" required />
          <button type="submit" disabled={status === 'loading'}>Crear cuenta</button>
        </form>

        <form onSubmit={event => submitCredentials(event, onLogin)}>
          <div className="section-title-row">
            <LogIn size={19} strokeWidth={2} aria-hidden="true" />
            <h3>Iniciar sesión</h3>
          </div>
          <label htmlFor="login-email">Usuario o correo electrónico</label>
          <input id="login-email" name="email" type="text" autoComplete="username" required maxLength={254} />
          <label htmlFor="login-password">Contraseña</label>
          <input id="login-password" name="password" type="password" autoComplete="current-password" required />
          <button type="submit" disabled={status === 'loading'}>Iniciar sesión</button>
          {onForgotPassword && (
            <p className="auth-forgot">
              <button type="button" className="link-button" onClick={onForgotPassword}>
                Olvidé mi contraseña
              </button>
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
