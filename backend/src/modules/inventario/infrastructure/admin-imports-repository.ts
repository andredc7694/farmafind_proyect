import type { VerifiedTenantTransactions } from '../../usuarios/contracts/tenant.js';
import { formatDisplayTitle } from '../../medicamentos/contracts/display.js';
import {
  AdminCatalogForbiddenError,
  AdminCatalogInputError,
  AdminCatalogNotFoundError,
  type AdminCatalogAccessState,
  type AdminImportedNewProduct,
  type AdminImportsPage,
  type AdminImportsRepositoryPort,
  type DeactivateCatalogProductResult,
} from '../application/admin-catalog-imports.js';

function sqlCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
}

function mapProduct(raw: Record<string, unknown>): AdminImportedNewProduct {
  return {
    id: String(raw.id),
    nombre: String(raw.nombre ?? ''),
    principioActivo: raw.principioActivo === null || raw.principioActivo === undefined
      ? null : String(raw.principioActivo),
    concentracion: String(raw.concentracion ?? ''),
    presentacion: String(raw.presentacion ?? ''),
    formaFarmaceutica: String(raw.formaFarmaceutica ?? ''),
    clasificacion: String(raw.clasificacion ?? ''),
    laboratorio: formatDisplayTitle(String(raw.laboratorio ?? '')),
    marca: formatDisplayTitle(String(raw.marca ?? '')),
    estado: String(raw.estado) === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO',
    porCompletar: raw.porCompletar === true,
  };
}

export class PgAdminImportsRepository implements AdminImportsRepositoryPort {
  constructor(private readonly identity: VerifiedTenantTransactions) {}

  private async ensureReviewerAccess(
    client: { query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }> }
  ): Promise<void> {
    const accessRes = await client.query('SELECT f02.catalog_review_access() AS estado');
    const access = String(accessRes.rows[0]?.estado ?? 'SIN_PERMISO') as AdminCatalogAccessState;
    if (access !== 'LISTO') {
      throw new AdminCatalogForbiddenError(
        access === 'FALTA_SEGUNDO_FACTOR'
          ? 'Activa y verifica el segundo factor en Mi perfil → Seguridad para administrar el catálogo.'
          : 'Sin permiso para consultar o administrar el catálogo.',
        access
      );
    }
  }

  async listImports(
    sessionSecret: string,
    query: { readonly pagina: number; readonly tamano: number; readonly farmaciaId?: string }
  ): Promise<AdminImportsPage> {
    return this.identity.runWithClient(sessionSecret, async (_transaction, client) => {
      await this.ensureReviewerAccess(client);
      const offset = (query.pagina - 1) * query.tamano;
      try {
        const res = await client.query(
          `SELECT importacion_id, farmacia_id, farmacia_nombre, usuario_id, usuario_etiqueta,
                  modo, estado, created_at, confirmed_at,
                  agregados_count, actualizados_count, sin_cambios_count,
                  excluidas_count, conflictos_reserva_count, nuevos_catalogo_count,
                  productos_nuevos
           FROM f02.list_admin_imports($1, $2, $3)`,
          [query.tamano, offset, query.farmaciaId ?? null]
        );
        return {
          pagina: query.pagina,
          tamano: query.tamano,
          items: res.rows.map(row => {
            const rawDate = row.confirmed_at ?? row.created_at;
            const fecha = rawDate instanceof Date ? rawDate.toISOString() : String(rawDate);
            const rawProducts = Array.isArray(row.productos_nuevos) ? row.productos_nuevos : [];
            return {
              importacionId: String(row.importacion_id),
              farmaciaId: String(row.farmacia_id),
              farmaciaNombre: String(row.farmacia_nombre),
              usuarioId: String(row.usuario_id),
              usuarioEtiqueta: String(row.usuario_etiqueta),
              modo: String(row.modo) === 'DIRECTA' ? 'DIRECTA' : 'CONCILIACION',
              estado: String(row.estado),
              fecha,
              agregados: Number(row.agregados_count),
              actualizados: Number(row.actualizados_count),
              sinCambios: Number(row.sin_cambios_count),
              excluidas: Number(row.excluidas_count),
              conflictosReserva: Number(row.conflictos_reserva_count),
              nuevosCatalogo: Number(row.nuevos_catalogo_count),
              productosNuevos: rawProducts.map(item => mapProduct(item as Record<string, unknown>)),
            };
          }),
        };
      } catch (error) {
        const code = sqlCode(error);
        if (code === '42501') {
          throw new AdminCatalogForbiddenError('Sin permiso para consultar importaciones.', 'SIN_PERMISO');
        }
        if (code === '22023') {
          throw new AdminCatalogInputError(error instanceof Error ? error.message : 'Consulta inválida');
        }
        throw error;
      }
    });
  }

  async deactivateProduct(
    sessionSecret: string,
    medicationId: string,
    reason: string,
    correlationId: string
  ): Promise<DeactivateCatalogProductResult> {
    return this.identity.runWithClient(sessionSecret, async (_transaction, client) => {
      await this.ensureReviewerAccess(client);
      try {
        const res = await client.query(
          `SELECT medicamento_id, estado, ya_desactivado, desactivado_at
           FROM f02.deactivate_catalog_product($1, $2, $3)`,
          [medicationId, reason, correlationId]
        );
        const row = res.rows[0];
        return {
          medicamentoId: String(row.medicamento_id),
          estado: 'INACTIVO',
          yaDesactivado: row.ya_desactivado === true,
          desactivadoAt: row.desactivado_at instanceof Date
            ? row.desactivado_at.toISOString()
            : String(row.desactivado_at),
        };
      } catch (error) {
        const code = sqlCode(error);
        if (code === '42501') {
          throw new AdminCatalogForbiddenError('Sin permiso para desactivar productos del catálogo.', 'SIN_PERMISO');
        }
        if (code === '22023') {
          const msg = error instanceof Error ? error.message : '';
          if (/no encontrado/i.test(msg)) {
            throw new AdminCatalogNotFoundError('Producto no encontrado');
          }
          throw new AdminCatalogInputError(msg || 'Datos inválidos para desactivar producto');
        }
        throw error;
      }
    });
  }
}
