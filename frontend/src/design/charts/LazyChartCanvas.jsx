import React, { Suspense, lazy } from 'react';
import { SkeletonCard } from '../Skeleton.jsx';

const InnerChartCanvas = lazy(() =>
  import('./ChartCanvas.jsx').then(mod => ({ default: mod.ChartCanvas })),
);

/**
 * Spec 037: wrapper diferido de ChartCanvas para mantener Chart.js fuera del paquete inicial.
 */
export function LazyChartCanvas(props) {
  return (
    <Suspense fallback={(
      // Reserva el alto de la tarjeta final para que la página no salte al cargar Chart.js.
      <div style={{ minHeight: `${(props.height ?? 220) + 100}px` }}><SkeletonCard lines={2} /></div>
    )}>
      <InnerChartCanvas {...props} />
    </Suspense>
  );
}
