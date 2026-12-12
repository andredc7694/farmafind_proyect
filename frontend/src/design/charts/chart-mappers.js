/**
 * Spec 037: transformadores puros desde respuestas existentes de la API hacia datasets de ChartCanvas.
 * Regla innegociable: 0 llamadas nuevas, 0 campos inventados, 0 exposición de stock/precios en vistas admin.
 */

/** G-01: comparación de precio unitario (referencia) en búsqueda pública. */
export function mapOfferPriceComparison(offers = [], maxItems = 6) {
  const valid = (offers ?? [])
    .filter(item => item?.farmacia?.nombre && Number.isFinite(Number(item.precioUnitarioRefCentavos ?? item.precioReferencialCentavos)))
    .map(item => ({
      label: item.farmacia.nombre,
      soles: Number(((item.precioUnitarioRefCentavos ?? item.precioReferencialCentavos) / 100).toFixed(4)),
    }))
    .sort((a, b) => a.soles - b.soles)
    .slice(0, maxItems);

  const minPrice = valid.length ? valid[0].soles : 0;
  return {
    labels: valid.map(item => item.label),
    datasets: [{
      label: 'Precio referencia (S/)',
      data: valid.map(item => item.soles),
      colors: valid.map(item => (item.soles === minPrice ? 'jade' : 'primary')),
    }],
  };
}

/** G-02: estado general del stock en Resumen de Farmacia (products, withoutStock). */
export function mapSummaryStock(summary) {
  if (!summary) return { labels: [], datasets: [], total: 0 };
  const total = Math.max(0, Number(summary.products ?? 0));
  const withoutStock = Math.max(0, Math.min(total, Number(summary.withoutStock ?? 0)));
  const withStock = Math.max(0, total - withoutStock);
  return {
    total,
    labels: ['Con stock disponible', 'Sin stock'],
    datasets: [{
      label: 'Productos',
      data: [withStock, withoutStock],
      colors: ['jade', 'danger'],
    }],
  };
}

/** G-03: reservas activas por estado en Resumen de Farmacia. */
export function mapSummaryReservations(summary) {
  if (!summary) return { labels: [], datasets: [] };
  return {
    labels: ['Pendientes', 'Confirmadas', 'Por vencer (≤ 1 h)'],
    datasets: [{
      label: 'Reservas activas',
      data: [
        Math.max(0, Number(summary.pending ?? 0)),
        Math.max(0, Number(summary.confirmed ?? 0)),
        Math.max(0, Number(summary.expiringSoon ?? 0)),
      ],
      colors: ['amber', 'jade', 'danger'],
    }],
  };
}

/** G-04: salud del inventario en InventoryTable (saludable > 5, bajo 1-5, sin stock 0). */
export function mapInventoryHealth(items = [], lowStockLimit = 5) {
  let healthy = 0;
  let low = 0;
  let empty = 0;
  for (const item of items ?? []) {
    const avail = Number(item.cantidadFisica ?? 0) - Number(item.cantidadComprometida ?? 0);
    if (avail <= 0) empty += 1;
    else {
      const packs = Math.floor(avail / Math.max(1, Number(item.unidadesPorEnvase ?? 1)));
      if (packs <= lowStockLimit) low += 1;
      else healthy += 1;
    }
  }
  return {
    total: healthy + low + empty,
    labels: ['Saludable', `Stock bajo (1–${lowStockLimit})`, 'Sin stock'],
    datasets: [{
      label: 'Productos',
      data: [healthy, low, empty],
      colors: ['jade', 'amber', 'danger'],
    }],
  };
}

/** G-05: composición de vista previa directa antes de importar. */
export function mapDirectImportPreview(resumen) {
  if (!resumen) return { labels: [], datasets: [] };
  return {
    labels: ['Lote analizado'],
    datasets: [
      { label: 'Nuevos', data: [Number(resumen.nuevos ?? 0)], color: 'cyan' },
      { label: 'Se actualizarán', data: [Number(resumen.actualizaran ?? 0)], color: 'primary' },
      { label: 'Sin cambios', data: [Number(resumen.sinCambios ?? 0)], color: 'neutral' },
      { label: 'Excluidas', data: [Number(resumen.excluidas ?? 0)], color: 'danger' },
    ],
  };
}

