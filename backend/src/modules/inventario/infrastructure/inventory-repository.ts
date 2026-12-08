import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../../usuarios/contracts/tenant.js';
import { formatDisplayTitle } from '../../medicamentos/contracts/display.js';
import { reviewInventory, type InventoryReview, type InventoryState } from '../domain/inventario.js';
import type { InventoryRow, InventoryListRow, LegacyReplacementCandidate } from '../application/ports.js';

function mapRow(row: Record<string, unknown>): InventoryRow {
  return { id: String(row.id), farmaciaId: String(row.farmacia_id),
    medicamentoId: String(row.medicamento_id), precioReferencial: Number(row.precio_centavos) / 100,
    cantidadFisica: Number(row.cantidad_fisica), cantidadComprometida: Number(row.cantidad_comprometida),
    ultimaRevision: (row.ultima_revision_at as Date).toISOString(), version: Number(row.version) };
}

export class PgInventoryRepository {
  constructor(private readonly client: SqlClient, private readonly pharmacyId: string) {}

  async summary(): Promise<{ products: number; withoutStock: number }> {
    const result = await this.client.query(`SELECT count(*)::int AS products,
      (count(*) FILTER (WHERE cantidad_fisica - cantidad_comprometida <= 0))::int AS sin_stock
      FROM f02.inventario WHERE farmacia_id=$1`, [this.pharmacyId]);
    return { products: Number(result.rows[0].products), withoutStock: Number(result.rows[0].sin_stock) };
  }

  /** El catálogo es compartido y de solo lectura; la unión solo agrega el nombre y atributos de cada producto propio. */
  async list(): Promise<readonly InventoryListRow[]> {
    const result = await this.client.query(`SELECT i.id,i.farmacia_id,i.medicamento_id,i.precio_centavos,
      i.cantidad_fisica,i.cantidad_comprometida,i.ultima_revision_at,i.version,
      m.nombre,m.principio_activo,m.concentracion,m.presentacion,m.clasificacion,m.forma_farmaceutica,m.laboratorio,m.marca
      FROM f02.inventario i JOIN f02.medicamento m ON m.id=i.medicamento_id
      WHERE i.farmacia_id=$1 ORDER BY m.nombre,m.concentracion,m.presentacion,m.laboratorio,m.marca,i.id LIMIT 5000`, [this.pharmacyId]);
    return result.rows.map(row => ({
      ...mapRow(row),
      nombre: String(row.nombre),
      ...(row.principio_activo !== undefined ? {
        principioActivo: row.principio_activo === null ? null : String(row.principio_activo),
        porCompletar: row.principio_activo === null,
      } : {}),
      concentracion: String(row.concentracion),
      presentacion: String(row.presentacion),
      clasificacion: String(row.clasificacion),
      formaFarmaceutica: String(row.forma_farmaceutica ?? ''),
      laboratorio: formatDisplayTitle(String(row.laboratorio ?? '')),
      marca: formatDisplayTitle(String(row.marca ?? '')),
    }));
  }

