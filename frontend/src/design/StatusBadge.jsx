import React from 'react';

/**
 * Spec 037: mapa único de estados hacia máximo 4 colores semánticos (info, success, warning, danger) + neutro.
 * El color siempre acompaña texto visible; nunca comunica estado por sí solo.
 */
export const STATUS_TONE_MAP = Object.freeze({
  // Informativo (azul / cian)
  EN_REVISION: 'info',
  NUEVO: 'info',
  SE_ACTUALIZARA: 'info',
  ACTUALIZADO: 'info',
  ABIERTO: 'info',
  // Éxito (jade)
  DISPONIBLE: 'success',
  ACTIVA: 'success',
  ACTIVO: 'success',
  APROBADA: 'success',
  CONFIRMADA: 'success',
  ENTREGADA: 'success',
  VERIFICADA: 'success',
  LISTO: 'success',
  CORRECTA: 'success',
  YA_EXISTE: 'success',
  // Advertencia (ámbar)
  PENDIENTE: 'warning',
  OBSERVADA: 'warning',
  PROPUESTA: 'warning',
  STOCK_BAJO: 'warning',
  POR_VENCER: 'warning',
  POR_COMPLETAR: 'warning',
  AVISO: 'warning',
  BAJO_MINIMO: 'warning',
  // Peligro (rojo)
  SIN_STOCK: 'danger',
  RECHAZADA: 'danger',
  INACTIVA: 'danger',
  INACTIVO: 'danger',
  SUSPENDIDA: 'danger',
  EXPIRADA: 'danger',
  ERROR: 'danger',
  INCORRECTA: 'danger',
  DESACTIVADO: 'danger',
  URGENCIA: 'danger',
  EXCLUIDA: 'danger',
  // Neutro (pizarra)
  BORRADOR: 'neutral',
  CANCELADA: 'neutral',
  SIN_CAMBIOS: 'neutral',
  REEMPLAZADA: 'neutral',
  CERRADO: 'neutral',
  SIN_UBICACION: 'neutral',
});

export function statusToneFor(code) {
  if (!code) return 'neutral';
  return STATUS_TONE_MAP[String(code).trim().toUpperCase()] ?? 'neutral';
}

export function StatusBadge({ tone, status, icon: Icon = null, children, className = '' }) {
  const resolvedTone = tone ?? statusToneFor(status);
  return (
    <span className={`ff-badge ff-badge--${resolvedTone} ${className}`.trim()}>
      {Icon && <Icon size={14} strokeWidth={2} aria-hidden="true" className="ff-badge__icon" />}
      <span>{children}</span>
    </span>
  );
}
