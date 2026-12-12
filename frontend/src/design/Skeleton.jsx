import React from 'react';

/**
 * Spec 037: esqueletos de carga suaves. Respetan prefers-reduced-motion automáticamente vía CSS.
 */
export function Skeleton({ width = '100%', height = '1rem', radius = 'var(--radius-sm)', className = '' }) {
  return (
    <span
      className={`ff-skeleton ${className}`.trim()}
      aria-hidden="true"
      style={{ width, height, borderRadius: radius }}
    />
  );
}

export function SkeletonCard({ lines = 3, className = '' }) {
  return (
    <div className={`surface-card ff-skeleton-card ${className}`.trim()} aria-hidden="true">
      <Skeleton width="45%" height="1.25rem" />
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton key={idx} width={idx === lines - 1 ? '68%' : '100%'} height="0.9rem" />
      ))}
    </div>
  );
}

export function SkeletonKpiGrid({ count = 3, label = 'Cargando indicadores…' }) {
  return (
    <div className="ff-skeleton-region" role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      <div className="summary-grid">
        {Array.from({ length: count }).map((_, idx) => (
          <div key={idx} className="surface-card ff-skeleton-card" aria-hidden="true">
            <Skeleton width="35%" height="2rem" />
            <Skeleton width="75%" height="0.95rem" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkeletonTable({ rows = 4, cols = 4, label = 'Cargando tabla…' }) {
  return (
    <div className="ff-skeleton-region surface-card" role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      <div className="ff-skeleton-table" aria-hidden="true">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div key={rIdx} className="ff-skeleton-table__row">
            {Array.from({ length: cols }).map((__, cIdx) => (
              <Skeleton key={cIdx} width={cIdx === 0 ? '85%' : '65%'} height="0.95rem" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
