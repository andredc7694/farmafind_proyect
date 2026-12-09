import { randomUUID } from 'node:crypto';
import type { SqlClient, VerifiedTenantTransactions } from '../../usuarios/contracts/tenant.js';
import { catalogKey } from '../../medicamentos/contracts/reference.js';
import type { DosageForm } from '../../medicamentos/contracts/dosage-form.js';
import { DEFAULT_MIN_UNIT_PRICE_CENTS } from '../../medicamentos/contracts/fractional-rules.js';
import type {
  DirectCatalogItem,
  DirectInventorySnapshot,
} from '../domain/direct-import.js';
import {
  DirectImportConflictError,
  DirectImportInputError,
  DirectImportNotVisibleError,
  type DirectCatalogResolveItem,
  type DirectCatalogResolveResult,
  type DirectImportFinalCounts,
  type DirectImportPersistedRow,
  type DirectImportRepositoryPort,
  type DirectImportTxContext,
  type StoredDirectImportRecord,
} from '../application/direct-import.js';
import type { ImportMapping } from '../domain/importacion.js';

function sqlCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
}

class PgDirectImportTxContext implements DirectImportTxContext {
  constructor(
    private readonly client: SqlClient,
    readonly pharmacyId: string,
    readonly actorUserId: string
  ) {}

  async getMinUnitPriceCents(): Promise<number> {
    const result = await this.client.query(
      `SELECT precio_minimo_unidad_centavos FROM f02.configuracion_venta_farmacia WHERE farmacia_id = $1`,
      [this.pharmacyId]
    );
    return result.rows.length === 1
      ? Number(result.rows[0].precio_minimo_unidad_centavos)
      : DEFAULT_MIN_UNIT_PRICE_CENTS;
  }

  async lookupCatalogByNames(names: readonly string[]): Promise<readonly DirectCatalogItem[]> {
    if (names.length === 0) return [];
    const result = await this.client.query(
      `SELECT id, nombre, principio_activo, concentracion, presentacion,
              clasificacion, forma_farmaceutica, laboratorio, marca, estado
       FROM f02.medicamento
       WHERE nombre = ANY($1::text[])`,
      [names]
    );
    return result.rows.map(row => ({
      id: String(row.id),
      state: String(row.estado) === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO',
      principioActivo: row.principio_activo === null || row.principio_activo === undefined
        ? null : String(row.principio_activo),
      key: catalogKey({
        name: String(row.nombre),
        concentration: String(row.concentracion ?? ''),
        presentation: String(row.presentacion ?? ''),
        classification: String(row.clasificacion ?? 'no especificada'),
        dosageForm: String(row.forma_farmaceutica ?? '') as DosageForm | '',
        laboratory: String(row.laboratorio ?? ''),
        brand: String(row.marca ?? ''),
      }),
    }));
  }

  async loadCurrentInventory(
    medicationIds: readonly string[]
  ): Promise<ReadonlyMap<string, DirectInventorySnapshot>> {
    const map = new Map<string, DirectInventorySnapshot>();
    if (medicationIds.length === 0) return map;
    const result = await this.client.query(
      `SELECT medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida,
              unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos
       FROM f02.inventario
       WHERE farmacia_id = $1 AND medicamento_id = ANY($2::uuid[])`,
      [this.pharmacyId, medicationIds]
    );
    for (const row of result.rows) {
      const medId = String(row.medicamento_id);
      map.set(medId, {
        medicationId: medId,
        priceCents: Number(row.precio_centavos),
        physicalQuantity: Number(row.cantidad_fisica),
        committedQuantity: Number(row.cantidad_comprometida),
        unidadesPorEnvase: Number(row.unidades_por_envase ?? 1),
        unidadesPorFraccion: row.unidades_por_fraccion === null ? null : Number(row.unidades_por_fraccion),
        precioFraccionCentavos: row.precio_fraccion_centavos === null ? null : Number(row.precio_fraccion_centavos),
        precioUnidadCentavos: row.precio_unidad_centavos === null ? null : Number(row.precio_unidad_centavos),
      });
    }
    return map;
  }

