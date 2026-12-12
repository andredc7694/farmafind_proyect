import React, { useId } from 'react';

/**
 * Spec 037: mapeo automático de las 16 formas farmacéuticas de la BD a 11 ilustraciones SVG originales
 * con volumen + 1 ilustración genérica de respaldo. Sin fotos externas; se adaptan al tema claro y oscuro.
 */
export const DOSAGE_ILLUSTRATION_MAP = Object.freeze({
  tableta: 'tablet',
  capsula: 'capsule',
  jarabe: 'bottle',
  suspension: 'bottle',
  solucion: 'bottle',
  gotas: 'dropper',
  crema: 'tube',
  gel: 'tube',
  unguento: 'tube',
  inyectable: 'ampoule',
  supositorio: 'suppository',
  ovulo: 'suppository',
  sobre: 'sachet',
  parche: 'patch',
  spray: 'spray',
  inhalador: 'inhaler',
});

export function resolveDosageIllustration(formaFarmaceutica) {
  const key = String(formaFarmaceutica ?? '').trim().toLowerCase();
  return DOSAGE_ILLUSTRATION_MAP[key] ?? 'generic';
}

const SIZES = { sm: 40, md: 56, lg: 72 };

function Artwork({ kind, gradId }) {
  switch (kind) {
    case 'tablet':
      return <>
        <rect x="8" y="10" width="48" height="44" rx="10" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <circle cx="22" cy="24" r="6.5" fill={`url(#${gradId}-pri)`} />
        <path d="M18.5 24h7" stroke="var(--surface)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="42" cy="24" r="6.5" fill={`url(#${gradId}-jade)`} />
        <path d="M38.5 24h7" stroke="var(--surface)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="22" cy="40" r="6.5" fill={`url(#${gradId}-jade)`} />
        <path d="M18.5 40h7" stroke="var(--surface)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="42" cy="40" r="6.5" fill={`url(#${gradId}-pri)`} />
        <path d="M38.5 40h7" stroke="var(--surface)" strokeWidth="1.6" strokeLinecap="round" />
      </>;
    case 'capsule':
      return <>
        <g transform="rotate(-32 32 32)">
          <rect x="10" y="21" width="44" height="22" rx="11" fill={`url(#${gradId}-pri)`} />
          <path d="M32 21h11a11 11 0 0 1 0 22H32V21z" fill={`url(#${gradId}-jade)`} />
          <path d="M17 26h12" stroke="var(--surface)" strokeWidth="2.4" strokeLinecap="round" opacity="0.65" />
          <rect x="10" y="21" width="44" height="22" rx="11" fill="none" stroke="var(--primary)" strokeWidth="1.5" opacity="0.4" />
        </g>
      </>;
    case 'bottle':
      return <>
        <rect x="23" y="8" width="18" height="7" rx="3" fill={`url(#${gradId}-pri)`} />
        <path d="M25 15h14v5l6 6v26a5 5 0 0 1-5 5H24a5 5 0 0 1-5-5V26l6-6v-5z" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <rect x="22" y="30" width="20" height="16" rx="3" fill={`url(#${gradId}-jade)`} opacity="0.88" />
        <path d="M32 34v8M28 38h8" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" />
      </>;
    case 'dropper':
      return <>
        <path d="M27 8h10l-1 10h-8L27 8z" fill={`url(#${gradId}-pri)`} />
        <rect x="24" y="18" width="16" height="5" rx="2" fill="var(--primary)" />
        <rect x="19" y="23" width="26" height="31" rx="7" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <path d="M32 31c3.5 5 5.5 7.4 5.5 10.2a5.5 5.5 0 1 1-11 0c0-2.8 2-5.2 5.5-10.2z" fill={`url(#${gradId}-pri)`} />
      </>;
    case 'tube':
      return <>
        <path d="M12 18l30 8v12l-30 8V18z" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
        <rect x="8" y="16" width="5" height="32" rx="2" fill={`url(#${gradId}-pri)`} />
        <rect x="42" y="27" width="10" height="10" rx="2.5" fill={`url(#${gradId}-jade)`} />
        <rect x="18" y="26" width="17" height="12" rx="3" fill={`url(#${gradId}-jade)`} opacity="0.85" />
      </>;
    case 'ampoule':
      return <>
        <path d="M28 8h8l-2 10 6 7v25a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5V25l6-7-2-10z" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M24 37h16v13a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4V37z" fill={`url(#${gradId}-pri)`} opacity="0.82" />
        <path d="M28 19h8" stroke="var(--jade)" strokeWidth="2.5" strokeLinecap="round" />
      </>;
    case 'suppository':
      return <>
        <rect x="12" y="10" width="40" height="44" rx="10" fill={`url(#${gradId}-soft)`} stroke="var(--line-strong)" strokeWidth="1.8" />
        <path d="M25 19c4 0 6 7 6 15a6 6 0 1 1-12 0c0-8 2-15 6-15z" fill={`url(#${gradId}-pri)`} />
        <path d="M39 19c4 0 6 7 6 15a6 6 0 1 1-12 0c0-8 2-15 6-15z" fill={`url(#${gradId}-jade)`} />
      </>;
    case 'sachet':
      return <>
        <rect x="12" y="10" width="40" height="44" rx="6" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <path d="M12 18h40" stroke="var(--primary)" strokeWidth="1.8" strokeDasharray="4 3" />
        <circle cx="26" cy="34" r="3" fill="var(--cyan)" />
        <circle cx="34" cy="30" r="2.5" fill="var(--jade)" />
        <circle cx="37" cy="39" r="3.2" fill="var(--primary)" />
        <circle cx="28" cy="43" r="2.2" fill="var(--jade)" />
      </>;
    case 'patch':
      return <>
        <rect x="10" y="16" width="44" height="32" rx="14" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <rect x="21" y="23" width="22" height="18" rx="6" fill={`url(#${gradId}-jade)`} opacity="0.88" />
        <path d="M32 27v10M27 32h10" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" />
      </>;
    case 'spray':
      return <>
        <path d="M27 12h10v6H27z" fill="var(--primary)" />
        <path d="M37 14l9-3M37 16l10 1M37 18l8 5" stroke="var(--cyan)" strokeWidth="2" strokeLinecap="round" />
        <rect x="21" y="22" width="22" height="32" rx="6" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <rect x="24" y="31" width="16" height="14" rx="3" fill={`url(#${gradId}-pri)`} opacity="0.85" />
      </>;
    case 'inhaler':
      return <>
        <rect x="20" y="10" width="16" height="18" rx="4" fill={`url(#${gradId}-jade)`} />
        <path d="M18 22h20v18h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H26a8 8 0 0 1-8-8V22z" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="28" cy="40" r="4" fill={`url(#${gradId}-pri)`} />
      </>;
    default:
      return <>
        <rect x="10" y="14" width="44" height="36" rx="9" fill={`url(#${gradId}-soft)`} stroke="var(--primary)" strokeWidth="2" />
        <rect x="10" y="14" width="44" height="11" rx="6" fill={`url(#${gradId}-pri)`} opacity="0.9" />
        <path d="M32 31v12M26 37h12" stroke="var(--jade)" strokeWidth="3.2" strokeLinecap="round" />
      </>;
  }
}

