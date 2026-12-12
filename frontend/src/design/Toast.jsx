import React, { useEffect } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const ICONS = {
  ok: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
};

/**
 * Spec 037: notificación accesible. Los éxitos/avisos pueden cerrarse solos; los errores nunca se ocultan solos.
 */
export function Toast({
  kind = 'info',
  message,
  onClose,
  autoHideMs = 6000,
  className = '',
}) {
  useEffect(() => {
    if (!message || !onClose || kind === 'error' || !autoHideMs || autoHideMs <= 0) return undefined;
    const timer = setTimeout(onClose, autoHideMs);
    return () => clearTimeout(timer);
  }, [message, onClose, kind, autoHideMs]);

  if (!message) return null;
  const Icon = ICONS[kind] ?? Info;
  const isError = kind === 'error';

  return (
    <div
      className={`ff-toast ff-toast--${kind} ${className}`.trim()}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      <Icon size={20} strokeWidth={2} aria-hidden="true" className="ff-toast__icon" />
      <p className="ff-toast__text">{message}</p>
      {onClose && (
        <button
          type="button"
          className="ff-toast__close"
          onClick={onClose}
          aria-label="Cerrar aviso"
        >
          <X size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
