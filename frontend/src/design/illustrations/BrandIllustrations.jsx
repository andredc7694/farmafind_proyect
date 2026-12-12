import React, { useId } from 'react';

/**
 * Spec 037: ilustraciones SVG propias con volumen para portada, estados vacíos y marca FarmaFind.
 * Usan exclusivamente tokens CSS Arctic Cyan para adaptarse a modo claro y modo oscuro sin CDN.
 */
export function HeroIllustration() {
  const id = useId();
  return (
    <svg className="hero-svg" viewBox="0 0 420 340" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-card`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#e0f4fe" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={`${id}-cross`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0369a1" />
        </linearGradient>
        <linearGradient id={`${id}-jade`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#1f8c75" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="215" cy="168" r="148" fill={`url(#${id}-glow)`} />
      <ellipse cx="212" cy="170" rx="164" ry="112" transform="rotate(-14 212 170)" stroke="#bae6fd" strokeOpacity="0.32" strokeWidth="1.5" />
      <ellipse cx="212" cy="170" rx="120" ry="152" transform="rotate(14 212 170)" stroke="#7dd3fc" strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="6 6" />

      {/* Tarjeta principal con volumen */}
      <rect x="108" y="64" width="204" height="204" rx="34" transform="rotate(-6 210 166)" fill={`url(#${id}-card)`} stroke="#ffffff" strokeOpacity="0.85" strokeWidth="2" />
      <rect x="176" y="106" width="68" height="68" rx="20" fill={`url(#${id}-cross)`} />
      <path d="M210 122v36M192 140h36" stroke="#ffffff" strokeWidth="7" strokeLinecap="round" />

      {/* Barras comparadoras referenciales */}
      <rect x="148" y="194" width="124" height="10" rx="5" fill="#bae6fd" />
      <rect x="148" y="194" width="84" height="10" rx="5" fill={`url(#${id}-jade)`} />
      <rect x="148" y="214" width="124" height="10" rx="5" fill="#cbd5e1" fillOpacity="0.7" />
      <rect x="148" y="214" width="106" height="10" rx="5" fill={`url(#${id}-cross)`} />
      <rect x="148" y="234" width="90" height="8" rx="4" fill="#94a3b8" fillOpacity="0.45" />

      {/* Cápsula flotante superior derecha */}
      <g transform="translate(292 48) rotate(12)">
        <rect x="0" y="0" width="76" height="36" rx="18" fill="#ffffff" fillOpacity="0.96" />
        <rect x="6" y="6" width="32" height="24" rx="12" fill={`url(#${id}-jade)`} />
        <rect x="38" y="6" width="32" height="24" rx="12" fill="#e0f4fe" />
      </g>

      {/* Marcador de cercanía inferior izquierdo */}
      <g transform="translate(46 218)">
        <rect x="0" y="0" width="112" height="44" rx="14" fill="#0f2540" fillOpacity="0.86" stroke="#38bdf8" strokeOpacity="0.55" strokeWidth="1.5" />
        <circle cx="24" cy="22" r="9" fill={`url(#${id}-jade)`} />
        <path d="M20 22l3 3 5-6" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="42" y="14" width="52" height="6" rx="3" fill="#e0f4fe" />
        <rect x="42" y="25" width="36" height="5" rx="2.5" fill="#7dd3fc" fillOpacity="0.8" />
      </g>
    </svg>
  );
}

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