export function DosageFormIllustration({
  formaFarmaceutica = '',
  size = 'md',
  label = null,
  className = '',
}) {
  const gradId = useId();
  const kind = resolveDosageIllustration(formaFarmaceutica);
  const px = typeof size === 'number' ? size : (SIZES[size] ?? SIZES.md);
  const decorative = !label;

  return (
    <span className={`ff-dosage-art ff-dosage-art--${kind} ${className}`.trim()} data-dosage-kind={kind}>
      <svg
        width={px}
        height={px}
        viewBox="0 0 64 64"
        fill="none"
        role={decorative ? undefined : 'img'}
        aria-hidden={decorative ? 'true' : undefined}
        aria-label={decorative ? undefined : label}
        focusable="false"
      >
        <defs>
          <linearGradient id={`${gradId}-pri`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--cyan)" />
            <stop offset="100%" stopColor="var(--primary)" />
          </linearGradient>
          <linearGradient id={`${gradId}-jade`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--jade)" />
            <stop offset="100%" stopColor="var(--primary)" />
          </linearGradient>
          <linearGradient id={`${gradId}-soft`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--surface)" />
            <stop offset="100%" stopColor="var(--surface-soft)" />
          </linearGradient>
        </defs>
        <Artwork kind={kind} gradId={gradId} />
      </svg>
    </span>
  );
}
