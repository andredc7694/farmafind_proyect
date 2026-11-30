import type { SqlClient, VerifiedTenantTransactions } from '../../usuarios/contracts/tenant.js';
import type {
  OwnerPharmacyStatus,
  PharmacyStatusAuditItem,
  PharmacySuspensionRepository,
  PlatformPharmacyItem,
  ReactivatePharmacyResult,
  SuspendPharmacyResult,
} from '../application/manage-pharmacy-suspension.js';

function mapAuditRow(row: Record<string, unknown>): PharmacyStatusAuditItem {
  return {
    id: String(row.id),
    farmaciaId: String(row.farmacia_id),
    accion: String(row.accion) as 'SUSPENDER' | 'REACTIVAR',
    estadoAnterior: String(row.estado_anterior) as 'ACTIVA' | 'INACTIVA',
    estadoNuevo: String(row.estado_nuevo) as 'ACTIVA' | 'INACTIVA',
    motivo: String(row.motivo),
    reservasCanceladas: Number(row.reservas_canceladas),
    ocurridoEn: row.ocurrido_en instanceof Date ? row.ocurrido_en.toISOString() : String(row.ocurrido_en),
  };
}

export class PgPharmacySuspensionRepository implements PharmacySuspensionRepository {
  constructor(private readonly transactions: VerifiedTenantTransactions) {}

  async listForPlatform(secret: string): Promise<readonly PlatformPharmacyItem[]> {
    return this.transactions.runWithClient(secret, async (_tx, client: SqlClient) => {
      const access = (await client.query(`
        SELECT
          f025.can_manage_pharmacy_status('00000000-0000-4000-8000-000000000000'::uuid, 'F025_PHARMACY_SUSPEND') AS can_suspend,
          f025.can_manage_pharmacy_status('00000000-0000-4000-8000-000000000000'::uuid, 'F025_PHARMACY_REACTIVATE') AS can_reactivate
      `)).rows[0];
      if (!access?.can_suspend && !access?.can_reactivate) {
        throw new Error('No autorizado');
      }
      const rows = (await client.query(`
        SELECT
          f.id,
          f.nombre_publico,
          f.estado,
          f025.can_manage_pharmacy_status(f.id, 'F025_PHARMACY_SUSPEND') AS can_suspend,
          f025.can_manage_pharmacy_status(f.id, 'F025_PHARMACY_REACTIVATE') AS can_reactivate
        FROM f01.farmacia_referencia f
        WHERE f025.can_manage_pharmacy_status(f.id, 'F025_PHARMACY_SUSPEND')
           OR f025.can_manage_pharmacy_status(f.id, 'F025_PHARMACY_REACTIVATE')
        ORDER BY f.nombre_publico ASC, f.id ASC
        LIMIT 100
      `)).rows;
      return rows.map((row: Record<string, unknown>) => ({
        id: String(row.id),
        nombrePublico: String(row.nombre_publico),
        estado: String(row.estado) as 'ACTIVA' | 'INACTIVA',
        canSuspend: Boolean(row.can_suspend),
        canReactivate: Boolean(row.can_reactivate),
      }));
    });
  }

  async suspend(
    secret: string,
    pharmacyId: string,
    reason: string,
    correlationId: string
  ): Promise<SuspendPharmacyResult> {
    return this.transactions.runWithClient(secret, async (_tx, client: SqlClient) => {
      const row = (await client.query(
        'SELECT auditoria_id, estado_nuevo, reservas_canceladas FROM f025.suspend_pharmacy($1, $2, $3)',
        [pharmacyId, reason, correlationId]
      )).rows[0];
      if (!row) throw new Error('No autorizado');
      return {
        auditoriaId: String(row.auditoria_id),
        estadoNuevo: String(row.estado_nuevo) as 'INACTIVA',
        reservasCanceladas: Number(row.reservas_canceladas),
      };
    });
  }

