import type { VerifiedTenantTransactions } from '../../usuarios/contracts/tenant.js';
import { formatDisplayTitle } from '../contracts/display.js';
import {
  CatalogProposalConflictError, CatalogProposalForbiddenError, CatalogProposalNotVisibleError,
} from '../application/catalog-proposals.js';
import type {
  BatchReviewView, CatalogProposalsPort, CatalogReviewAccessState, DecisionAction, DecisionSummary,
  ExcludedProposalDetail, PharmacyProposalsPage, PharmacyProposalsQuery, ProposalItemView, ProposalState,
  ProposalWarning, ReviewerProposalsPage, ReviewerProposalsQuery, ReviewSampleItem, SampleOutcome,
  SubmitProposalsResult,
} from '../application/catalog-proposals-ports.js';

function mapProposal(row: Record<string, unknown>): ProposalItemView {
  return {
    id: String(row.id),
    loteId: String(row.lote_id),
    farmaciaId: String(row.farmacia_id),
    ...(row.farmacia_nombre !== undefined ? { farmaciaNombre: String(row.farmacia_nombre) } : {}),
    numeroFila: row.numero_fila === null || row.numero_fila === undefined ? null : Number(row.numero_fila),
    codigoArchivo: row.codigo_archivo === null || row.codigo_archivo === undefined ? null : String(row.codigo_archivo),
    nombre: String(row.nombre),
    principioActivo: String(row.principio_activo),
    concentracion: String(row.concentracion),
    presentacion: String(row.presentacion),
    formaFarmaceutica: String(row.forma_farmaceutica ?? ''),
    clasificacion: String(row.clasificacion),
    laboratorio: formatDisplayTitle(String(row.laboratorio ?? '')),
    marca: formatDisplayTitle(String(row.marca ?? '')),
    aviso: row.aviso ? (String(row.aviso) as ProposalWarning) : null,
    medicamentoSugeridoId: row.medicamento_sugerido_id ? String(row.medicamento_sugerido_id) : null,
    estado: String(row.estado) as ProposalState,
    automatica: row.automatica === true,
    medicamentoId: row.medicamento_id ? String(row.medicamento_id) : null,
    motivo: row.motivo ? String(row.motivo) : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    decididoAt: row.decidido_at ? (row.decidido_at instanceof Date ? row.decidido_at.toISOString() : String(row.decidido_at)) : null,
  };
}

function sqlCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
}

export class PgCatalogProposalsRepository implements CatalogProposalsPort {
  constructor(private readonly identity: VerifiedTenantTransactions) {}

  async submit(secret: string, pharmacyId: string, importId: string | null,
    items: readonly Record<string, unknown>[]): Promise<SubmitProposalsResult> {
    return this.identity.runWithClient(secret, async (transaction, client, actorUserId) => {
      try {
        await transaction.useAuthorizedPharmacy(actorUserId, pharmacyId);
      } catch {
        throw new CatalogProposalNotVisibleError('Recurso no visible');
      }
      if (importId) {
        const imp = await client.query(
          `SELECT estado, expires_at FROM f02.importacion WHERE id=$1 AND farmacia_id=$2`,
          [importId, pharmacyId]);
        if (imp.rows.length !== 1) throw new CatalogProposalNotVisibleError('Importación no visible');
        const row = imp.rows[0];
        if (row.estado !== 'VISTA_PREVIA' || new Date(String(row.expires_at)).getTime() <= Date.now()) {
          throw new CatalogProposalConflictError('Vista previa vencida');
        }
      }
      try {
        const result = await client.query(
          `SELECT lote_id, propuestas, vinculadas, omitidas, excluidas, detalle
           FROM f02.submit_catalog_proposals($1, $2, $3::jsonb)`,
          [pharmacyId, importId, JSON.stringify(items)]);
        const row = result.rows[0];
        return {
          loteId: String(row.lote_id),
          propuestas: Number(row.propuestas),
          vinculadas: Number(row.vinculadas),
          omitidas: Number(row.omitidas),
          excluidas: Number(row.excluidas),
          detalle: (Array.isArray(row.detalle) ? row.detalle : []) as ExcludedProposalDetail[],
        };
      } catch (error) {
        const code = sqlCode(error);
        if (code === '42501') throw new CatalogProposalNotVisibleError('Recurso no visible');
        if (code === '22023') throw new CatalogProposalConflictError(error instanceof Error ? error.message : 'Lote inválido');
        throw error;
      }
    });
  }

