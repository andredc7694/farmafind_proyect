import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../../usuarios/contracts/tenant.js';
import { formatDisplayTitle } from '../../medicamentos/contracts/display.js';
import type { DosageForm } from '../../medicamentos/contracts/dosage-form.js';
import {
  DEFAULT_MIN_UNIT_PRICE_CENTS,
  evaluateFractionalSaleConfig,
  formatBaseStock,
  isUnitPricePublished,
  levelLabelsForForm,
  type NonBlockingWarning,
} from '../../medicamentos/contracts/fractional-rules.js';
import { reviewInventory, type InventoryReview, type InventoryState } from '../domain/inventario.js';
import type { InventoryRow, InventoryListRow, LegacyReplacementCandidate, PharmacySaleSettings } from '../application/ports.js';

function mapRow(
  row: Record<string, unknown>,
  forma: DosageForm | '' = '',
  minUnitPriceCents = DEFAULT_MIN_UNIT_PRICE_CENTS,
  avisos?: readonly NonBlockingWarning[],
): InventoryRow {
  const unidadesPorEnvase = row.unidades_por_envase === null || row.unidades_por_envase === undefined
    ? 1 : Number(row.unidades_por_envase);
  const unidadesPorFraccion = row.unidades_por_fraccion === null || row.unidades_por_fraccion === undefined
    ? null : Number(row.unidades_por_fraccion);
  const precioFraccionCentavos = row.precio_fraccion_centavos === null || row.precio_fraccion_centavos === undefined
    ? null : Number(row.precio_fraccion_centavos);
  const precioUnidadCentavos = row.precio_unidad_centavos === null || row.precio_unidad_centavos === undefined
    ? null : Number(row.precio_unidad_centavos);
  const cantidadFisica = Number(row.cantidad_fisica);
  const cantidadComprometida = Number(row.cantidad_comprometida);
  const cantidadDisponible = Math.max(0, cantidadFisica - cantidadComprometida);
  const etiquetas = levelLabelsForForm(forma);
  return {
    id: String(row.id),
    farmaciaId: String(row.farmacia_id),
    medicamentoId: String(row.medicamento_id),
    precioReferencial: Number(row.precio_centavos) / 100,
    precioFraccion: precioFraccionCentavos === null ? null : precioFraccionCentavos / 100,
    precioUnidad: precioUnidadCentavos === null ? null : precioUnidadCentavos / 100,
    unidadPublicada: isUnitPricePublished(forma, precioUnidadCentavos, minUnitPriceCents),
    unidadesPorEnvase,
    unidadesPorFraccion,
    cantidadFisica,
    cantidadComprometida,
    cantidadDisponible,
    stockFisicoTexto: formatBaseStock(cantidadFisica, unidadesPorEnvase, forma),
    stockComprometidoTexto: formatBaseStock(cantidadComprometida, unidadesPorEnvase, forma),
    stockDisponibleTexto: formatBaseStock(cantidadDisponible, unidadesPorEnvase, forma),
    etiquetas,
    ...(avisos !== undefined ? { avisos } : {}),
    ultimaRevision: (row.ultima_revision_at as Date).toISOString(),
    version: Number(row.version),
  };
}

export class PgInventoryRepository {
  constructor(private readonly client: SqlClient, private readonly pharmacyId: string) {}

  async getSaleSettings(): Promise<PharmacySaleSettings> {
    const result = await this.client.query(
      `SELECT farmacia_id, precio_minimo_unidad_centavos, actualizado_at
       FROM f02.configuracion_venta_farmacia WHERE farmacia_id=$1`,
      [this.pharmacyId],
    );
    if (result.rows.length !== 1) {
      return {
        farmaciaId: this.pharmacyId,
        precioMinimoUnidadCentavos: DEFAULT_MIN_UNIT_PRICE_CENTS,
        precioMinimoUnidad: DEFAULT_MIN_UNIT_PRICE_CENTS / 100,
        esDefecto: true,
        actualizadoAt: null,
      };
    }
    const row = result.rows[0];
    const minCents = Number(row.precio_minimo_unidad_centavos);
    return {
      farmaciaId: String(row.farmacia_id),
      precioMinimoUnidadCentavos: minCents,
      precioMinimoUnidad: minCents / 100,
      esDefecto: false,
      actualizadoAt: (row.actualizado_at as Date).toISOString(),
    };
  }

