import React, { useId } from 'react';

/**
 * Spec 037: ilustraciones SVG propias con volumen para estados vacíos y marca FarmaFind.
 * Usan exclusivamente tokens CSS Arctic Cyan para adaptarse a modo claro y modo oscuro.
 */
export function EmptyIllustration({ kind = 'generic', size = 84 }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--cyan-tint)" />
          <stop offset="100%" stopColor="var(--jade-tint)" />
        </linearGradient>
        <linearGradient id={`${id}-accent`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--cyan)" />
          <stop offset="100%" stopColor="var(--primary)" />
        </linearGradient>
      </defs>
      <circle cx="48" cy="48" r="40" fill={`url(#${id}-bg)`} />
      {kind === 'search' ? (
        <>
          <circle cx="44" cy="44" r="16" fill="var(--surface)" stroke={`url(#${id}-accent)`} strokeWidth="4" />
          <path d="M56 56l14 14" stroke="var(--primary)" strokeWidth="5" strokeLinecap="round" />
          <path d="M44 38v12M38 44h12" stroke="var(--jade)" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : kind === 'inventory' ? (
        <>
          <rect x="24" y="28" width="48" height="40" rx="9" fill="var(--surface)" stroke="var(--primary)" strokeWidth="2.5" />
          <path d="M24 40h48" stroke="var(--line-strong)" strokeWidth="2" />
          <path d="M48 47v12M42 53h12" stroke="var(--jade)" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : kind === 'reservations' ? (
        <>
          <rect x="26" y="24" width="44" height="48" rx="9" fill="var(--surface)" stroke="var(--primary)" strokeWidth="2.5" />
          <path d="M36 40h24M36 50h16M36 60h20" stroke="var(--cyan)" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : (
        <>
          <rect x="24" y="26" width="48" height="44" rx="11" fill="var(--surface)" stroke={`url(#${id}-accent)`} strokeWidth="2.5" />
          <path d="M48 39v18M39 48h18" stroke="var(--jade)" strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
