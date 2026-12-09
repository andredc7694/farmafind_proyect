import { createHash } from 'node:crypto';
import type {
  ImportIncident,
  ImportMapping,
  InspectedInventoryFile,
  InventoryFileSelection,
  ParsedInventoryFile,
} from '../domain/importacion.js';
import {
  classifyDirectImportRows,
  MAX_DIRECT_IMPORT_NEW_PRODUCTS,
  normalizeDirectSearchName,
  validateDirectExclusionConfirmation,
  type DirectCatalogItem,
  type DirectExclusionConfirmation,
  type DirectImportClassifiedRow,
  type DirectImportProductPayload,
  type DirectImportSummary,
  type DirectInventorySnapshot,
} from '../domain/direct-import.js';
import {
  DEFAULT_MIN_UNIT_PRICE_CENTS,
  type NonBlockingWarning,
} from '../../medicamentos/contracts/fractional-rules.js';
import { describeFileError } from './preview-import.js';
import { NO_INVENTORY_SEARCH_INVALIDATOR, type InventorySearchInvalidator } from './ports.js';

export class DirectImportInputError extends Error {}
export class DirectImportConflictError extends Error {}
export class DirectImportNotVisibleError extends Error {}

export interface DirectImportFileParserPort {
  parseFile(bytes: Buffer, filename: string): Promise<ParsedInventoryFile>;
  inspectFile(bytes: Buffer, filename: string): Promise<InspectedInventoryFile>;
  selectFile(
    bytes: Buffer,
    filename: string,
    inspected: InspectedInventoryFile,
    selection: InventoryFileSelection
  ): Promise<ParsedInventoryFile>;
}

export interface StoredDirectImportRecord {
  readonly importacionId: string;
  readonly estado: 'VISTA_PREVIA' | 'CONFIRMADA' | 'RECHAZADA' | 'EXPIRADA';
  readonly digestHex: string;
  readonly agregados: number;
  readonly actualizados: number;
  readonly sinCambios: number;
  readonly excluidas: number;
  readonly conflictosReserva: number;
  readonly nuevosCatalogo: number;
}

export interface DirectCatalogResolveItem {
  readonly nombre: string;
  readonly principio_activo: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly forma: string;
  readonly clasificacion: string;
  readonly laboratorio: string;
  readonly marca: string;
}

export interface DirectCatalogResolveResult {
  readonly posicion: number;
  readonly medicamentoId: string;
  readonly accion: 'CREADO' | 'CREADO_POR_COMPLETAR' | 'EXISTENTE' | 'COMPLETADO' | 'DESACTIVADO';
}

export interface DirectImportPersistedRow {
  readonly fila: number;
  readonly medicamentoId: string | null;
  readonly precioCentavos: number | null;
  readonly cantidadFisica: number | null;
  readonly unidadesPorEnvase?: number | null;
  readonly unidadesPorFraccion?: number | null;
  readonly precioFraccionCentavos?: number | null;
  readonly precioUnidadCentavos?: number | null;
  readonly errorCode: string | null;
  readonly incidents: readonly ImportIncident[];
}

export interface DirectImportFinalCounts {
  readonly agregados: number;
  readonly actualizados: number;
  readonly sinCambios: number;
  readonly excluidas: number;
  readonly conflictosReserva: number;
  readonly nuevosCatalogo: number;
}

export interface DirectImportTxContext {
  readonly actorUserId: string;
  readonly pharmacyId: string;
  getMinUnitPriceCents?(): Promise<number>;
  lookupCatalogByNames(names: readonly string[]): Promise<readonly DirectCatalogItem[]>;
  loadCurrentInventory(medicationIds: readonly string[]): Promise<ReadonlyMap<string, DirectInventorySnapshot>>;
  findByIdempotencyKey(key: string): Promise<StoredDirectImportRecord | null>;
  createDirectImport(input: {
    readonly digest: Buffer;
    readonly idempotencyKey: string;
    readonly errorCount: number;
    readonly selection?: {
      readonly sheet: string;
      readonly headerRow: number;
      readonly headerDigest: Buffer;
      readonly mapping: ImportMapping;
    };
  }): Promise<string>;
  resolveCatalogBatch(
    importId: string,
    items: readonly DirectCatalogResolveItem[]
  ): Promise<readonly DirectCatalogResolveResult[]>;
  lockAndReadInventory(medicationIds: readonly string[]): Promise<ReadonlyMap<string, DirectInventorySnapshot>>;
  applyInventoryRow(input: {
    readonly importId: string;
    readonly medicationId: string;
    readonly priceCents: number;
    readonly physicalQuantity: number;
    readonly unidadesPorEnvase: number;
    readonly unidadesPorFraccion: number | null;
    readonly precioFraccionCentavos: number | null;
    readonly precioUnidadCentavos: number | null;
    readonly at: string;
  }): Promise<'ADDED' | 'UPDATED' | 'UNCHANGED' | 'RESERVATION_CONFLICT'>;
  persistRowsAndIncidents(importId: string, rows: readonly DirectImportPersistedRow[]): Promise<void>;
  confirmDirectImport(importId: string, counts: DirectImportFinalCounts): Promise<void>;
}