  async findByIdempotencyKey(key: string): Promise<StoredDirectImportRecord | null> {
    const result = await this.client.query(
      `SELECT id, estado, encode(digest, 'hex') AS digest_hex,
              agregados_count, actualizados_count, sin_cambios_count,
              excluidas_count, conflictos_reserva_count, nuevos_catalogo_count
       FROM f02.importacion
       WHERE farmacia_id = $1 AND idempotency_key = $2 AND modo = 'DIRECTA'`,
      [this.pharmacyId, key]
    );
    if (result.rows.length !== 1) return null;
    const row = result.rows[0];
    return {
      importacionId: String(row.id),
      estado: String(row.estado) as StoredDirectImportRecord['estado'],
      digestHex: String(row.digest_hex),
      agregados: Number(row.agregados_count),
      actualizados: Number(row.actualizados_count),
      sinCambios: Number(row.sin_cambios_count),
      excluidas: Number(row.excluidas_count),
      conflictosReserva: Number(row.conflictos_reserva_count),
      nuevosCatalogo: Number(row.nuevos_catalogo_count),
    };
  }

  async createDirectImport(input: {
    readonly digest: Buffer;
    readonly idempotencyKey: string;
    readonly errorCount: number;
    readonly selection?: {
      readonly sheet: string;
      readonly headerRow: number;
      readonly headerDigest: Buffer;
      readonly mapping: ImportMapping;
    };
  }): Promise<string> {
    try {
      const result = await this.client.query(
        `INSERT INTO f02.importacion(
           farmacia_id, actor_usuario_id, digest, expires_at, error_count,
           modo, idempotency_key, hoja_seleccionada, fila_encabezado, huella_encabezados, mapeo
         )
         VALUES ($1, $2, $3, now() + interval '15 minutes', $4, 'DIRECTA', $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          this.pharmacyId,
          this.actorUserId,
          input.digest,
          input.errorCount,
          input.idempotencyKey,
          input.selection?.sheet ?? null,
          input.selection?.headerRow ?? null,
          input.selection?.headerDigest ?? null,
          input.selection ? JSON.stringify(input.selection.mapping) : null,
        ]
      );
      return String(result.rows[0].id);
    } catch (error) {
      if (sqlCode(error) === '23505') {
        throw new DirectImportConflictError('Ya existe una importación con la misma clave de idempotencia.');
      }
      if (sqlCode(error) === '42501') {
        throw new DirectImportNotVisibleError('Recurso no visible');
      }
      throw error;
    }
  }

  async resolveCatalogBatch(
    importId: string,
    items: readonly DirectCatalogResolveItem[]
  ): Promise<readonly DirectCatalogResolveResult[]> {
    try {
      const result = await this.client.query(
        `SELECT posicion, medicamento_id, accion
         FROM f02.resolve_direct_import_catalog($1, $2, $3::jsonb)
         ORDER BY posicion`,
        [this.pharmacyId, importId, JSON.stringify(items)]
      );
      return result.rows.map(row => ({
        posicion: Number(row.posicion),
        medicamentoId: String(row.medicamento_id),
        accion: String(row.accion) as DirectCatalogResolveResult['accion'],
      }));
    } catch (error) {
      const code = sqlCode(error);
      if (code === '42501') throw new DirectImportNotVisibleError('Recurso no visible');
      if (code === '22023') {
        throw new DirectImportInputError(error instanceof Error ? error.message : 'Lote de catálogo inválido');
      }
      throw error;
    }
  }

  async lockAndReadInventory(
    medicationIds: readonly string[]
  ): Promise<ReadonlyMap<string, DirectInventorySnapshot>> {
    const map = new Map<string, DirectInventorySnapshot>();
    if (medicationIds.length === 0) return map;
    const result = await this.client.query(
      `SELECT medicamento_id, precio_centavos, cantidad_fisica, cantidad_comprometida,
              unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos
       FROM f02.inventario
       WHERE farmacia_id = $1 AND medicamento_id = ANY($2::uuid[])
       ORDER BY id
       FOR UPDATE`,
      [this.pharmacyId, medicationIds]
    );
    for (const row of result.rows) {
      const medId = String(row.medicamento_id);
      map.set(medId, {
        medicationId: medId,
        priceCents: Number(row.precio_centavos),
        physicalQuantity: Number(row.cantidad_fisica),
        committedQuantity: Number(row.cantidad_comprometida),
        unidadesPorEnvase: Number(row.unidades_por_envase ?? 1),
        unidadesPorFraccion: row.unidades_por_fraccion === null ? null : Number(row.unidades_por_fraccion),
        precioFraccionCentavos: row.precio_fraccion_centavos === null ? null : Number(row.precio_fraccion_centavos),
        precioUnidadCentavos: row.precio_unidad_centavos === null ? null : Number(row.precio_unidad_centavos),
      });
    }
    return map;
  }

  async applyInventoryRow(input: {
    readonly importId: string;
    readonly medicationId: string;
    readonly priceCents: number;
    readonly physicalQuantity: number;
    readonly unidadesPorEnvase: number;
    readonly unidadesPorFraccion: number | null;
    readonly precioFraccionCentavos: number | null;
    readonly precioUnidadCentavos: number | null;
    readonly at: string;
  }): Promise<'ADDED' | 'UPDATED' | 'UNCHANGED' | 'RESERVATION_CONFLICT'> {
    const current = await this.client.query(
      `SELECT id, precio_centavos, cantidad_fisica, cantidad_comprometida,
              unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos
       FROM f02.inventario
       WHERE farmacia_id = $1 AND medicamento_id = $2
       FOR UPDATE`,
      [this.pharmacyId, input.medicationId]
    );

    const reason = `Importación directa ${input.importId}`;
    if (current.rows.length === 0) {
      const inserted = await this.client.query(
        `INSERT INTO f02.inventario(
           farmacia_id, medicamento_id, precio_centavos, cantidad_fisica, ultima_revision_at,
           unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          this.pharmacyId, input.medicationId, input.priceCents, input.physicalQuantity, input.at,
          input.unidadesPorEnvase, input.unidadesPorFraccion, input.precioFraccionCentavos, input.precioUnidadCentavos,
        ]
      );
      const invId = String(inserted.rows[0].id);
      await this.client.query(
        `INSERT INTO f02.movimiento(
           farmacia_id, inventario_id, medicamento_id,
           cantidad_antes, cantidad_despues, precio_antes_centavos, precio_despues_centavos,
           motivo, actor_usuario_id, correlacion_id, escala_cantidad, unidades_por_envase
         )
         VALUES ($1, $2, $3, NULL, $4, NULL, $5, $6, $7, $8, 'BASE', $9)`,
        [
          this.pharmacyId,
          invId,
          input.medicationId,
          input.physicalQuantity,
          input.priceCents,
          reason,
          this.actorUserId,
          randomUUID(),
          input.unidadesPorEnvase,
        ]
      );
      return 'ADDED';
    }

    const row = current.rows[0];
    const invId = String(row.id);
    const beforePrice = Number(row.precio_centavos);
    const beforePhysical = Number(row.cantidad_fisica);
    const committed = Number(row.cantidad_comprometida);
    const beforePack = Number(row.unidades_por_envase ?? 1);
    const beforeFracUnits = row.unidades_por_fraccion === null ? null : Number(row.unidades_por_fraccion);
    const beforeFracPrice = row.precio_fraccion_centavos === null ? null : Number(row.precio_fraccion_centavos);
    const beforeUnitPrice = row.precio_unidad_centavos === null ? null : Number(row.precio_unidad_centavos);

    if (input.physicalQuantity < committed) {
      return 'RESERVATION_CONFLICT';
    }
    if (
      beforePrice === input.priceCents &&
      beforePhysical === input.physicalQuantity &&
      beforePack === input.unidadesPorEnvase &&
      beforeFracUnits === input.unidadesPorFraccion &&
      beforeFracPrice === input.precioFraccionCentavos &&
      beforeUnitPrice === input.precioUnidadCentavos
    ) {
      return 'UNCHANGED';
    }

    await this.client.query(
      `UPDATE f02.inventario
       SET precio_centavos = $3,
           cantidad_fisica = $4,
           ultima_revision_at = $5,
           unidades_por_envase = $6,
           unidades_por_fraccion = $7,
           precio_fraccion_centavos = $8,
           precio_unidad_centavos = $9,
           version = version + 1
       WHERE id = $1 AND farmacia_id = $2`,
      [
        invId, this.pharmacyId, input.priceCents, input.physicalQuantity, input.at,
        input.unidadesPorEnvase, input.unidadesPorFraccion, input.precioFraccionCentavos, input.precioUnidadCentavos,
      ]
    );

    await this.client.query(
      `INSERT INTO f02.movimiento(
         farmacia_id, inventario_id, medicamento_id,
         cantidad_antes, cantidad_despues, precio_antes_centavos, precio_despues_centavos,
         motivo, actor_usuario_id, correlacion_id, escala_cantidad, unidades_por_envase
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'BASE', $11)`,
      [
        this.pharmacyId,
        invId,
        input.medicationId,
        beforePhysical,
        input.physicalQuantity,
        beforePrice,
        input.priceCents,
        reason,
        this.actorUserId,
        randomUUID(),
        input.unidadesPorEnvase,
      ]
    );

    return 'UPDATED';
  }

