import React, { useEffect, useId, useRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { EmptyState } from './EmptyState.jsx';

export { EmptyState };

const NOTICE_ICONS = {
  info: Info,
  ok: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

export function StatusNotice({ children, kind = 'info', className = '' }) {
  const Icon = NOTICE_ICONS[kind] ?? Info;
  return (
    <p
      className={`status-notice status-${kind} ${className}`.trim()}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      <Icon size={18} strokeWidth={2} aria-hidden="true" className="ff-notice-icon" />
      <span>{children}</span>
    </p>
  );
}

export function Card({ as: Element = 'div', children, className = '', elevated = false, ...rest }) {
  return (
    <Element className={`surface-card${elevated ? ' is-elevated' : ''} ${className}`.trim()} {...rest}>
      {children}
    </Element>
  );
}

export function KpiCard({ label, value, hint = '', icon: Icon = null, tone = 'info', className = '' }) {
  return (
    <div className={`surface-card summary-card ff-kpi ff-kpi--${tone} ${className}`.trim()}>
      <div className="ff-kpi__head">
        <span className="ff-kpi__label">{label}</span>
        {Icon && (
          <span className="ff-kpi__icon" aria-hidden="true">
            <Icon size={18} strokeWidth={2} />
          </span>
        )}
      </div>
      <strong className="summary-value ff-kpi__value">{value}</strong>
      {hint && <small className="ff-kpi__hint">{hint}</small>}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  icon: Icon = null,
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      className={`ff-btn ff-btn--${variant} ff-btn--${size} button button-${variant} ${className}`.trim()}
      {...props}
    >
      {Icon && <Icon size={18} strokeWidth={2} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

export function Field({ id, label, hint = '', error = '', className = '', ...props }) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`form-field ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props} />
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
    </div>
  );
}

export function SelectField({ id, label, hint = '', error = '', children, className = '', ...props }) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`form-field ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <select id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props}>
        {children}
      </select>
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * Diálogo modal nativo de confirmación. Foco inicial seguro en el botón cancelar («Volver» por defecto).
 * Soporta `variant="danger"` para acciones destructivas (suspender, rechazar, desactivar, revocar, cancelar).
 */
export function ConfirmDialog({
  open = true,
  title,
  description,
  children,
  busy = false,
  variant = 'primary',
  cancelLabel = 'Volver',
  confirmLabel = 'Confirmar acción',
  onCancel,
  onConfirm,
}) {
  const uid = useId();
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const dialog = ref.current;
    if (dialog?.showModal) {
      try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
    } else {
      dialog?.setAttribute('open', '');
    }
    return () => { if (dialog?.open && dialog.close) dialog.close(); };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      className={`confirm-dialog${variant === 'danger' ? ' confirm-dialog--danger' : ''}`}
      aria-labelledby={`${uid}-title`}
      aria-describedby={description || children ? `${uid}-desc` : undefined}
      onCancel={event => { event.preventDefault(); onCancel(); }}
      onClick={event => { if (event.target === event.currentTarget) onCancel(); }}
    >
      <div className="confirm-dialog__head">
        {variant === 'danger' && (
          <span className="confirm-dialog__icon" aria-hidden="true">
            <AlertTriangle size={22} strokeWidth={2} />
          </span>
        )}
        <h3 id={`${uid}-title`}>{title}</h3>
      </div>
      {(description || children) && <p id={`${uid}-desc`} className="confirm-dialog__desc">{description ?? children}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary-button" autoFocus disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={variant === 'danger' ? 'ff-btn ff-btn--danger' : 'ff-btn ff-btn--primary'}
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