  async saveSaleSettings(minUnitPriceCents: number, actorUserId: string): Promise<PharmacySaleSettings> {
    const result = await this.client.query(
      `INSERT INTO f02.configuracion_venta_farmacia (farmacia_id, precio_minimo_unidad_centavos, actualizado_por)
       VALUES ($1, $2, $3)
       ON CONFLICT (farmacia_id) DO UPDATE
         SET precio_minimo_unidad_centavos = EXCLUDED.precio_minimo_unidad_centavos,
             actualizado_por = EXCLUDED.actualizado_por,
             actualizado_at = now()
       RETURNING farmacia_id, precio_minimo_unidad_centavos, actualizado_at`,
      [this.pharmacyId, minUnitPriceCents, actorUserId],
    );
    if (result.rows.length !== 1) throw new Error('Configuración no visible');
    const row = result.rows[0];
    const savedCents = Number(row.precio_minimo_unidad_centavos);
    return {
      farmaciaId: String(row.farmacia_id),
      precioMinimoUnidadCentavos: savedCents,
      precioMinimoUnidad: savedCents / 100,
      esDefecto: false,
      actualizadoAt: (row.actualizado_at as Date).toISOString(),
    };
  }

  async summary(): Promise<{ products: number; withoutStock: number }> {
    const result = await this.client.query(`SELECT count(*)::int AS products,
      (count(*) FILTER (WHERE NOT (
        (i.cantidad_fisica - i.cantidad_comprometida) >= i.unidades_por_envase
        OR (
          i.precio_fraccion_centavos IS NOT NULL
          AND i.unidades_por_fraccion IS NOT NULL
          AND (i.cantidad_fisica - i.cantidad_comprometida) >= i.unidades_por_fraccion
        )
        OR (
          i.precio_unidad_centavos IS NOT NULL
          AND (i.cantidad_fisica - i.cantidad_comprometida) >= 1
          AND (
            m.forma_farmaceutica NOT IN ('tableta', 'capsula')
            OR i.precio_unidad_centavos >= COALESCE(c.precio_minimo_unidad_centavos, 250)
          )
        )
      )))::int AS sin_stock
      FROM f02.inventario i
      JOIN f02.medicamento m ON m.id = i.medicamento_id
      LEFT JOIN f02.configuracion_venta_farmacia c ON c.farmacia_id = i.farmacia_id
      WHERE i.farmacia_id=$1`, [this.pharmacyId]);
    return { products: Number(result.rows[0].products), withoutStock: Number(result.rows[0].sin_stock) };
  }

  /** El catálogo es compartido y de solo lectura; la unión solo agrega el nombre y atributos de cada producto propio. */
  async list(): Promise<readonly InventoryListRow[]> {
    const settings = await this.getSaleSettings();
    const result = await this.client.query(`SELECT i.id,i.farmacia_id,i.medicamento_id,i.precio_centavos,
      i.unidades_por_envase,i.unidades_por_fraccion,i.precio_fraccion_centavos,i.precio_unidad_centavos,
      i.cantidad_fisica,i.cantidad_comprometida,i.ultima_revision_at,i.version,
      m.nombre,m.principio_activo,m.concentracion,m.presentacion,m.clasificacion,m.forma_farmaceutica,m.laboratorio,m.marca
      FROM f02.inventario i JOIN f02.medicamento m ON m.id=i.medicamento_id
      WHERE i.farmacia_id=$1 ORDER BY m.nombre,m.concentracion,m.presentacion,m.laboratorio,m.marca,i.id LIMIT 5000`, [this.pharmacyId]);
    return result.rows.map(row => {
      const forma = String(row.forma_farmaceutica ?? '') as DosageForm | '';
      return {
        ...mapRow(row, forma, settings.precioMinimoUnidadCentavos),
        nombre: String(row.nombre),
        ...(row.principio_activo !== undefined ? {
          principioActivo: row.principio_activo === null ? null : String(row.principio_activo),
          porCompletar: row.principio_activo === null,
        } : {}),
        concentracion: String(row.concentracion),
        presentacion: String(row.presentacion),
        clasificacion: String(row.clasificacion),
        formaFarmaceutica: forma,
        laboratorio: formatDisplayTitle(String(row.laboratorio ?? '')),
        marca: formatDisplayTitle(String(row.marca ?? '')),
      };
    });
  }

