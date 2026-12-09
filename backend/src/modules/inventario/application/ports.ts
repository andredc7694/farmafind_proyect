import type { InventoryCapability } from '../domain/authorization.js';
import type { InventoryReview, InventoryState } from '../domain/inventario.js';
import type { ReconciledImportRow, ParsedInventoryFile, ImportIncident, ImportMapping,
  InspectedInventoryFile, InventoryFileSelection } from '../domain/importacion.js';
import type { AnyDetectableField } from '../domain/column-detector.js';
import type { SafeColumnAdvisorInput } from '../domain/column-advisor.js';
import type { MedicationReference } from '../../medicamentos/contracts/reference.js';
import type { NonBlockingWarning } from '../../medicamentos/contracts/fractional-rules.js';
import type { AuthorizedInventoryContext } from './authorized-context.js';

export interface PharmacySaleSettings {
  readonly farmaciaId: string;
  readonly precioMinimoUnidadCentavos: number;
  readonly precioMinimoUnidad: number;
  readonly esDefecto: boolean;
  readonly actualizadoAt: string | null;
}

export interface InventoryRow {
  readonly id: string;
  readonly farmaciaId: string;
  readonly medicamentoId: string;
  readonly precioReferencial: number;
  readonly precioFraccion?: number | null;
  readonly precioUnidad?: number | null;
  readonly unidadPublicada?: boolean;
  readonly unidadesPorEnvase?: number;
  readonly unidadesPorFraccion?: number | null;
  readonly cantidadFisica: number;
  readonly cantidadComprometida: number;
  readonly cantidadDisponible?: number;
  readonly stockFisicoTexto?: string;
  readonly stockComprometidoTexto?: string;
  readonly stockDisponibleTexto?: string;
  readonly etiquetas?: {
    readonly envase: string;
    readonly fraccion: string | null;
    readonly unidad: string | null;
  };
  readonly avisos?: readonly NonBlockingWarning[];
  readonly ultimaRevision: string;
  readonly version: number;
}

/** Lectura para pantalla: la fila de inventario con el nombre legible de su producto. */
export interface InventoryListRow extends InventoryRow {
  readonly nombre: string;
  readonly principioActivo?: string | null;
  readonly porCompletar?: boolean;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly clasificacion: string;
  readonly formaFarmaceutica?: string;
  readonly laboratorio?: string;
  readonly marca?: string;
}

/** Candidato «sin laboratorio» equivalente para reemplazo D-08 en la misma farmacia. */
export interface LegacyReplacementCandidate {
  readonly inventoryId: string;
  readonly medicationId: string;
  readonly nombre: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly physicalQuantity: number;
  readonly committedQuantity: number;
  readonly priceCents: number;
}

export interface ImportCounts {
  readonly rows: number;
  readonly ready: number;
  readonly pending: number;
  readonly duplicated: number;
  readonly added: number;
  readonly updated: number;
}

export interface ImportHistoryRecord extends ImportRecord { readonly counts: ImportCounts; }

/** Qué cambió con una importación confirmada. */
export interface ImportChange {
  readonly nombre: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly formaFarmaceutica?: string;
  readonly laboratorio?: string;
  readonly marca?: string;
  readonly added: boolean;
  readonly priceBeforeCents: number | null;
  readonly priceAfterCents: number;
  readonly quantityBefore: number | null;
  readonly quantityAfter: number;
}

export interface ImportRecord {
  readonly id: string;
  readonly pharmacyId: string;
  readonly actorUserId: string;
  readonly state: 'VISTA_PREVIA' | 'CONFIRMADA' | 'RECHAZADA' | 'EXPIRADA';
  readonly errorCount: number;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly confirmedAt: string | null;
}

export interface ImportProfile {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly headerDigest: string;
  readonly sheet: string;
  readonly headerRow: number;
  readonly mapping: ImportMapping;
}

export interface ImportSelectionMetadata {
  readonly sheet: string;
  readonly headerRow: number;
  readonly headerDigest: Buffer;
  readonly mapping: ImportMapping;
}

