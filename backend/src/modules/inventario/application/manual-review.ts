import { NO_INVENTORY_SEARCH_INVALIDATOR, type InventorySearchInvalidator, type InventoryUnitOfWork, type InventoryRow, type InventoryListRow } from './ports.js';

export interface ManualReviewInput {
  readonly priceCents: number;
  readonly physicalQuantity?: number;
  readonly envasesCompletos?: number;
  readonly unidadesSueltas?: number;
  readonly unidadesPorEnvase?: number;
  readonly unidadesPorFraccion?: number | null;
  readonly precioFraccionCentavos?: number | null;
  readonly precioUnidadCentavos?: number | null;
  readonly reason: string;
}

export class ManualInventory {
  constructor(private readonly transactions: InventoryUnitOfWork,
    private readonly searchInvalidator: InventorySearchInvalidator = NO_INVENTORY_SEARCH_INVALIDATOR) {}

  list(secret: string, pharmacyId: string): Promise<readonly InventoryListRow[]> {
    return this.transactions.run(secret, pharmacyId, 'inventory.read', async ports => ports.inventory.list());
  }

  /** F08.1: resumen de solo lectura; exige `inventory.read` de esa farmacia. */
  async summary(secret: string, pharmacyId: string): Promise<{ generatedAt: string; products: number; withoutStock: number }> {
    const counts = await this.transactions.run(secret, pharmacyId, 'inventory.read', async ports => ports.inventory.summary());
    return { generatedAt: new Date().toISOString(), ...counts };
  }

  movements(secret: string, pharmacyId: string): Promise<readonly Record<string, unknown>[]> {
    return this.transactions.run(secret, pharmacyId, 'inventory.history', async ports => ports.inventory.movements());
  }

  async review(secret: string, pharmacyId: string, medicationId: string,
    input: ManualReviewInput): Promise<InventoryRow> {
    const result = await this.transactions.run(secret, pharmacyId, 'inventory.write', async (ports, context) =>
      ports.inventory.review(medicationId, {
        priceCents: input.priceCents,
        physicalQuantity: input.physicalQuantity ?? 0,
        ...(input.envasesCompletos !== undefined ? { envasesCompletos: input.envasesCompletos } : {}),
        ...(input.unidadesSueltas !== undefined ? { unidadesSueltas: input.unidadesSueltas } : {}),
        ...(input.unidadesPorEnvase !== undefined ? { unidadesPorEnvase: input.unidadesPorEnvase } : {}),
        ...(input.unidadesPorFraccion !== undefined ? { unidadesPorFraccion: input.unidadesPorFraccion } : {}),
        ...(input.precioFraccionCentavos !== undefined ? { precioFraccionCentavos: input.precioFraccionCentavos } : {}),
        ...(input.precioUnidadCentavos !== undefined ? { precioUnidadCentavos: input.precioUnidadCentavos } : {}),
        reason: input.reason, actorUserId: context.actorUserId, at: new Date().toISOString(),
      }));
    await this.searchInvalidator.invalidate();
    return result;
  }
}