  async movements(): Promise<readonly Record<string, unknown>[]> {
    const result = await this.client.query(`SELECT v.id,v.inventario_id,v.medicamento_id,v.cantidad_antes,
      v.cantidad_despues,v.precio_antes_centavos,v.precio_despues_centavos,
      v.escala_cantidad,v.unidades_por_envase,v.motivo,v.occurred_at,
      m.nombre,m.concentracion,m.presentacion,m.forma_farmaceutica,m.laboratorio,m.marca
      FROM f02.movimiento v JOIN f02.medicamento m ON m.id=v.medicamento_id
      WHERE v.farmacia_id=$1 ORDER BY v.occurred_at DESC,v.id LIMIT 500`, [this.pharmacyId]);
    return result.rows.map(row => ({
      ...row,
      forma_farmaceutica: String(row.forma_farmaceutica ?? ''),
      laboratorio: formatDisplayTitle(String(row.laboratorio ?? '')),
      marca: formatDisplayTitle(String(row.marca ?? '')),
    }));
  }

  /** F02.2 D-08: busca las filas de inventario «sin laboratorio» equivalentes con existencias en esta farmacia. */
  async findLegacyReplacements(incomingMedicationIds: readonly string[]): Promise<readonly LegacyReplacementCandidate[]> {
    if (incomingMedicationIds.length === 0) return [];
    const result = await this.client.query(`SELECT DISTINCT i.id AS inventory_id, l.id AS medication_id,
        l.nombre, l.concentracion, l.presentacion, i.cantidad_fisica, i.cantidad_comprometida, i.precio_centavos
      FROM f02.medicamento m
      JOIN f02.medicamento l ON l.nombre=m.nombre AND l.concentracion=m.concentracion
        AND l.presentacion=m.presentacion AND l.clasificacion=m.clasificacion
        AND l.laboratorio='' AND l.marca='' AND l.forma_farmaceutica='' AND l.estado='ACTIVO'
      JOIN f02.inventario i ON i.farmacia_id=$1 AND i.medicamento_id=l.id
      WHERE m.id = ANY($2::uuid[]) AND m.estado='ACTIVO'
        AND (m.laboratorio<>'' OR m.marca<>'' OR m.forma_farmaceutica<>'')
        AND i.cantidad_fisica > 0
      ORDER BY i.id`, [this.pharmacyId, incomingMedicationIds]);
    return result.rows.map(row => ({
      inventoryId: String(row.inventory_id),
      medicationId: String(row.medication_id),
      nombre: String(row.nombre),
      concentracion: String(row.concentracion),
      presentacion: String(row.presentacion),
      physicalQuantity: Number(row.cantidad_fisica),
      committedQuantity: Number(row.cantidad_comprometida),
      priceCents: Number(row.precio_centavos),
    }));
  }

  /** F02.2 D-08: bloquea en orden de id todas las filas de inventario tocadas para evitar interbloqueos. */
  async lockMedications(medicationIds: readonly string[]): Promise<void> {
    if (medicationIds.length === 0) return;
    await this.client.query(`SELECT id FROM f02.inventario
      WHERE farmacia_id=$1 AND medicamento_id = ANY($2::uuid[]) ORDER BY id FOR UPDATE`,
    [this.pharmacyId, medicationIds]);
  }

