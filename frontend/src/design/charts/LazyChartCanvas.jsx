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
    <Suspense fallback={<SkeletonCard lines={2} />}>
      <InnerChartCanvas {...props} />
    </Suspense>
  );
}