export interface DirectImportRepositoryPort {
  runDirect<T>(
    sessionSecret: string,
    pharmacyId: string,
    work: (ctx: DirectImportTxContext) => Promise<T>
  ): Promise<T>;
}

export interface DirectImportPreviewResponse {
  readonly huella: string;
  readonly requiereConfirmacionExclusiones: boolean;
  readonly precioMinimoUnidadCentavos: number;
  readonly resumen: DirectImportSummary;
  readonly filas: readonly {
    readonly fila: number;
    readonly estado: DirectImportClassifiedRow['estado'];
    readonly motivoExclusion: string | null;
    readonly porCompletar: boolean;
    readonly producto: DirectImportProductPayload;
    readonly precioCentavos: number | null;
    readonly precioFraccionCentavos: number | null;
    readonly precioUnidadCentavos: number | null;
    readonly unidadPublicada: boolean;
    readonly unidadesPorEnvase: number;
    readonly unidadesPorFraccion: number | null;
    readonly cantidadFisica: number | null;
    readonly cantidadComprometida: number | null;
    readonly stockTexto: string | null;
    readonly avisos: readonly NonBlockingWarning[];
  }[];
}

export interface DirectImportExecuteResponse {
  readonly importacionId: string;
  readonly estado: 'CONFIRMADA';
  readonly agregados: number;
  readonly actualizados: number;
  readonly sinCambios: number;
  readonly excluidas: number;
  readonly conflictosReserva: number;
  readonly nuevosCatalogo: number;
  readonly avisosNoBloqueantes: number;
  readonly idempotente: boolean;
}

export interface DirectImportExecuteInput {
  readonly bytes: Buffer;
  readonly filename: string;
  readonly mapping: ImportMapping;
  readonly selection?: InventoryFileSelection & { readonly digest: string };
  readonly idempotencyKey: string;
  readonly confirmarExclusiones?: DirectExclusionConfirmation;
}

function canonicalPayloadDigest(
  bytes: Buffer,
  mapping: ImportMapping,
  selection?: InventoryFileSelection & { readonly digest: string }
): string {
  const sortedMapping = Object.fromEntries(
    Object.entries(mapping).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b))
  );
  return createHash('sha256')
    .update(bytes)
    .update(JSON.stringify({ mapping: sortedMapping, selection: selection ?? null }))
    .digest('hex');
}

function directImportRowDigest(idempotencyKey: string, payloadHex: string): Buffer {
  return createHash('sha256')
    .update(`DIRECTA:${idempotencyKey}:${payloadHex}`)
    .digest();
}

function extractCandidateNames(parsed: ParsedInventoryFile, mapping: ImportMapping): readonly string[] {
  const target = mapping.nombre.normalize('NFKC').trim().toLocaleLowerCase('es-PE');
  const idx = parsed.headers.findIndex(h => h.normalize('NFKC').trim().toLocaleLowerCase('es-PE') === target);
  if (idx < 0) return [];
  const names = new Set<string>();
  for (const row of parsed.rows) {
    const normalized = normalizeDirectSearchName(row[idx] ?? '');
    if (normalized) names.add(normalized);
  }
  return [...names];
}

function isValidIdempotencyKey(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 16 && trimmed.length <= 200 && trimmed === value && !/[\r\n\0]/.test(trimmed);
}

export class DirectImportUseCase {
  constructor(
    private readonly repository: DirectImportRepositoryPort,
    private readonly parser: DirectImportFileParserPort,
    private readonly searchInvalidator: InventorySearchInvalidator = NO_INVENTORY_SEARCH_INVALIDATOR
  ) {}

  authorize(sessionSecret: string, pharmacyId: string): Promise<void> {
    return this.repository.runDirect(sessionSecret, pharmacyId, async () => undefined);
  }