  async movements(): Promise<readonly Record<string, unknown>[]> {
    const result = await this.client.query(`SELECT v.id,v.inventario_id,v.medicamento_id,v.cantidad_antes,
      v.cantidad_despues,v.precio_antes_centavos,v.precio_despues_centavos,v.motivo,v.occurred_at,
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
    const current = await this.client.query(`SELECT id, precio_centavos, cantidad_fisica, cantidad_comprometida
      FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2 FOR UPDATE`,
    [this.pharmacyId, medicationId]);
    if (current.rows.length !== 1) return { replaced: false, blockedByReservation: false };
    const row = current.rows[0];
    const physical = Number(row.cantidad_fisica);
    const committed = Number(row.cantidad_comprometida);
    const priceCents = Number(row.precio_centavos);
    if (physical <= 0) return { replaced: false, blockedByReservation: false };
    if (committed > 0) return { replaced: false, blockedByReservation: true };
    const updated = await this.client.query(`UPDATE f02.inventario SET cantidad_fisica=0,
      ultima_revision_at=$3, version=version+1 WHERE id=$1 AND farmacia_id=$2 RETURNING id`,
    [row.id, this.pharmacyId, input.at]);
    if (updated.rows.length !== 1) throw new Error('Conflicto de inventario');
    await this.client.query(`INSERT INTO f02.movimiento
      (farmacia_id,inventario_id,medicamento_id,cantidad_antes,cantidad_despues,
       precio_antes_centavos,precio_despues_centavos,motivo,actor_usuario_id,correlacion_id)
      VALUES($1,$2,$3,$4,0,$5,$5,$6,$7,$8)`,
    [this.pharmacyId, row.id, medicationId, physical, priceCents, input.reason, input.actorUserId, randomUUID()]);
    return { replaced: true, blockedByReservation: false };
  }

  async review(medicationId: string, input: InventoryReview): Promise<InventoryRow> {
    const reference = await this.client.query(`SELECT id FROM f02.medicamento
      WHERE id=$1 AND estado='ACTIVO'`, [medicationId]);
    if (reference.rows.length !== 1) throw new Error('Referencia no visible');
    let current = await this.client.query(`SELECT id,farmacia_id,medicamento_id,precio_centavos,
      cantidad_fisica,cantidad_comprometida,ultima_revision_at,version
      FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2 FOR UPDATE`,
    [this.pharmacyId, medicationId]);
    if (current.rows.length === 0) {
      const inserted = await this.client.query(`INSERT INTO f02.inventario
        (farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,ultima_revision_at)
        VALUES($1,$2,0,0,$3) ON CONFLICT (farmacia_id,medicamento_id) DO NOTHING RETURNING id`,
      [this.pharmacyId, medicationId, input.at]);
      current = await this.client.query(`SELECT id,farmacia_id,medicamento_id,precio_centavos,
        cantidad_fisica,cantidad_comprometida,ultima_revision_at,version
        FROM f02.inventario WHERE farmacia_id=$1 AND medicamento_id=$2 FOR UPDATE`,
      [this.pharmacyId, medicationId]);
      if (inserted.rows.length === 0 && current.rows.length !== 1) throw new Error('Conflicto de inventario');
    }
    if (current.rows.length !== 1) throw new Error('Inventario no visible');
    const row = current.rows[0];
    const before: InventoryState = {
      pharmacyId: this.pharmacyId, medicationId,
      physicalQuantity: Number(row.cantidad_fisica), committedQuantity: Number(row.cantidad_comprometida),
      priceCents: Number(row.precio_centavos), lastReviewedAt: (row.ultima_revision_at as Date).toISOString(),
    };
    const result = reviewInventory(before, input);
    const updated = await this.client.query(`UPDATE f02.inventario SET precio_centavos=$3,cantidad_fisica=$4,
      ultima_revision_at=$5,version=version+1 WHERE id=$1 AND farmacia_id=$2
      RETURNING id,farmacia_id,medicamento_id,precio_centavos,cantidad_fisica,
        cantidad_comprometida,ultima_revision_at,version`,
    [row.id, this.pharmacyId, result.inventory.priceCents,
      result.inventory.physicalQuantity, result.inventory.lastReviewedAt]);
    if (updated.rows.length !== 1) throw new Error('Conflicto de inventario');
    await this.client.query(`INSERT INTO f02.movimiento
      (farmacia_id,inventario_id,medicamento_id,cantidad_antes,cantidad_despues,
       precio_antes_centavos,precio_despues_centavos,motivo,actor_usuario_id,correlacion_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [this.pharmacyId,row.id,medicationId,result.movement.beforeQuantity,
      result.movement.afterQuantity,result.movement.beforePriceCents,
      result.movement.afterPriceCents,result.movement.reason,input.actorUserId,randomUUID()]);
    return mapRow(updated.rows[0]);
  }
}
