import React from 'react';
import { EmptyIllustration } from './illustrations/BrandIllustrations.jsx';

/**
 * Spec 037: pantalla vacía ilustrada reutilizable (SVG propio adaptado al tema claro y oscuro).
 */
export function EmptyState({ title, children, kind = 'generic', action = null, className = '' }) {
  return (
    <div className={`empty-state ff-empty-state ${className}`.trim()}>
      <div className="ff-empty-state__art" aria-hidden="true">
        <EmptyIllustration kind={kind} />
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="ff-empty-state__action">{action}</div>}
    </div>
  );
}