  /** F02.2 D-08: lleva a 0 la fila «sin laboratorio» si no tiene unidades comprometidas en reservas abiertas. */
  async replaceLegacy(medicationId: string, input: { readonly reason: string; readonly actorUserId: string; readonly at: string }):
    Promise<{ readonly replaced: boolean; readonly blockedByReservation: boolean }> {
    const current = await this.client.query(`SELECT id, precio_centavos, cantidad_fisica, cantidad_comprometida, unidades_por_envase
      FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2 FOR UPDATE`,
    [this.pharmacyId, medicationId]);
    if (current.rows.length !== 1) return { replaced: false, blockedByReservation: false };
    const row = current.rows[0];
    const physical = Number(row.cantidad_fisica);
    const committed = Number(row.cantidad_comprometida);
    const priceCents = Number(row.precio_centavos);
    const packUnits = Number(row.unidades_por_envase ?? 1);
    if (physical <= 0) return { replaced: false, blockedByReservation: false };
    if (committed > 0) return { replaced: false, blockedByReservation: true };
    const updated = await this.client.query(`UPDATE f02.inventario SET cantidad_fisica=0,
      ultima_revision_at=$3, version=version+1 WHERE id=$1 AND farmacia_id=$2 RETURNING id`,
    [row.id, this.pharmacyId, input.at]);
    if (updated.rows.length !== 1) throw new Error('Conflicto de inventario');
    await this.client.query(`INSERT INTO f02.movimiento
      (farmacia_id,inventario_id,medicamento_id,cantidad_antes,cantidad_despues,
       precio_antes_centavos,precio_despues_centavos,escala_cantidad,unidades_por_envase,
       motivo,actor_usuario_id,correlacion_id)
      VALUES($1,$2,$3,$4,0,$5,$5,'BASE',$6,$7,$8,$9)`,
    [this.pharmacyId, row.id, medicationId, physical, priceCents, packUnits, input.reason, input.actorUserId, randomUUID()]);
    return { replaced: true, blockedByReservation: false };
  }