  async persistRowsAndIncidents(
    importId: string,
    rows: readonly DirectImportPersistedRow[]
  ): Promise<void> {
    const chunkSize = 250;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const slice = rows.slice(i, i + chunkSize);
      const values: unknown[] = [];
      const placeholders: string[] = [];
      let p = 1;
      for (const row of slice) {
        placeholders.push(`($${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++})`);
        values.push(
          importId,
          this.pharmacyId,
          this.actorUserId,
          row.fila,
          row.medicamentoId,
          row.precioCentavos,
          row.cantidadFisica,
          row.errorCode,
          row.unidadesPorEnvase ?? null,
          row.unidadesPorFraccion ?? null,
          row.precioFraccionCentavos ?? null,
          row.precioUnidadCentavos ?? null
        );
      }
      await this.client.query(
        `INSERT INTO f02.importacion_fila(
           importacion_id, farmacia_id, actor_usuario_id, numero_fila,
           medicamento_id, precio_centavos, cantidad_fisica, error_code,
           unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos
         ) VALUES ${placeholders.join(',')}`,
        values
      );
    }

    const flatIncidents: Array<{
      readonly line: number;
      readonly ordinal: number;
      readonly column: string;
      readonly field: string;
      readonly code: string;
    }> = [];
    for (const row of rows) {
      row.incidents.slice(0, 20).forEach((item, idx) => {
        flatIncidents.push({
          line: row.fila,
          ordinal: idx + 1,
          column: item.column.slice(0, 100) || 'columna',
          field: item.field,
          code: item.code,
        });
      });
    }

