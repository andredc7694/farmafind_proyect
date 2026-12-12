import React, { useState } from 'react';
import { Lock } from 'lucide-react';

const minimum = 12;

/**
 * Primer ingreso con contraseña temporal: no se puede usar nada más hasta definir la contraseña definitiva.
 * Spec 037 (Fase 3 · T020).
 */
export function ForcedPasswordChange({ onSubmit, onLogout, busy = false, error = false }) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [problem, setProblem] = useState(null);

  function submit(event) {
    event.preventDefault();
    if (password.length < minimum) { setProblem(`La contraseña debe tener al menos ${minimum} caracteres.`); return; }
    if (password !== repeat) { setProblem('Las dos contraseñas no coinciden.'); return; }
    setProblem(null);
    const value = password;
    setPassword(''); setRepeat('');
    onSubmit(value);
  }

  return (
    <section className="account-panel surface-card" aria-labelledby="forced-change-title">
      <div className="section-title-row">
        <Lock size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="forced-change-title">Define tu contraseña definitiva</h2>
      </div>
      <p className="field-hint">
        Ingresaste con una contraseña temporal. Antes de continuar debes elegir tu propia contraseña; la temporal ya no se podrá usar.
      </p>
      <form onSubmit={submit}>
        <label htmlFor="new-password">Contraseña nueva (mínimo {minimum} caracteres)</label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          required
          maxLength={128}
        />
        <label htmlFor="repeat-password">Repite la contraseña nueva</label>
        <input
          id="repeat-password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={event => setRepeat(event.target.value)}
          required
          maxLength={128}
        />
        {problem && <p className="notice-error" role="alert">{problem}</p>}
        {error && !problem && <p className="notice-error" role="alert">No se pudo guardar la contraseña. Inténtalo de nuevo.</p>}
        <div className="card-actions">
          <button type="submit" disabled={busy}>Guardar contraseña y continuar</button>
          <button type="button" className="secondary-button" onClick={onLogout}>Cerrar sesión</button>
        </div>
      </form>
    </section>
  );
}
