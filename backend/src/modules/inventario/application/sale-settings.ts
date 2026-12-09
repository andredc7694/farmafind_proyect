import { MAX_MIN_UNIT_PRICE_CENTS } from '../../medicamentos/contracts/fractional-rules.js';
import {
  NO_INVENTORY_SEARCH_INVALIDATOR,
  type InventorySearchInvalidator,
  type InventoryUnitOfWork,
  type PharmacySaleSettings,
} from './ports.js';

export class SaleSettingsInputError extends Error {}

export class PharmacySaleSettingsService {
  constructor(
    private readonly transactions: InventoryUnitOfWork,
    private readonly searchInvalidator: InventorySearchInvalidator = NO_INVENTORY_SEARCH_INVALIDATOR,
  ) {}

  get(secret: string, pharmacyId: string): Promise<PharmacySaleSettings> {
    return this.transactions.run(secret, pharmacyId, 'inventory.read', async ports => {
      if (!ports.inventory.getSaleSettings) throw new Error('Configuración no disponible');
      return ports.inventory.getSaleSettings();
    });
  }

  async update(secret: string, pharmacyId: string, minUnitPriceCents: number): Promise<PharmacySaleSettings> {
    if (!Number.isSafeInteger(minUnitPriceCents) || minUnitPriceCents < 0 || minUnitPriceCents > MAX_MIN_UNIT_PRICE_CENTS) {
      throw new SaleSettingsInputError('Precio mínimo inválido');
    }
    const saved = await this.transactions.run(secret, pharmacyId, 'inventory.write', async (ports, context) => {
      if (!ports.inventory.saveSaleSettings) throw new Error('Configuración no disponible');
      return ports.inventory.saveSaleSettings(minUnitPriceCents, context.actorUserId);
    });
    await this.searchInvalidator.invalidate();
    return saved;
  }
}
