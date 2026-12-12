import React, { useState } from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { Stepper } from '../design/Stepper.jsx';

const minimum = 12;

const RESET_STEPS = [
  { id: 'request', label: 'Solicitar código', description: 'Ingresa el correo de tu cuenta' },
  { id: 'confirm', label: 'Nueva contraseña', description: 'Escribe el código y tu nueva contraseña' },
];

/**
 * Dos pasos con Stepper: pedir el código por correo y definir la contraseña nueva.
 * Nunca confirma si la cuenta existe (Spec 037 Fase 3 · T020).
 */
export function PasswordReset({ api, onDone, initialToken = '' }) {
  const [step, setStep] = useState(initialToken ? 'confirm' : 'request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [problem, setProblem] = useState(null);
  const [finished, setFinished] = useState(false);

  async function request(event) {
    event.preventDefault();
    setBusy(true); setProblem(null);
    try {
      await api.requestPasswordReset(email.trim());
      setMessage('Si existe una cuenta con ese correo, recibirás un código para restablecer tu contraseña. El código vence en 30 minutos.');
      setStep('confirm');
    } catch {
      setProblem('No se pudo procesar la solicitud. Revisa el correo e inténtalo de nuevo en unos minutos.');
    } finally { setBusy(false); }
  }

  async function confirm(event) {
    event.preventDefault();
    if (password.length < minimum) { setProblem(`La contraseña debe tener al menos ${minimum} caracteres.`); return; }
    if (password !== repeat) { setProblem('Las dos contraseñas no coinciden.'); return; }
    setBusy(true); setProblem(null);
    const value = password;
    setPassword(''); setRepeat('');
    try {
      await api.confirmPasswordReset({ token: token.trim(), newPassword: value });
      setToken(''); setFinished(true);
    } catch {
      setProblem('El código no es válido o ya venció. Solicita uno nuevo.');
    } finally { setBusy(false); }
  }

  if (finished) {
    return (
      <section className="account-panel surface-card" aria-labelledby="reset-title">
        <Stepper steps={RESET_STEPS} currentStep={2} ariaLabel="Pasos para restablecer contraseña" />
        <div className="section-title-row">
          <CheckCircle2 size={22} strokeWidth={2} aria-hidden="true" />
          <h2 id="reset-title">Contraseña restablecida</h2>
        </div>
        <p className="notice-ok" role="status">
          Tu contraseña se cambió y se cerraron tus otras sesiones. Ya puedes iniciar sesión.
        </p>
        <div className="card-actions">
          <button type="button" onClick={onDone}>Ir a iniciar sesión</button>
        </div>
      </section>
    );
  }

  return (
    <section className="account-panel surface-card" aria-labelledby="reset-title">
      <div className="section-title-row">
        <KeyRound size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="reset-title">Restablecer contraseña</h2>
      </div>
      <Stepper
        steps={RESET_STEPS}
        currentStep={step === 'request' ? 0 : 1}
        ariaLabel="Pasos para restablecer contraseña"
      />
      {message && <p className="notice" role="status">{message}</p>}

      {step === 'request' && (
        <form onSubmit={request}>
          <label htmlFor="reset-email">Correo electrónico de tu cuenta</label>
          <input
            id="reset-email"
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
            maxLength={254}
            autoComplete="email"
          />
          {problem && <p className="notice-error" role="alert">{problem}</p>}
          <div className="card-actions">
            <button type="submit" disabled={busy}>Enviar código</button>
            <button type="button" className="secondary-button" onClick={() => setStep('confirm')}>Ya tengo un código</button>
            <button type="button" className="secondary-button" onClick={onDone}>Volver</button>
          </div>
        </form>
      )}

      {step === 'confirm' && (
        <form onSubmit={confirm}>
          <label htmlFor="reset-token">Código recibido</label>
          <input
            id="reset-token"
            value={token}
            onChange={event => setToken(event.target.value)}
            required
            maxLength={200}
            autoComplete="off"
          />
          <label htmlFor="reset-password">Contraseña nueva (mínimo {minimum} caracteres)</label>
          <input
            id="reset-password"
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            required
            maxLength={128}
            autoComplete="new-password"
          />
          <label htmlFor="reset-repeat">Repite la contraseña nueva</label>
          <input
            id="reset-repeat"
            type="password"
            value={repeat}
            onChange={event => setRepeat(event.target.value)}
            required
            maxLength={128}
            autoComplete="new-password"
          />
          {problem && <p className="notice-error" role="alert">{problem}</p>}
          <div className="card-actions">
            <button type="submit" disabled={busy}>Cambiar contraseña</button>
            <button type="button" className="secondary-button" onClick={() => { setStep('request'); setMessage(null); setProblem(null); }}>
              Pedir otro código
            </button>
            <button type="button" className="secondary-button" onClick={onDone}>Volver</button>
          </div>
        </form>
      )}
    </section>
  );
}
