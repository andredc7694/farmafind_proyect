export function formatSoles(cents) {
  if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) return '—';
  return `S/ ${(Number(cents) / 100).toFixed(2)}`;
}

export function formatUnitRefPrice(cents) {
  if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) return '';
  const soles = Number(cents) / 100;
  const rounded2 = Math.round(soles * 100) / 100;
  const text = Math.abs(soles - rounded2) < 1e-6
    ? soles.toFixed(2)
    : Number(soles.toFixed(4)).toString();
  return `Equivale a S/ ${text} c/u (referencia)`;
}

export function capitalizeLabel(label) {
  const clean = String(label ?? '').trim();
  if (!clean) return 'Envase';
  return clean.charAt(0).toLocaleUpperCase('es-PE') + clean.slice(1);
}

export function formatSaleOption(option) {
  if (!option) return '';
  const name = capitalizeLabel(option.etiqueta);
  const pack = Number(option.unidadesPorNivel ?? 1);
  const price = formatSoles(option.precioCentavos);
  return pack > 1 ? `${name} x${pack}: ${price}` : `${name}: ${price}`;
}

export function formatReservationSummary(item) {
  if (!item?.saleLevelLabel) return null;
  const label = item.saleLevelLabel;
  const factor = Number(item.baseUnitFactor ?? 1);
  const qtyText = factor > 1 ? `${item.quantity} ${label} (x${factor})` : `${item.quantity} ${label}`;
  const priceText = item.totalPriceCents !== null && item.totalPriceCents !== undefined
    ? ` · Total: ${formatSoles(item.totalPriceCents)}`
    : '';
  return `${qtyText}${priceText}`;
}