/** G-06a: historial de últimas importaciones confirmadas de la farmacia. */
export function mapImportHistory(records = [], limit = 8) {
  const confirmed = [...(records ?? [])]
    .filter(item => item.estado === 'CONFIRMADA')
    .sort((a, b) => Date.parse(a.creadaEn) - Date.parse(b.creadaEn))
    .slice(-limit);
  return {
    labels: confirmed.map(item => new Date(item.creadaEn).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })),
    datasets: [
      { label: 'Agregados', data: confirmed.map(item => Number(item.agregados ?? 0)), color: 'jade' },
      { label: 'Actualizados', data: confirmed.map(item => Number(item.actualizados ?? 0)), color: 'primary' },
      { label: 'Excluidas', data: confirmed.map(item => Number(item.excluidas ?? 0)), color: 'amber' },
    ],
  };
}

/** G-06b: estado de mis propuestas de catálogo. */
export function mapOwnProposals(counts) {
  if (!counts) return { labels: [], datasets: [], total: 0 };
  return {
    total: Number(counts.total ?? 0),
    labels: ['Pendientes', 'Aprobadas', 'Ya existen', 'Rechazadas'],
    datasets: [{
      label: 'Propuestas',
      data: [
        Number(counts.propuestas ?? 0),
        Number(counts.aprobadas ?? 0),
        Number(counts.yaExisten ?? 0),
        Number(counts.rechazadas ?? 0),
      ],
      colors: ['amber', 'jade', 'cyan', 'danger'],
    }],
  };
}

/** G-07: distribución de reservas cerradas cargadas en historial. */
export function mapClosedReservations(items = []) {
  const counts = { ENTREGADA: 0, CANCELADA: 0, EXPIRADA: 0 };
  for (const item of items ?? []) {
    if (item?.state in counts) counts[item.state] += 1;
  }
  return {
    total: counts.ENTREGADA + counts.CANCELADA + counts.EXPIRADA,
    labels: ['Entregadas', 'Canceladas', 'Expiradas'],
    datasets: [{
      label: 'Reservas cerradas',
      data: [counts.ENTREGADA, counts.CANCELADA, counts.EXPIRADA],
      colors: ['jade', 'neutral', 'danger'],
    }],
  };
}

/** G-08a: solicitudes de farmacias por estado (Admin). */
export function mapApplicationsByState(items = []) {
  const order = [
    ['PENDIENTE', 'Pendientes', 'amber'],
    ['EN_REVISION', 'En revisión', 'primary'],
    ['OBSERVADA', 'Corrección pedida', 'amber'],
    ['APROBADA', 'Aprobadas', 'jade'],
    ['RECHAZADA', 'Rechazadas', 'danger'],
    ['CANCELADA', 'Canceladas', 'neutral'],
  ];
  const counts = Object.fromEntries(order.map(([k]) => [k, 0]));
  for (const item of items ?? []) {
    if (item?.estado in counts) counts[item.estado] += 1;
  }
  return {
    labels: order.map(([, label]) => label),
    datasets: [{
      label: 'Solicitudes',
      data: order.map(([key]) => counts[key]),
      colors: order.map(([, , color]) => color),
    }],
  };
}

/** G-08b: farmacias activas vs suspendidas (Admin). */
export function mapPlatformPharmaciesStatus(items = []) {
  let active = 0;
  let suspended = 0;
  for (const item of items ?? []) {
    if (item?.estado === 'ACTIVA') active += 1;
    else suspended += 1;
  }
  return {
    total: active + suspended,
    labels: ['Activas', 'Suspendidas'],
    datasets: [{
      label: 'Farmacias',
      data: [active, suspended],
      colors: ['jade', 'danger'],
    }],
  };
}

/** G-09a: propuestas pendientes de catálogo por farmacia (Admin, Top 8). */
export function mapCatalogProposalsByPharmacy(porFarmacia = [], maxItems = 8) {
  const sorted = [...(porFarmacia ?? [])]
    .sort((a, b) => Number(b.pendientes ?? 0) - Number(a.pendientes ?? 0))
    .slice(0, maxItems);
  return {
    labels: sorted.map(item => item.nombre),
    datasets: [{
      label: 'Propuestas pendientes',
      data: sorted.map(item => Number(item.pendientes ?? 0)),
      color: 'primary',
    }],
  };
}

/** G-09b: actividad reciente de importaciones en Admin (solo conteos, sin precios ni stock). */
export function mapAdminImportsActivity(items = [], limit = 8) {
  const recent = [...(items ?? [])].slice(0, limit).reverse();
  return {
    labels: recent.map(item => item.farmaciaNombre),
    datasets: [
      { label: 'Agregados', data: recent.map(item => Number(item.agregados ?? 0)), color: 'jade' },
      { label: 'Actualizados', data: recent.map(item => Number(item.actualizados ?? 0)), color: 'primary' },
      { label: 'Excluidas', data: recent.map(item => Number(item.excluidas ?? 0)), color: 'amber' },
    ],
  };
}
