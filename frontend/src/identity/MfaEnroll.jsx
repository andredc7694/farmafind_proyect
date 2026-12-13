import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import { StatusBadge } from '../design/StatusBadge.jsx';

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
  const inputId = useId();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(null);
  function submit(event) {
    event.preventDefault();
    const value = code.trim();
    if (!codePattern.test(value)) { setProblem('El código tiene 6 dígitos.'); return; }
    setProblem(null); setCode('');
    onSubmit(value);
  }
  return (
    <form onSubmit={submit}>
      <label htmlFor={inputId}>{label}</label>
      <div className="mfa-code-entry">
        <input
          id={inputId}
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          maxLength={6}
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? inputId + "-error" : undefined}
          onChange={event => setCode(event.target.value)}
          required
        />
        <div className="mfa-code-cells" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} data-active={index === Math.min(code.length, 5)}>{code[index]}</span>
          ))}
        </div>
      </div>
      {problem && <p id={inputId + "-error"} className="notice-error" role="alert">{problem}</p>}
      <button type="submit" disabled={busy}>{button}</button>
    </form>
  );
}

/** Contenedor blanco explícito del QR para garantizar lectura fiable con cámara incluso en modo oscuro. */
function QrCode({ value }) {
  const { size, path } = buildQrSvgData(value);
  const quiet = 4;
  const viewSize = size + quiet * 2;
  return (
    <div className="mfa-qr mfa-qr-safe" data-qr-safe="light" style={{ background: '#ffffff', display: 'inline-block', padding: '12px', borderRadius: '14px' }}>
      <svg
        role="img"
        aria-label="Código QR para verificación en dos pasos"
        width="220"
        height="220"
        viewBox={`${-quiet} ${-quiet} ${viewSize} ${viewSize}`}
        shapeRendering="crispEdges"
      >
        <rect x={-quiet} y={-quiet} width={viewSize} height={viewSize} fill="#ffffff" />
        <path d={path} fill="#000000" />
      </svg>
    </div>
  );
}

/**
 * Segundo factor (TOTP) de cuentas con rol de plataforma (Spec 037 Fase 3 · T020).
 * Contenedor blanco seguro del QR en modo oscuro, clave agrupada con botón Copiar Lucide.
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
    return (
      <section className="account-panel surface-card" aria-labelledby="mfa-title">
        <div className="section-title-row">
          <ShieldCheck size={20} strokeWidth={2} aria-hidden="true" />
          <h2 id="mfa-title">Segundo factor</h2>
        </div>
        <p className="field-hint">Escribe el código de 6 dígitos de tu aplicación de autenticación para continuar.</p>
        <CodeForm
          label="Código de verificación"
          button="Verificar"
          busy={busy}
          onSubmit={code => void submit(() => api.verifyMfa(code), onDone)}
        />
        {message && <p className="notice-error" role="alert">{message}</p>}
        <div className="card-actions">
          <button type="button" className="secondary-button" onClick={onLogout}>Cerrar sesión</button>
        </div>
      </section>
    );
  }

  return (
    <section className={autoStart ? 'account-panel surface-card' : 'card'} aria-labelledby="mfa-enroll-title">
      <div className="offer-head-row">
        <div className="section-title-row">
          <ShieldCheck size={20} strokeWidth={2} aria-hidden="true" />
          <h2 id="mfa-enroll-title">Verificación en dos pasos</h2>
        </div>
        {done && <StatusBadge tone="success">Activa</StatusBadge>}
      </div>
      <p className="card-hint">
        Obligatoria para cuentas con rol de plataforma: escanea el código QR con tu aplicación de autenticación e ingresa el código de 6 dígitos para activar tu acceso.
      </p>
      {done && <p className="notice-ok" role="status">Segundo factor activo en esta sesión.</p>}
      {!done && !enrollment && (
        <button type="button" disabled={busy} onClick={() => void begin()}>
          {busy ? 'Generando código QR…' : 'Activar segundo factor'}
        </button>
      )}
      {enrollment && (
        <div className="mfa-enroll-body">
          <QrCode value={enrollment.otpauthUri} />
          <p className="field-hint">
            Si no puedes escanear, ingrésala a mano en tu app. <strong>Se muestra una sola vez.</strong>
          </p>
          <div className="mfa-secret-row">
            <code className="mfa-secret-code" aria-label="Clave del segundo factor">
              {formatSecretGroups(enrollment.secret)}
            </code>
            <button type="button" className="secondary-button" onClick={() => void copySecret()}>
              {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={2} aria-hidden="true" />}
              <span>{copied ? 'Copiada' : 'Copiar'}</span>
            </button>
          </div>
          <p className="pharmacy-directions">
            <a href={enrollment.otpauthUri}>
              <span>Abrir en la aplicación de autenticación</span>
              <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            </a>
          </p>
          <CodeForm
            label="Primer código generado"
            button="Activar"
            busy={busy}
            onSubmit={code => void submit(() => api.activateMfa(code), onDone)}
          />
        </div>
      )}
      {message && <p className="notice-error" role="alert">{message}</p>}
      {autoStart && onLogout && (
        <div className="card-actions">
          <button type="button" className="secondary-button" onClick={onLogout}>Cerrar sesión</button>
        </div>
      )}
    </section>
  );
}