  async reactivate(
    secret: string,
    pharmacyId: string,
    reason: string,
    correlationId: string
  ): Promise<ReactivatePharmacyResult> {
    return this.transactions.runWithClient(secret, async (_tx, client: SqlClient) => {
      const row = (await client.query(
        'SELECT auditoria_id, estado_nuevo FROM f025.reactivate_pharmacy($1, $2, $3)',
        [pharmacyId, reason, correlationId]
      )).rows[0];
      if (!row) throw new Error('No autorizado');
      return {
        auditoriaId: String(row.auditoria_id),
        estadoNuevo: String(row.estado_nuevo) as 'ACTIVA',
      };
    });
  }

  async historyForPlatform(secret: string, pharmacyId: string): Promise<readonly PharmacyStatusAuditItem[]> {
    return this.transactions.runWithClient(secret, async (_tx, client: SqlClient) => {
      const allowed = (await client.query(
        `SELECT (f025.can_manage_pharmacy_status($1, 'F025_PHARMACY_SUSPEND')
          OR f025.can_manage_pharmacy_status($1, 'F025_PHARMACY_REACTIVATE')) AS ok`,
        [pharmacyId]
      )).rows[0];
      if (!allowed?.ok) throw new Error('No autorizado');
      const rows = (await client.query(
        `SELECT id, farmacia_id, accion, estado_anterior, estado_nuevo, motivo, reservas_canceladas, ocurrido_en
         FROM f025.farmacia_estado_auditoria
         WHERE farmacia_id = $1
         ORDER BY ocurrido_en DESC, id DESC
         LIMIT 50`,
        [pharmacyId]
      )).rows;
      return rows.map(mapAuditRow);
    });
  }

  async ownerStatus(secret: string, pharmacyId: string): Promise<OwnerPharmacyStatus | null> {
    return this.transactions.runWithClient(secret, async (_tx, client: SqlClient) => {
      const own = (await client.query(
        `SELECT f.id, f.nombre_publico, f.estado
         FROM f01.usuario_farmacia m
         JOIN f01.farmacia_referencia f ON f.id = m.farmacia_id
         WHERE m.farmacia_id = $1 AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'
         LIMIT 1`,
        [pharmacyId]
      )).rows[0];
      if (!own) return null;
      const rows = (await client.query(
        `SELECT id, farmacia_id, accion, estado_anterior, estado_nuevo, motivo, reservas_canceladas, ocurrido_en
         FROM f025.farmacia_estado_auditoria
         WHERE farmacia_id = $1
         ORDER BY ocurrido_en DESC, id DESC
         LIMIT 50`,
        [pharmacyId]
      )).rows;
      return {
        farmaciaId: String(own.id),
        nombrePublico: String(own.nombre_publico),
        estado: String(own.estado) as 'ACTIVA' | 'INACTIVA',
        historial: rows.map(mapAuditRow),
      };
    });
  }

  async listOwnerSuspended(secret: string): Promise<readonly OwnerPharmacyStatus[]> {
    return this.transactions.runWithClient(secret, async (_tx, client: SqlClient) => {
      const pharmacies = (await client.query(
        `SELECT f.id, f.nombre_publico, f.estado
         FROM f01.usuario_farmacia m
         JOIN f01.farmacia_referencia f ON f.id = m.farmacia_id
         WHERE m.rol = 'DUENO' AND m.estado = 'ACTIVA' AND f.estado = 'INACTIVA'
         ORDER BY f.nombre_publico ASC, f.id ASC
         LIMIT 20`
      )).rows;
      const result: OwnerPharmacyStatus[] = [];
      for (const ph of pharmacies) {
        const rows = (await client.query(
          `SELECT id, farmacia_id, accion, estado_anterior, estado_nuevo, motivo, reservas_canceladas, ocurrido_en
           FROM f025.farmacia_estado_auditoria
           WHERE farmacia_id = $1
           ORDER BY ocurrido_en DESC, id DESC
           LIMIT 50`,
          [ph.id]
        )).rows;
        result.push({
          farmaciaId: String(ph.id),
          nombrePublico: String(ph.nombre_publico),
          estado: 'INACTIVA',
          historial: rows.map(mapAuditRow),
        });
      }
      return result;
    });
  }
}