export interface InventoryRepositoryPort {
  /** F08.1: cifras de solo lectura de la farmacia (productos y sin stock disponible). */
  summary(): Promise<{ products: number; withoutStock: number }>;
  list(): Promise<readonly InventoryListRow[]>;
  movements(): Promise<readonly Record<string, unknown>[]>;
  review(medicationId: string, input: InventoryReview): Promise<InventoryRow>;
  /** F02.2 D-08: productos «sin laboratorio» equivalentes con existencias en esta farmacia. */
  findLegacyReplacements?(incomingMedicationIds: readonly string[]): Promise<readonly LegacyReplacementCandidate[]>;
  /** F02.2 D-08: bloquea en orden de id todas las filas de inventario tocadas para evitar interbloqueos. */
  lockMedications?(medicationIds: readonly string[]): Promise<void>;
  /** F02.2 D-08: lleva a 0 el inventario «sin laboratorio» en la misma transacción si no tiene reservas abiertas. */
  replaceLegacy?(medicationId: string, input: { readonly reason: string; readonly actorUserId: string; readonly at: string }):
    Promise<{ readonly replaced: boolean; readonly blockedByReservation: boolean }>;
  /** Spec 036: consulta o actualiza el precio mínimo por unidad (tabletas y cápsulas) de la farmacia. */
  getSaleSettings?(): Promise<PharmacySaleSettings>;
  saveSaleSettings?(minUnitPriceCents: number, actorUserId: string): Promise<PharmacySaleSettings>;
}

export interface ImportRepositoryPort {
  create(digest: Buffer, rows: readonly ReconciledImportRow[],
    metadata?: ImportSelectionMetadata): Promise<ImportRecord>;
  findByDigest(digest: Buffer): Promise<ImportRecord | null>;
  find(id: string, lock?: boolean): Promise<ImportRecord | null>;
  rows(id: string): Promise<readonly ReconciledImportRow[]>;
  incidents?(id: string): Promise<readonly ImportIncident[]>;
  profiles?(): Promise<readonly ImportProfile[]>;
  saveProfile?(importId: string, name: string): Promise<ImportProfile>;
  history(): Promise<readonly ImportHistoryRecord[]>;
  changes?(id: string): Promise<readonly ImportChange[]>;
  transition(id: string, state: 'CONFIRMADA' | 'RECHAZADA' | 'EXPIRADA'): Promise<boolean>;
}

export interface InventoryOperationPorts {
  readonly inventory: InventoryRepositoryPort;
  readonly imports: ImportRepositoryPort;
  lookupReferences(names: readonly string[]): Promise<readonly MedicationReference[]>;
  parseFile(bytes: Buffer, filename: string): Promise<ParsedInventoryFile>;
  inspectFile(bytes: Buffer, filename: string): Promise<InspectedInventoryFile>;
  selectFile(bytes: Buffer, filename: string, inspected: InspectedInventoryFile,
    selection: InventoryFileSelection): Promise<ParsedInventoryFile>;
}

export interface InventoryUnitOfWork {
  run<T>(sessionSecret: string, pharmacyId: string, capability: InventoryCapability,
    work: (ports: InventoryOperationPorts, context: AuthorizedInventoryContext) => Promise<T>): Promise<T>;
}

export interface ImportPreviewAuthorizer {
  authorize(sessionSecret: string, pharmacyId: string): Promise<unknown>;
}

export interface InventoryFileInspectorPort {
  inspect(bytes: Buffer, filename: string): Promise<InspectedInventoryFile>;
  select(bytes: Buffer, filename: string, inspected: InspectedInventoryFile,
    selection: InventoryFileSelection): Promise<ParsedInventoryFile>;
}

/** Puerto opcional e independiente del asistente para sugerir mapeo solo ante ambigüedad (Spec 034a). */
export interface ColumnMappingAdvisorPort {
  suggest(input: SafeColumnAdvisorInput): Promise<Partial<Record<AnyDetectableField, string>> | null>;
}

export const NOOP_COLUMN_MAPPING_ADVISOR: ColumnMappingAdvisorPort = {
  suggest: async () => null,
};

/** Consumer-owned post-commit port; F02 remains independent from Redis/F03. */
export interface InventorySearchInvalidator { invalidate(): Promise<void>; }
export const NO_INVENTORY_SEARCH_INVALIDATOR: InventorySearchInvalidator = { invalidate: async () => undefined };
