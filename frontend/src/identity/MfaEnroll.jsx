import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

const codePattern = /^[0-9]{6}$/;

export function formatSecretGroups(secret) {
  return String(secret ?? '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');
}

export function buildQrSvgData(value) {
  const qr = QRCode.create(String(value), { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const parts = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) parts.push(`M${c} ${r}h1v1h-1z`);
    }
  }
  return { size, path: parts.join('') };
}

function CodeForm({ label, button, busy, onSubmit }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(null);
  function submit(event) {
    event.preventDefault();
    const value = code.trim();
    if (!codePattern.test(value)) { setProblem('El código tiene 6 dígitos.'); return; }
    setProblem(null); setCode('');
    onSubmit(value);
  }
  return <form onSubmit={submit}>
    <label htmlFor="mfa-code">{label}</label>
    <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6}
      onChange={event => setCode(event.target.value)} required />
    {problem && <p role="alert">{problem}</p>}
    <button type="submit" disabled={busy}>{button}</button>
  </form>;
}

function QrCode({ value }) {
  const { size, path } = buildQrSvgData(value);
  const quiet = 4;
  const viewSize = size + quiet * 2;
  return <div className="mfa-qr" style={{ background: '#fff', display: 'inline-block', padding: '8px', borderRadius: '8px' }}>
    <svg role="img" aria-label="Código QR para verificación en dos pasos" width="220" height="220"
      viewBox={`${-quiet} ${-quiet} ${viewSize} ${viewSize}`} shapeRendering="crispEdges">
      <rect x={-quiet} y={-quiet} width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  </div>;
}

/**
 * Segundo factor (TOTP) de cuentas con rol de plataforma.
 * mode="verify": sesión restringida tras iniciar sesión (MFA_PENDIENTE / VERIFY).
 * mode="enroll": activación (QR SVG generado con qrcode + clave manual agrupada de a 4 + botón Copiar + primer código).
 * La interfaz no decide nada: el servidor autoriza cada paso.
 */
export function MfaEnroll({ mode, api, onDone, onLogout, autoStart = false, alreadyActive = false }) {
  const [enrollment, setEnrollment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [done, setDone] = useState(alreadyActive);
  const [copied, setCopied] = useState(false);
  const autoStarted = useRef(false);

  useEffect(() => { if (alreadyActive) setDone(true); }, [alreadyActive]);

  const begin = useCallback(async () => {
    setBusy(true); setMessage(null); setCopied(false);
    try { setEnrollment(await api.enrollMfa()); }
    catch (error) {
      if (error?.status === 409) { setDone(true); setMessage('El segundo factor ya está activo.'); }
      else setMessage(error?.status === 403 ? 'Esta cuenta no requiere segundo factor.'
        : 'No se pudo iniciar el alta. Inténtalo de nuevo.');
    } finally { setBusy(false); }
  }, [api]);

  useEffect(() => {
    if (mode === 'enroll' && autoStart && !alreadyActive && !autoStarted.current) {
      autoStarted.current = true;
      void begin();
    }
  }, [mode, autoStart, alreadyActive, begin]);

  async function copySecret() {
    if (!enrollment?.secret) return;
    try {
      await navigator.clipboard.writeText(enrollment.secret);
      setCopied(true);
    } catch {
      setMessage('No se pudo copiar al portapapeles; selecciona la clave manualmente.');
    }
  }

  async function submit(call, success) {
    setBusy(true); setMessage(null);
    try { await call(); setEnrollment(null); setDone(true); if (success) success(); }
    catch (error) {
      setMessage(error?.status === 429 ? 'Demasiados intentos. Espera unos minutos.' : 'El código no es válido. Revisa la hora de tu dispositivo.');
    } finally { setBusy(false); }
  }

  if (mode === 'verify') {
    return <section className="account-panel" aria-labelledby="mfa-title">
      <h2 id="mfa-title">Segundo factor</h2>
      <p>Escribe el código de 6 dígitos de tu aplicación de autenticación para continuar.</p>
      <CodeForm label="Código de verificación" button="Verificar" busy={busy}
        onSubmit={code => void submit(() => api.verifyMfa(code), onDone)} />
      {message && <p role="alert">{message}</p>}
      <button type="button" onClick={onLogout}>Cerrar sesión</button>
    </section>;
  }

  return <section className={autoStart ? 'account-panel' : 'card'} aria-labelledby="mfa-enroll-title">
    <h2 id="mfa-enroll-title">Verificación en dos pasos</h2>
    <p className="card-hint">Obligatoria para cuentas con rol de plataforma: escanea el código QR con tu aplicación de autenticación e ingresa el código de 6 dígitos para activar tu acceso.</p>
    {done && <p role="status">Segundo factor activo en esta sesión.</p>}
    {!done && !enrollment && <button type="button" disabled={busy} onClick={() => void begin()}>
      {busy ? 'Generando código QR…' : 'Activar segundo factor'}
    </button>}
    {enrollment && <>
      <QrCode value={enrollment.otpauthUri} />
      <p>Si no puedes escanear, ingrésala a mano en tu app. <strong>Se muestra una sola vez.</strong></p>
      <p>
        <code aria-label="Clave del segundo factor">{formatSecretGroups(enrollment.secret)}</code>{' '}
        <button type="button" onClick={() => void copySecret()}>{copied ? 'Copiada' : 'Copiar'}</button>
      </p>
      <p><a href={enrollment.otpauthUri}>Abrir en la aplicación de autenticación</a></p>
      <CodeForm label="Primer código generado" button="Activar" busy={busy}
        onSubmit={code => void submit(() => api.activateMfa(code), onDone)} />
    </>}
    {message && <p role="alert">{message}</p>}
    {autoStart && onLogout && <button type="button" onClick={onLogout}>Cerrar sesión</button>}
  </section>;
}