  async review(medicationId: string, input: InventoryReview): Promise<InventoryRow> {
    const reference = await this.client.query(`SELECT id,nombre,principio_activo,concentracion,presentacion,
        clasificacion,forma_farmaceutica,laboratorio,marca
      FROM f02.medicamento WHERE id=$1 AND estado='ACTIVO'`, [medicationId]);
    if (reference.rows.length !== 1) throw new Error('Referencia no visible');
    const med = reference.rows[0];
    const forma = String(med.forma_farmaceutica ?? '') as DosageForm | '';
    const presentacion = String(med.presentacion ?? '');
    const settings = await this.getSaleSettings();

    let createdNew = false;
    let current = await this.client.query(`SELECT id,farmacia_id,medicamento_id,precio_centavos,
      unidades_por_envase,unidades_por_fraccion,precio_fraccion_centavos,precio_unidad_centavos,
      cantidad_fisica,cantidad_comprometida,ultima_revision_at,version
      FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2 FOR UPDATE`,
    [this.pharmacyId, medicationId]);
    if (current.rows.length === 0) {
      const inserted = await this.client.query(`INSERT INTO f02.inventario
        (farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,ultima_revision_at)
        VALUES($1,$2,0,0,$3) ON CONFLICT (farmacia_id,medicamento_id) DO NOTHING RETURNING id`,
      [this.pharmacyId, medicationId, input.at]);
      createdNew = inserted.rows.length === 1;
      current = await this.client.query(`SELECT id,farmacia_id,medicamento_id,precio_centavos,
        unidades_por_envase,unidades_por_fraccion,precio_fraccion_centavos,precio_unidad_centavos,
        cantidad_fisica,cantidad_comprometida,ultima_revision_at,version
        FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2 FOR UPDATE`,
      [this.pharmacyId, medicationId]);
      if (!createdNew && current.rows.length !== 1) throw new Error('Conflicto de inventario');
    }
    if (current.rows.length !== 1) throw new Error('Inventario no visible');
    const row = current.rows[0];
    const existingPackUnits = Number(row.unidades_por_envase ?? 1);
    const existingFracUnits = row.unidades_por_fraccion === null || row.unidades_por_fraccion === undefined
      ? null : Number(row.unidades_por_fraccion);
    const existingFracPrice = row.precio_fraccion_centavos === null || row.precio_fraccion_centavos === undefined
      ? null : Number(row.precio_fraccion_centavos);
    const existingUnitPrice = row.precio_unidad_centavos === null || row.precio_unidad_centavos === undefined
      ? null : Number(row.precio_unidad_centavos);

    const evaluated = evaluateFractionalSaleConfig({
      forma,
      presentacion,
      envasePriceCents: input.priceCents,
      explicitPackUnits: input.unidadesPorEnvase !== undefined
        ? input.unidadesPorEnvase
        : (createdNew ? null : existingPackUnits),
      fractionUnits: input.unidadesPorFraccion !== undefined ? input.unidadesPorFraccion : existingFracUnits,
      fractionPriceCents: input.precioFraccionCentavos !== undefined ? input.precioFraccionCentavos : existingFracPrice,
      unitPriceCents: input.precioUnidadCentavos !== undefined ? input.precioUnidadCentavos : existingUnitPrice,
      stockEnvases: input.envasesCompletos ?? 0,
      looseUnits: input.envasesCompletos !== undefined ? (input.unidadesSueltas ?? 0) : 0,
      minUnitPriceCents: settings.precioMinimoUnidadCentavos,
    });

    const effectivePhysicalBase = input.envasesCompletos !== undefined
      ? evaluated.cantidadFisicaBase
      : input.physicalQuantity;
    if (effectivePhysicalBase === null) throw new Error('Revisión de inventario inválida');

    const before: InventoryState = {
      pharmacyId: this.pharmacyId, medicationId,
      physicalQuantity: Number(row.cantidad_fisica), committedQuantity: Number(row.cantidad_comprometida),
      priceCents: Number(row.precio_centavos),
      unidadesPorEnvase: existingPackUnits,
      unidadesPorFraccion: existingFracUnits,
      precioFraccionCentavos: existingFracPrice,
      precioUnidadCentavos: existingUnitPrice,
      lastReviewedAt: (row.ultima_revision_at as Date).toISOString(),
    };
    const result = reviewInventory(before, {
      ...input,
      physicalQuantity: effectivePhysicalBase,
      unidadesPorEnvase: evaluated.unidadesPorEnvase,
      unidadesPorFraccion: evaluated.unidadesPorFraccion,
      precioFraccionCentavos: evaluated.precioFraccionCentavos,
      precioUnidadCentavos: evaluated.precioUnidadCentavos,
    });
    const updated = await this.client.query(`UPDATE f02.inventario
      SET precio_centavos=$3,cantidad_fisica=$4,
          unidades_por_envase=$5,unidades_por_fraccion=$6,
          precio_fraccion_centavos=$7,precio_unidad_centavos=$8,
          ultima_revision_at=$9,version=version+1
      WHERE id=$1 AND farmacia_id=$2
      RETURNING id,farmacia_id,medicamento_id,precio_centavos,
        unidades_por_envase,unidades_por_fraccion,precio_fraccion_centavos,precio_unidad_centavos,
        cantidad_fisica,cantidad_comprometida,ultima_revision_at,version`,
    [
      row.id, this.pharmacyId, result.inventory.priceCents,
      result.inventory.physicalQuantity,
      result.inventory.unidadesPorEnvase ?? 1,
      result.inventory.unidadesPorFraccion ?? null,
      result.inventory.precioFraccionCentavos ?? null,
      result.inventory.precioUnidadCentavos ?? null,
      result.inventory.lastReviewedAt,
    ]);
    if (updated.rows.length !== 1) throw new Error('Conflicto de inventario');
    await this.client.query(`INSERT INTO f02.movimiento
      (farmacia_id,inventario_id,medicamento_id,cantidad_antes,cantidad_despues,
       precio_antes_centavos,precio_despues_centavos,escala_cantidad,unidades_por_envase,
       motivo,actor_usuario_id,correlacion_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,'BASE',$8,$9,$10,$11)`,
    [
      this.pharmacyId, row.id, medicationId, result.movement.beforeQuantity,
      result.movement.afterQuantity, result.movement.beforePriceCents,
      result.movement.afterPriceCents, result.movement.unidadesPorEnvase ?? 1,
      result.movement.reason, input.actorUserId, randomUUID(),
    ]);
    return {
      ...mapRow(updated.rows[0], forma, settings.precioMinimoUnidadCentavos, evaluated.avisos),
    };
  }
}
