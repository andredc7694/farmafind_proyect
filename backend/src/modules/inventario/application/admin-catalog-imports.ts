import { randomUUID } from 'node:crypto';
import { NO_INVENTORY_SEARCH_INVALIDATOR, type InventorySearchInvalidator } from './ports.js';

export type AdminCatalogAccessState = 'LISTO' | 'FALTA_SEGUNDO_FACTOR' | 'SIN_PERMISO';

export class AdminCatalogInputError extends Error {}
export class AdminCatalogForbiddenError extends Error {
  constructor(message: string, readonly access: AdminCatalogAccessState) {
    super(message);
  }
}
export class AdminCatalogNotFoundError extends Error {}

export interface AdminImportedNewProduct {
  readonly id: string;
  readonly nombre: string;
  readonly principioActivo: string | null;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly formaFarmaceutica: string;
  readonly clasificacion: string;
  readonly laboratorio: string;
  readonly marca: string;
  readonly estado: 'ACTIVO' | 'INACTIVO';
  readonly porCompletar: boolean;
}

export interface AdminImportActivityItem {
  readonly importacionId: string;
  readonly farmaciaId: string;
  readonly farmaciaNombre: string;
  readonly usuarioId: string;
  readonly usuarioEtiqueta: string;
  readonly modo: 'CONCILIACION' | 'DIRECTA';
  readonly estado: string;
  readonly fecha: string;
  readonly agregados: number;
  readonly actualizados: number;
  readonly sinCambios: number;
  readonly excluidas: number;
  readonly conflictosReserva: number;
  readonly nuevosCatalogo: number;
  readonly productosNuevos: readonly AdminImportedNewProduct[];
}

export interface AdminImportsPage {
  readonly pagina: number;
  readonly tamano: number;
  readonly items: readonly AdminImportActivityItem[];
}

export interface DeactivateCatalogProductResult {
  readonly medicamentoId: string;
  readonly estado: 'INACTIVO';
  readonly yaDesactivado: boolean;
  readonly desactivadoAt: string;
}

export interface AdminImportsRepositoryPort {
  listImports(
    sessionSecret: string,
    query: { readonly pagina: number; readonly tamano: number; readonly farmaciaId?: string }
  ): Promise<AdminImportsPage>;
  deactivateProduct(
    sessionSecret: string,
    medicationId: string,
    reason: string,
    correlationId: string
  ): Promise<DeactivateCatalogProductResult>;
}

export class AdminCatalogImports {
  constructor(
    private readonly repository: AdminImportsRepositoryPort,
    private readonly searchInvalidator: InventorySearchInvalidator = NO_INVENTORY_SEARCH_INVALIDATOR
  ) {}

  async listImports(
    sessionSecret: string,
    query: { readonly pagina: number; readonly tamano: number; readonly farmaciaId?: string }
  ): Promise<AdminImportsPage> {
    if (!Number.isInteger(query.pagina) || query.pagina < 1 || query.pagina > 10000 ||
        !Number.isInteger(query.tamano) || query.tamano < 1 || query.tamano > 100) {
      throw new AdminCatalogInputError('Parámetros de paginación no válidos.');
    }
    return this.repository.listImports(sessionSecret, query);
  }

  async deactivateProduct(
    sessionSecret: string,
    medicationId: string,
    reason: string
  ): Promise<DeactivateCatalogProductResult> {
    const trimmed = reason.trim();
    if (trimmed.length < 5 || trimmed.length > 500) {
      throw new AdminCatalogInputError('El motivo de desactivación debe tener entre 5 y 500 caracteres.');
    }
    const result = await this.repository.deactivateProduct(sessionSecret, medicationId, trimmed, randomUUID());
    if (!result.yaDesactivado) {
      await this.searchInvalidator.invalidate();
    }
    return result;
  }
}
