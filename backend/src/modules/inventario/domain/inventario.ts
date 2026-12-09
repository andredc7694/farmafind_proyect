import { MAX_PACK_UNITS } from '../../medicamentos/contracts/fractional-rules.js';
import type { InventoryMovement } from './movimiento.js';

export interface InventoryState {
  readonly pharmacyId: string;
  readonly medicationId: string;
  readonly physicalQuantity: number;
  readonly committedQuantity: number;
  readonly priceCents: number;
  readonly unidadesPorEnvase?: number;
  readonly unidadesPorFraccion?: number | null;
  readonly precioFraccionCentavos?: number | null;
  readonly precioUnidadCentavos?: number | null;
  readonly lastReviewedAt: string | null;
}

export interface InventoryReview {
  readonly physicalQuantity: number;
  readonly priceCents: number;
  readonly envasesCompletos?: number;
  readonly unidadesSueltas?: number;
  readonly unidadesPorEnvase?: number;
  readonly unidadesPorFraccion?: number | null;
  readonly precioFraccionCentavos?: number | null;
  readonly precioUnidadCentavos?: number | null;
  readonly reason: string;
  readonly actorUserId: string;
  readonly at: string;
}

export function reviewInventory(before: InventoryState, change: InventoryReview):
  { readonly inventory: InventoryState; readonly movement: InventoryMovement } {
  const effectivePackUnits = change.unidadesPorEnvase !== undefined
    ? change.unidadesPorEnvase
    : (before.unidadesPorEnvase ?? 1);
  const effectiveFracUnits = change.unidadesPorFraccion !== undefined
    ? change.unidadesPorFraccion
    : (before.unidadesPorFraccion ?? null);
  const effectiveFracPrice = change.precioFraccionCentavos !== undefined
    ? change.precioFraccionCentavos
    : (before.precioFraccionCentavos ?? null);
  const effectiveUnitPrice = change.precioUnidadCentavos !== undefined
    ? change.precioUnidadCentavos
    : (before.precioUnidadCentavos ?? null);

  const fracPairInvalid = (effectiveFracUnits === null) !== (effectiveFracPrice === null);
  const fracValuesInvalid = effectiveFracUnits !== null && (
    !Number.isSafeInteger(effectiveFracUnits) || effectiveFracUnits < 2 ||
    effectiveFracUnits > MAX_PACK_UNITS || effectiveFracUnits >= effectivePackUnits ||
    !Number.isSafeInteger(effectiveFracPrice) || (effectiveFracPrice ?? -1) < 0
  );
  const unitPriceInvalid = effectiveUnitPrice !== null && (
    !Number.isSafeInteger(effectiveUnitPrice) || effectiveUnitPrice < 0
  );

  if (!Number.isSafeInteger(before.committedQuantity) || before.committedQuantity < 0 ||
      !Number.isSafeInteger(change.physicalQuantity) || change.physicalQuantity < before.committedQuantity ||
      !Number.isSafeInteger(change.priceCents) || change.priceCents < 0 ||
      !Number.isSafeInteger(effectivePackUnits) || effectivePackUnits < 1 || effectivePackUnits > MAX_PACK_UNITS ||
      fracPairInvalid || fracValuesInvalid || unitPriceInvalid ||
      !change.reason.trim() || change.reason.length > 500 || !change.actorUserId.trim() ||
      !Number.isFinite(Date.parse(change.at))) {
    throw new Error('Revisión de inventario inválida');
  }
  const inventory: InventoryState = {
    ...before,
    physicalQuantity: change.physicalQuantity,
    priceCents: change.priceCents,
    unidadesPorEnvase: effectivePackUnits,
    unidadesPorFraccion: effectiveFracUnits,
    precioFraccionCentavos: effectiveFracPrice,
    precioUnidadCentavos: effectiveUnitPrice,
    lastReviewedAt: new Date(change.at).toISOString(),
  };
  const movement: InventoryMovement = {
    pharmacyId: before.pharmacyId, medicationId: before.medicationId,
    beforeQuantity: before.physicalQuantity, afterQuantity: change.physicalQuantity,
    beforePriceCents: before.priceCents, afterPriceCents: change.priceCents,
    quantityScale: 'BASE',
    unidadesPorEnvase: effectivePackUnits,
    reason: change.reason.trim(), actorUserId: change.actorUserId,
    occurredAt: inventory.lastReviewedAt!,
  };
  return { inventory, movement };
}