  private async parseUpload(
    bytes: Buffer,
    filename: string,
    selection?: InventoryFileSelection & { readonly digest: string }
  ): Promise<ParsedInventoryFile> {
    try {
      if (selection) {
        const inspected = await this.parser.inspectFile(bytes, filename);
        if (selection.digest !== inspected.digest) throw new Error('Archivo distinto');
        return await this.parser.selectFile(bytes, filename, inspected, selection);
      }
      return await this.parser.parseFile(bytes, filename);
    } catch (error) {
      throw new DirectImportInputError(describeFileError(error));
    }
  }

  async preview(
    sessionSecret: string,
    pharmacyId: string,
    bytes: Buffer,
    filename: string,
    mapping: ImportMapping,
    selection?: InventoryFileSelection & { readonly digest: string }
  ): Promise<DirectImportPreviewResponse> {
    await this.authorize(sessionSecret, pharmacyId);
    const parsed = await this.parseUpload(bytes, filename, selection);
    const names = extractCandidateNames(parsed, mapping);
    const huella = canonicalPayloadDigest(bytes, mapping, selection);

    return this.repository.runDirect(sessionSecret, pharmacyId, async (ctx) => {
      const minUnitPriceCents = ctx.getMinUnitPriceCents ? await ctx.getMinUnitPriceCents() : DEFAULT_MIN_UNIT_PRICE_CENTS;
      const catalog = names.length > 0 ? await ctx.lookupCatalogByNames(names) : [];
      const activeIds = catalog.filter(c => c.state === 'ACTIVO').map(c => c.id);
      const inventory = activeIds.length > 0 ? await ctx.loadCurrentInventory(activeIds) : new Map();

      let plan;
      try {
        plan = classifyDirectImportRows(parsed, mapping, catalog, inventory, pharmacyId, minUnitPriceCents);
      } catch (error) {
        throw new DirectImportInputError(describeFileError(error));
      }

      if (plan.exceedsNewCatalogLimit) {
        throw new DirectImportInputError(
          `El lote supera el máximo de ${MAX_DIRECT_IMPORT_NEW_PRODUCTS} productos nuevos por importación (${plan.resumen.nuevosEnCatalogo}). Divide el archivo en partes más pequeñas.`
        );
      }

      return {
        huella,
        requiereConfirmacionExclusiones: plan.requiereConfirmacionExclusiones,
        precioMinimoUnidadCentavos: minUnitPriceCents,
        resumen: plan.resumen,
        filas: plan.filas.map(row => ({
          fila: row.fila,
          estado: row.estado,
          motivoExclusion: row.motivoExclusion,
          porCompletar: row.porCompletar,
          producto: row.producto,
          precioCentavos: row.precioCentavos,
          precioFraccionCentavos: row.precioFraccionCentavos,
          precioUnidadCentavos: row.precioUnidadCentavos,
          unidadPublicada: row.unidadPublicada,
          unidadesPorEnvase: row.unidadesPorEnvase,
          unidadesPorFraccion: row.unidadesPorFraccion,
          cantidadFisica: row.cantidadFisica,
          cantidadComprometida: row.cantidadComprometida,
          stockTexto: row.stockTexto,
          avisos: row.avisos,
        })),
      };
    });
  }