    for (let i = 0; i < flatIncidents.length; i += chunkSize) {
      const slice = flatIncidents.slice(i, i + chunkSize);
      const values: unknown[] = [];
      const placeholders: string[] = [];
      let p = 1;
      for (const item of slice) {
        placeholders.push(`($${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++})`);
        values.push(
          importId,
          this.pharmacyId,
          this.actorUserId,
          item.line,
          item.ordinal,
          item.column,
          item.field,
          item.code
        );
      }
      await this.client.query(
        `INSERT INTO f02.importacion_incidencia(
           importacion_id, farmacia_id, actor_usuario_id, numero_fila,
           ordinal, columna_origen, campo_destino, codigo
         ) VALUES ${placeholders.join(',')}`,
        values
      );
    }
  }

  async confirmDirectImport(importId: string, counts: DirectImportFinalCounts): Promise<void> {
    const updated = await this.client.query(
      `UPDATE f02.importacion
       SET estado = 'CONFIRMADA',
           confirmed_at = now(),
           error_count = $3,
           agregados_count = $4,
           actualizados_count = $5,
           sin_cambios_count = $6,
           excluidas_count = $7,
           conflictos_reserva_count = $8,
           nuevos_catalogo_count = $9
       WHERE id = $1 AND farmacia_id = $2 AND estado = 'VISTA_PREVIA' AND modo = 'DIRECTA'
       RETURNING id`,
      [
        importId,
        this.pharmacyId,
        counts.excluidas,
        counts.agregados,
        counts.actualizados,
        counts.sinCambios,
        counts.excluidas,
        counts.conflictosReserva,
        counts.nuevosCatalogo,
      ]
    );
    if (updated.rows.length !== 1) {
      throw new DirectImportConflictError('No se pudo confirmar la importación directa.');
    }
  }
}

export class PgDirectImportRepository implements DirectImportRepositoryPort {
  constructor(private readonly identity: VerifiedTenantTransactions) {}

  async runDirect<T>(
    sessionSecret: string,
    pharmacyId: string,
    work: (ctx: DirectImportTxContext) => Promise<T>
  ): Promise<T> {
    return this.identity.runWithClient(sessionSecret, async (transaction, client, actorUserId) => {
      try {
        await transaction.useAuthorizedPharmacy(actorUserId, pharmacyId);
      } catch {
        throw new DirectImportNotVisibleError('Recurso no visible');
      }
      const perm = await client.query('SELECT f02.can_direct_import($1) AS ok', [pharmacyId]);
      if (perm.rows[0]?.ok !== true) {
        throw new DirectImportNotVisibleError('Recurso no visible');
      }
      return work(new PgDirectImportTxContext(client, pharmacyId, actorUserId));
    });
  }
}