  async listForPharmacy(secret: string, pharmacyId: string, query: PharmacyProposalsQuery): Promise<PharmacyProposalsPage> {
    return this.identity.runWithClient(secret, async (transaction, client, actorUserId) => {
      try {
        await transaction.useAuthorizedPharmacy(actorUserId, pharmacyId);
      } catch {
        throw new CatalogProposalNotVisibleError('Recurso no visible');
      }
      const allowed = await client.query(
        `SELECT (f02.can_inventory_action($1,'inventory.import.preview')
           OR f02.can_inventory_action($1,'inventory.import.confirm')) AS ok`, [pharmacyId]);
      if (allowed.rows[0]?.ok !== true) throw new CatalogProposalNotVisibleError('Recurso no visible');

      const params: unknown[] = [pharmacyId];
      const filters: string[] = ['farmacia_id=$1'];
      if (query.estado) { params.push(query.estado); filters.push(`estado=$${params.length}`); }
      if (query.loteId) { params.push(query.loteId); filters.push(`lote_id=$${params.length}`); }
      if (query.q && query.q.trim()) {
        const escaped = query.q.trim().toLocaleLowerCase('es-PE').replace(/[\\%_]/g, '\\$&');
        params.push(`%${escaped}%`);
        const p = `$${params.length}`;
        filters.push(`(nombre ILIKE ${p} ESCAPE '\\' OR principio_activo ILIKE ${p} ESCAPE '\\' OR laboratorio ILIKE ${p} ESCAPE '\\' OR marca ILIKE ${p} ESCAPE '\\')`);
      }
      const where = filters.join(' AND ');
      const offset = (query.pagina - 1) * query.tamano;
      const rowsRes = await client.query(
        `SELECT id,lote_id,farmacia_id,numero_fila,codigo_archivo,nombre,principio_activo,concentracion,
          presentacion,forma_farmaceutica,clasificacion,laboratorio,marca,aviso,medicamento_sugerido_id,
          estado,automatica,medicamento_id,motivo,created_at,decidido_at
         FROM f02.propuesta_producto WHERE ${where}
         ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, query.tamano, offset]);
      const countRes = await client.query(
        `SELECT count(*)::int AS total FROM f02.propuesta_producto WHERE ${where}`, params);
      const summaryRes = await client.query(
        `SELECT count(*)::int AS total,
          (count(*) FILTER (WHERE estado='PROPUESTA'))::int AS propuestas,
          (count(*) FILTER (WHERE estado='APROBADA'))::int AS aprobadas,
          (count(*) FILTER (WHERE estado='RECHAZADA'))::int AS rechazadas,
          (count(*) FILTER (WHERE estado='YA_EXISTE'))::int AS ya_existen,
          (count(*) FILTER (WHERE automatica))::int AS automaticas
         FROM f02.propuesta_producto WHERE farmacia_id=$1`, [pharmacyId]);
      const total = Number(countRes.rows[0].total);
      const s = summaryRes.rows[0];
      return {
        propuestas: rowsRes.rows.map(mapProposal),
        paginacion: { pagina: query.pagina, tamano: query.tamano, total, totalPaginas: total === 0 ? 0 : Math.ceil(total / query.tamano) },
        conteos: {
          total: Number(s.total), propuestas: Number(s.propuestas), aprobadas: Number(s.aprobadas),
          rechazadas: Number(s.rechazadas), yaExisten: Number(s.ya_existen), automaticas: Number(s.automaticas),
        },
      };
    });
  }

  async reviewAccess(secret: string): Promise<CatalogReviewAccessState> {
    return this.identity.runWithClient(secret, async (_transaction, client) => {
      const res = await client.query(`SELECT f02.catalog_review_access() AS estado`);
      return String(res.rows[0]?.estado ?? 'SIN_PERMISO') as CatalogReviewAccessState;
    });
  }

  async listForReviewer(secret: string, query: ReviewerProposalsQuery): Promise<ReviewerProposalsPage> {
    return this.identity.runWithClient(secret, async (_transaction, client) => {
      const accessRes = await client.query(`SELECT f02.catalog_review_access() AS estado`);
      const access = String(accessRes.rows[0]?.estado ?? 'SIN_PERMISO') as CatalogReviewAccessState;
      if (access !== 'LISTO') {
        throw new CatalogProposalForbiddenError(
          access === 'FALTA_SEGUNDO_FACTOR'
            ? 'Activa y verifica el segundo factor en Mi perfil → Seguridad para revisar el catálogo.'
            : 'Sin permiso para revisar propuestas de catálogo.',
          access,
        );
      }
      const estado = query.estado ?? 'PROPUESTA';
      const params: unknown[] = [estado];
      const filters: string[] = ['p.estado=$1'];
      if (query.farmaciaId) { params.push(query.farmaciaId); filters.push(`p.farmacia_id=$${params.length}`); }
      if (query.laboratorio !== undefined && query.laboratorio !== '') {
        if (query.laboratorio === '__SIN__') filters.push(`p.laboratorio=''`);
        else { params.push(query.laboratorio.trim().toLocaleLowerCase('es-PE')); filters.push(`p.laboratorio=$${params.length}`); }
      }
      if (query.forma !== undefined && query.forma !== '') {
        if (query.forma === '__SIN__') filters.push(`p.forma_farmaceutica=''`);
        else { params.push(query.forma.trim().toLowerCase()); filters.push(`p.forma_farmaceutica=$${params.length}`); }
      }
      if (query.aviso) {
        if (query.aviso === 'SIN_AVISO') filters.push('p.aviso IS NULL');
        else if (query.aviso === 'CON_AVISO') filters.push('p.aviso IS NOT NULL');
        else { params.push(query.aviso); filters.push(`p.aviso=$${params.length}`); }
      }
      if (query.q && query.q.trim()) {
        const escaped = query.q.trim().toLocaleLowerCase('es-PE').replace(/[\\%_]/g, '\\$&');
        params.push(`%${escaped}%`);
        const p = `$${params.length}`;
        filters.push(`(p.nombre ILIKE ${p} ESCAPE '\\' OR p.principio_activo ILIKE ${p} ESCAPE '\\' OR p.laboratorio ILIKE ${p} ESCAPE '\\' OR p.marca ILIKE ${p} ESCAPE '\\')`);
      }
      const where = filters.join(' AND ');
      const offset = (query.pagina - 1) * query.tamano;
      const rowsRes = await client.query(
        `SELECT p.id,p.lote_id,p.farmacia_id,f.nombre_publico AS farmacia_nombre,p.numero_fila,p.codigo_archivo,
          p.nombre,p.principio_activo,p.concentracion,p.presentacion,p.forma_farmaceutica,p.clasificacion,
          p.laboratorio,p.marca,p.aviso,p.medicamento_sugerido_id,p.estado,p.automatica,p.medicamento_id,
          p.motivo,p.created_at,p.decidido_at
         FROM f02.propuesta_producto p
         JOIN f01.farmacia_referencia f ON f.id=p.farmacia_id
         WHERE ${where}
         ORDER BY p.created_at ASC, p.id ASC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, query.tamano, offset]);
      const countRes = await client.query(
        `SELECT count(*)::int AS total FROM f02.propuesta_producto p WHERE ${where}`, params);
      const selectableRes = await client.query(
        `SELECT p.id FROM f02.propuesta_producto p WHERE ${where} AND p.estado='PROPUESTA' AND p.aviso IS NULL
         ORDER BY p.created_at ASC, p.id ASC LIMIT 1000`, params);
      const globalCounts = await client.query(
        `SELECT
          (count(*) FILTER (WHERE estado='PROPUESTA'))::int AS pendientes,
          (count(*) FILTER (WHERE estado<>'PROPUESTA' AND decidido_at >= date_trunc('day', now())))::int AS decididas_hoy
         FROM f02.propuesta_producto`);
      const byPharmacy = await client.query(
        `SELECT p.farmacia_id, f.nombre_publico AS nombre, count(*)::int AS pendientes
         FROM f02.propuesta_producto p JOIN f01.farmacia_referencia f ON f.id=p.farmacia_id
         WHERE p.estado='PROPUESTA' GROUP BY p.farmacia_id, f.nombre_publico ORDER BY pendientes DESC, f.nombre_publico`);
      const labsRes = await client.query(
        `SELECT DISTINCT laboratorio FROM f02.propuesta_producto WHERE estado='PROPUESTA' AND laboratorio<>'' ORDER BY 1 LIMIT 200`);
      const formsRes = await client.query(
        `SELECT DISTINCT forma_farmaceutica FROM f02.propuesta_producto WHERE estado='PROPUESTA' AND forma_farmaceutica<>'' ORDER BY 1`);

      const total = Number(countRes.rows[0].total);
      const pendientes = Number(globalCounts.rows[0].pendientes);
      return {
        propuestas: rowsRes.rows.map(mapProposal),
        paginacion: { pagina: query.pagina, tamano: query.tamano, total, totalPaginas: total === 0 ? 0 : Math.ceil(total / query.tamano) },
        conteos: {
          pendientes,
          decididasHoy: Number(globalCounts.rows[0].decididas_hoy),
          quedan: pendientes,
          porFarmacia: byPharmacy.rows.map(r => ({ farmaciaId: String(r.farmacia_id), nombre: String(r.nombre), pendientes: Number(r.pendientes) })),
          laboratorios: labsRes.rows.map(r => formatDisplayTitle(String(r.laboratorio))),
          formas: formsRes.rows.map(r => String(r.forma_farmaceutica)),
        },
        seleccionablesIds: selectableRes.rows.map(r => String(r.id)),
      };
    });
  }

  async startReview(secret: string, proposalIds: readonly string[]): Promise<BatchReviewView> {
    return this.identity.runWithClient(secret, async (_transaction, client) => {
      try {
        const revRes = await client.query(`SELECT f02.start_catalog_review($1::uuid[]) AS id`, [proposalIds]);
        const revisionId = String(revRes.rows[0].id);
        const lotRes = await client.query(`SELECT expires_at, cardinality(propuestas) AS total FROM f02.revision_lote WHERE id=$1`, [revisionId]);
        const sampleRes = await client.query(
          `SELECT m.resultado, m.marcada_at, p.id, p.lote_id, p.farmacia_id, f.nombre_publico AS farmacia_nombre,
            p.numero_fila, p.codigo_archivo, p.nombre, p.principio_activo, p.concentracion, p.presentacion,
            p.forma_farmaceutica, p.clasificacion, p.laboratorio, p.marca, p.aviso, p.medicamento_sugerido_id,
            p.estado, p.automatica, p.medicamento_id, p.motivo, p.created_at, p.decidido_at
           FROM f02.revision_muestra m
           JOIN f02.propuesta_producto p ON p.id=m.propuesta_id
           JOIN f01.farmacia_referencia f ON f.id=p.farmacia_id
           WHERE m.revision_lote_id=$1 ORDER BY p.nombre, p.laboratorio, p.id`, [revisionId]);
        return {
          revisionId,
          total: Number(lotRes.rows[0].total),
          expiresAt: (lotRes.rows[0].expires_at as Date).toISOString(),
          muestra: sampleRes.rows.map((r): ReviewSampleItem => ({
            ...mapProposal(r),
            resultado: String(r.resultado) as SampleOutcome,
            marcadaAt: r.marcada_at ? (r.marcada_at as Date).toISOString() : null,
          })),
        };
      } catch (error) {
        const code = sqlCode(error);
        if (code === '42501') throw new CatalogProposalForbiddenError('Sin permiso para abrir revisión');
        if (code === '22023') throw new CatalogProposalConflictError(error instanceof Error ? error.message : 'Selección no válida');
        throw error;
      }
    });
  }

  async markSample(secret: string, reviewId: string, proposalId: string, outcome: 'CORRECTA' | 'INCORRECTA'): Promise<void> {
    return this.identity.runWithClient(secret, async (_transaction, client) => {
      try {
        await client.query(`SELECT f02.mark_catalog_sample($1, $2, $3)`, [reviewId, proposalId, outcome]);
      } catch (error) {
        const code = sqlCode(error);
        if (code === '42501') throw new CatalogProposalForbiddenError('Sin permiso para marcar muestra');
        if (code === '22023') throw new CatalogProposalConflictError(error instanceof Error ? error.message : 'Revisión vencida o muestra no visible');
        throw error;
      }
    });
  }

  async decide(secret: string, input: {
    readonly proposalIds: readonly string[];
    readonly action: DecisionAction;
    readonly reason: string | null;
    readonly medicationId: string | null;
    readonly reviewId: string | null;
  }): Promise<DecisionSummary> {
    return this.identity.runWithClient(secret, async (_transaction, client) => {
      try {
        const res = await client.query(
          `SELECT aprobadas, rechazadas, vinculadas, automaticas
           FROM f02.decide_catalog_proposals($1::uuid[], $2, $3, $4, $5)`,
          [input.proposalIds, input.action, input.reason, input.medicationId, input.reviewId]);
        const row = res.rows[0];
        return {
          aprobadas: Number(row.aprobadas),
          rechazadas: Number(row.rechazadas),
          vinculadas: Number(row.vinculadas),
          automaticas: Number(row.automaticas),
        };
      } catch (error) {
        const code = sqlCode(error);
        if (code === '42501') throw new CatalogProposalForbiddenError('Sin permiso para decidir propuestas');
        if (code === '22023') throw new CatalogProposalConflictError(error instanceof Error ? error.message : 'No se pudo aplicar la decisión');
        throw error;
      }
    });
  }
}
