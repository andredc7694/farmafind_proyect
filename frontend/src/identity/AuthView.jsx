import React, { useState } from 'react';
import { AccessLayout } from './AccessLayout.jsx';
import { Field } from '../design/Primitives.jsx';
import { Tabs } from '../design/Tabs.jsx';

const accessTabs = [
  { id: 'login', label: 'Ingresar', panelId: 'access-login' },
  { id: 'register', label: 'Crear cuenta', panelId: 'access-register' },
];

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
  onRegister,
  onLogin,
  onForgotPassword,
}) {
  const [tab, setTab] = useState('login');

  return (
    <AccessLayout>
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

        <Tabs tabs={accessTabs} activeId={tab} onChange={setTab} ariaLabel="Acceso a FarmaFind" variant="underline" />
        <div id="access-login" role="tabpanel" aria-label="Ingresar" hidden={tab !== 'login'}>
          <form className="stacked-form" onSubmit={event => submitCredentials(event, onLogin)}>
            <Field id="login-email" label="Usuario o correo electrónico" name="email" type="text"
              autoComplete="username" required maxLength={254} />
            <div className="form-field">
              <div className="access-password-label">
                <label htmlFor="login-password">Contraseña</label>
                {onForgotPassword && (
                  <button type="button" className="link-button" onClick={onForgotPassword}>
                    ¿Olvidaste tu contraseña?
                  </button>
                )}
              </div>
              <input id="login-password" name="password" type="password" autoComplete="current-password" required />
            </div>
            <button type="submit" className="ff-btn ff-btn--primary" disabled={status === 'loading'}>Iniciar sesión</button>
          </form>
          <p className="access-register-link">
            ¿No tienes cuenta? <button type="button" className="link-button" onClick={() => setTab('register')}>Crea una gratis</button>
          </p>
        </div>
        <div id="access-register" role="tabpanel" aria-label="Crear cuenta" hidden={tab !== 'register'}>
          <form className="stacked-form" onSubmit={event => submitCredentials(event, onRegister)}>
            <Field id="register-email" label="Correo electrónico" name="email" type="email"
              autoComplete="email" required maxLength={254} />
            <Field id="register-password" label="Contraseña" name="password" type="password" autoComplete="new-password" required />
            <button type="submit" className="ff-btn ff-btn--primary" disabled={status === 'loading'}>Crear cuenta</button>
          </form>
        </div>
      </section>
    </AccessLayout>
  );
}