  async execute(
    sessionSecret: string,
    pharmacyId: string,
    input: DirectImportExecuteInput
  ): Promise<DirectImportExecuteResponse> {
    if (!isValidIdempotencyKey(input.idempotencyKey)) {
      throw new DirectImportInputError('Cabecera Idempotency-Key requerida (16 a 200 caracteres).');
    }

    await this.authorize(sessionSecret, pharmacyId);
    const parsed = await this.parseUpload(input.bytes, input.filename, input.selection);
    const names = extractCandidateNames(parsed, input.mapping);
    const payloadHex = canonicalPayloadDigest(input.bytes, input.mapping, input.selection);
    const rowDigest = directImportRowDigest(input.idempotencyKey, payloadHex);
    const rowDigestHex = rowDigest.toString('hex');

    let shouldInvalidateCache = false;
    const outcome = await this.repository.runDirect(sessionSecret, pharmacyId, async (ctx) => {
      const existing = await ctx.findByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        if (existing.digestHex !== rowDigestHex) {
          throw new DirectImportConflictError(
            'La clave de idempotencia ya fue utilizada con otro archivo o configuración.'
          );
        }
        if (existing.estado === 'CONFIRMADA') {
          return {
            importacionId: existing.importacionId,
            estado: 'CONFIRMADA' as const,
            agregados: existing.agregados,
            actualizados: existing.actualizados,
            sinCambios: existing.sinCambios,
            excluidas: existing.excluidas,
            conflictosReserva: existing.conflictosReserva,
            nuevosCatalogo: existing.nuevosCatalogo,
            avisosNoBloqueantes: 0,
            idempotente: true,
          };
        }
        throw new DirectImportConflictError('Importación previa con la misma clave en estado no confirmable.');
      }

      const minUnitPriceCents = ctx.getMinUnitPriceCents ? await ctx.getMinUnitPriceCents() : DEFAULT_MIN_UNIT_PRICE_CENTS;
      const catalog = names.length > 0 ? await ctx.lookupCatalogByNames(names) : [];
      const activeIds = catalog.filter(c => c.state === 'ACTIVO').map(c => c.id);
      const initialInventory = activeIds.length > 0 ? await ctx.loadCurrentInventory(activeIds) : new Map();

      let plan;
      try {
        plan = classifyDirectImportRows(parsed, input.mapping, catalog, initialInventory, pharmacyId, minUnitPriceCents);
      } catch (error) {
        throw new DirectImportInputError(describeFileError(error));
      }

      if (plan.exceedsNewCatalogLimit) {
        throw new DirectImportInputError(
          `El lote supera el máximo de ${MAX_DIRECT_IMPORT_NEW_PRODUCTS} productos nuevos por importación (${plan.resumen.nuevosEnCatalogo}).`
        );
      }

      if (!validateDirectExclusionConfirmation(plan.resumen.excluidas, input.confirmarExclusiones)) {
        throw new DirectImportInputError(
          `Hay ${plan.resumen.excluidas} fila(s) excluida(s) que requieren confirmación explícita antes de importar.`
        );
      }

      const validRows = plan.filas.filter(row => row.estado !== 'EXCLUIDA');
      if (validRows.length === 0) {
        throw new DirectImportInputError('No hay filas válidas para importar al inventario.');
      }

      const headerDigest = createHash('sha256')
        .update(JSON.stringify(parsed.headers.map(h => h.normalize('NFKC').trim().toLocaleLowerCase('es-PE'))))
        .digest();

      const importId = await ctx.createDirectImport({
        digest: rowDigest,
        idempotencyKey: input.idempotencyKey,
        errorCount: plan.resumen.excluidas,
        ...(input.selection
          ? {
              selection: {
                sheet: input.selection.sheet,
                headerRow: input.selection.headerRow,
                headerDigest,
                mapping: input.mapping,
              },
            }
          : {}),
      });

      // Resolver en catálogo todos los productos nuevos y aquellos que autocompletan principio activo
      const rowsNeedingCatalog = validRows.filter(row => row.isNewCatalogProduct || row.willCompleteIngredient || row.medicamentoId === null);
      const resolvedByLine = new Map<number, DirectCatalogResolveResult>();
      let nuevosCatalogo = 0;
      let completedIngredients = 0;

      if (rowsNeedingCatalog.length > 0) {
        const payload: DirectCatalogResolveItem[] = rowsNeedingCatalog.map(row => ({
          nombre: row.producto.nombre,
          principio_activo: row.producto.principioActivo,
          concentracion: row.producto.concentracion,
          presentacion: row.producto.presentacion,
          forma: row.producto.formaFarmaceutica,
          clasificacion: row.producto.clasificacion,
          laboratorio: row.producto.laboratorio,
          marca: row.producto.marca,
        }));
        const resolved = await ctx.resolveCatalogBatch(importId, payload);
        for (const item of resolved) {
          const sourceRow = rowsNeedingCatalog[item.posicion - 1];
          if (!sourceRow) continue;
          resolvedByLine.set(sourceRow.fila, item);
          if (item.accion === 'CREADO' || item.accion === 'CREADO_POR_COMPLETAR') nuevosCatalogo += 1;
          if (item.accion === 'COMPLETADO') completedIngredients += 1;
        }
      }

      // Preparar filas ejecutables (descartando las desactivadas concurrentemente)
      const persistedRows: DirectImportPersistedRow[] = [];
      const toApply: Array<{
        readonly row: DirectImportClassifiedRow;
        readonly medicationId: string;
      }> = [];

      let excluidas = 0;
      let conflictosReserva = 0;

      for (const row of plan.filas) {
        if (row.estado === 'EXCLUIDA') {
          excluidas += 1;
          if (row.isReservationConflict) conflictosReserva += 1;
          persistedRows.push({
            fila: row.fila,
            medicamentoId: row.medicamentoId,
            precioCentavos: row.precioCentavos,
            cantidadFisica: row.cantidadFisica,
            errorCode: row.errorCode,
            incidents: row.incidents,
          });
          continue;
        }
        const resolved = resolvedByLine.get(row.fila);
        if (resolved?.accion === 'DESACTIVADO') {
          excluidas += 1;
          persistedRows.push({
            fila: row.fila,
            medicamentoId: resolved.medicamentoId,
            precioCentavos: row.precioCentavos,
            cantidadFisica: row.cantidadFisica,
            errorCode: 'PRODUCTO_DESACTIVADO',
            incidents: [
              {
                line: row.fila,
                field: 'nombre',
                column: input.mapping.nombre,
                code: 'PRODUCTO_DESACTIVADO',
                title: 'Producto desactivado',
                cause: 'Producto desactivado por administración',
                action: 'No se reactivará al reimportar',
                supportCode: 'IMP34-PRODUCTO_DESACTIVADO',
              },
            ],
          });
          continue;
        }
        const medId = resolved?.medicamentoId ?? row.medicamentoId;
        if (!medId) {
          throw new DirectImportConflictError('No se pudo resolver la referencia de catálogo para una fila válida.');
        }
        toApply.push({ row, medicationId: medId });
      }

      // Bloquear inventario en orden determinista para evitar interbloqueos y revalidar reservas vivas
      const sortedToApply = [...toApply].sort((a, b) => a.medicationId.localeCompare(b.medicationId));
      const uniqueMedIds = [...new Set(sortedToApply.map(item => item.medicationId))];
      await ctx.lockAndReadInventory(uniqueMedIds);

      const nowIso = new Date().toISOString();
      let agregados = 0;
      let actualizados = 0;
      let sinCambios = 0;
      let avisosNoBloqueantes = 0;

      for (const { row, medicationId } of sortedToApply) {
        const appliedStatus = await ctx.applyInventoryRow({
          importId,
          medicationId,
          priceCents: row.precioCentavos!,
          physicalQuantity: row.cantidadFisica!,
          unidadesPorEnvase: row.unidadesPorEnvase,
          unidadesPorFraccion: row.unidadesPorFraccion,
          precioFraccionCentavos: row.precioFraccionCentavos,
          precioUnidadCentavos: row.precioUnidadCentavos,
          at: nowIso,
        });

        if (appliedStatus === 'RESERVATION_CONFLICT') {
          excluidas += 1;
          conflictosReserva += 1;
          persistedRows.push({
            fila: row.fila,
            medicamentoId: medicationId,
            precioCentavos: row.precioCentavos,
            cantidadFisica: row.cantidadFisica,
            unidadesPorEnvase: row.unidadesPorEnvase,
            unidadesPorFraccion: row.unidadesPorFraccion,
            precioFraccionCentavos: row.precioFraccionCentavos,
            precioUnidadCentavos: row.precioUnidadCentavos,
            errorCode: 'CONFLICTO_RESERVA',
            incidents: [
              {
                line: row.fila,
                field: 'cantidadFisica',
                column: input.mapping.cantidadFisica,
                code: 'CONFLICTO_RESERVA',
                title: 'Conflicto con reservas activas',
                cause: 'El stock indicado quedó por debajo de lo ya reservado concurrentemente',
                action: 'Ajusta el stock o atiende las reservas antes de reimportar',
                supportCode: 'IMP34-CONFLICTO_RESERVA',
              },
            ],
          });
          continue;
        }

        if (appliedStatus === 'ADDED') agregados += 1;
        else if (appliedStatus === 'UPDATED') actualizados += 1;
        else sinCambios += 1;
        avisosNoBloqueantes += row.avisos.length;

        persistedRows.push({
          fila: row.fila,
          medicamentoId: medicationId,
          precioCentavos: row.precioCentavos,
          cantidadFisica: row.cantidadFisica,
          unidadesPorEnvase: row.unidadesPorEnvase,
          unidadesPorFraccion: row.unidadesPorFraccion,
          precioFraccionCentavos: row.precioFraccionCentavos,
          precioUnidadCentavos: row.precioUnidadCentavos,
          errorCode: null,
          incidents: [],
        });
      }

      await ctx.persistRowsAndIncidents(importId, persistedRows);
      await ctx.confirmDirectImport(importId, {
        agregados,
        actualizados,
        sinCambios,
        excluidas,
        conflictosReserva,
        nuevosCatalogo,
      });

      shouldInvalidateCache = agregados > 0 || actualizados > 0 || completedIngredients > 0;
      return {
        importacionId: importId,
        estado: 'CONFIRMADA' as const,
        agregados,
        actualizados,
        sinCambios,
        excluidas,
        conflictosReserva,
        nuevosCatalogo,
        avisosNoBloqueantes,
        idempotente: false,
      };
    });

    if (shouldInvalidateCache) {
      await this.searchInvalidator.invalidate();
    }

    return outcome;
  }
}
