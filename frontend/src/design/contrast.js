/** F08.1 / Spec 037: razón de contraste WCAG 2.x entre dos colores sRGB (#rgb o #rrggbb). Sin dependencias. */
const channel = value => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function parseHex(color) {
  const text = String(color).trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) return short.slice(1).map(part => parseInt(part + part, 16));
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(text);
  if (long) return long.slice(1).map(part => parseInt(part, 16));
  throw new Error(`Color no admitido: ${color}`);
}

export function luminance(color) {
  const [r, g, b] = parseHex(color);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(foreground, background) {
  const a = luminance(foreground); const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Pares (primer plano, fondo, mínimo) usados por el sistema Arctic Cyan en claro y oscuro:
 * texto normal ≥ 4.5:1; controles, iconos grandes y foco ≥ 3:1.
 */
export const requiredPairs = [
  // Superficies y tintas principales
  ['ink', 'canvas', 4.5], ['ink', 'surface', 4.5], ['ink', 'surface-soft', 4.5], ['ink', 'surface-elevated', 4.5],
  ['ink', 'cyan-tint', 4.5], ['ink', 'jade-tint', 4.5], ['ink', 'amber-tint', 4.5], ['ink', 'selection', 4.5],
  ['ink', 'tint', 4.5], ['ink', 'tint-2', 4.5], ['ink', 'tint-3', 4.5], ['ink', 'tint-4', 4.5], ['ink', 'mint', 4.5],
  ['ink-muted', 'canvas', 4.5], ['ink-muted', 'surface', 4.5], ['ink-muted', 'surface-soft', 4.5], ['ink-muted', 'tint-4', 4.5],
  // Acentos primarios y semánticos (4 colores + neutro)
  ['primary', 'surface', 4.5], ['primary', 'canvas', 4.5], ['on-primary', 'primary', 4.5],
  ['cyan-ink', 'cyan-tint', 4.5], ['cyan-ink', 'surface', 4.5],
  ['jade-dark', 'surface', 4.5], ['jade-dark', 'jade-tint', 4.5], ['jade', 'surface', 3],
  ['amber-ink', 'amber-tint', 4.5], ['amber-ink', 'surface', 4.5],
  ['danger', 'surface', 4.5], ['danger', 'canvas', 4.5], ['danger', 'danger-tint', 4.5], ['on-danger', 'danger', 4.5],
  ['neutral-ink', 'neutral-bg', 4.5],
  // Acento de FarmaIA
  ['farmaia-accent', 'surface-elevated', 4.5], ['farmaia-accent', 'farmaia-accent-tint', 4.5],
  // Compatibilidad y controles
  ['petrol', 'surface', 4.5], ['emerald', 'surface', 3], ['emerald-dark', 'surface', 4.5], ['emerald-dark', 'mint', 4.5],
  ['on-accent', 'emerald', 4.5],
  ['control-border', 'surface', 3], ['line-strong', 'surface', 3], ['focus', 'surface', 3], ['focus', 'canvas', 3],
  // Chips de estado (consolidados en máx. 4 colores semánticos)
  ['badge-pending-ink', 'badge-pending-bg', 4.5], ['badge-review-ink', 'badge-review-bg', 4.5],
  ['badge-observed-ink', 'badge-observed-bg', 4.5], ['badge-rejected-ink', 'badge-rejected-bg', 4.5],
  ['danger', 'badge-rejected-bg', 4.5],
];
