import { Router, json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { authHttpSecurity, readSessionCookie, sendIdentityError, type AuthHttpOptions } from '../../usuarios/contracts/http-security.js';
import {
  CatalogProposalConflictError, CatalogProposalForbiddenError, CatalogProposalInputError,
  CatalogProposalNotVisibleError, type ManageCatalogProposals,
} from '../application/catalog-proposals.js';
import type { DecisionAction, ProposalState, SubmitProposalItem } from '../application/catalog-proposals-ports.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES: readonly ProposalState[] = ['PROPUESTA', 'APROBADA', 'RECHAZADA', 'YA_EXISTE'];
const ACTIONS: readonly DecisionAction[] = ['APROBAR', 'RECHAZAR', 'VINCULAR'];
const AVISO_FILTERS = ['SIN_AVISO', 'CON_AVISO', 'SIN_LABORATORIO', 'SIN_FORMA', 'POSIBLE_DUPLICADO'];

function positiveInt(raw: unknown, fallback: number, max: number): number | null {
  if (raw === undefined || raw === '') return fallback;
  if (typeof raw !== 'string' || !/^[1-9]\d{0,5}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= max ? n : null;
}

function sendError(response: Response, error: unknown): void {
  if (error instanceof CatalogProposalInputError) {
    sendIdentityError(response, 400, 'BAD_REQUEST', error.message);
  } else if (error instanceof CatalogProposalForbiddenError) {
    response.status(403).json({ code: error.access === 'FALTA_SEGUNDO_FACTOR' ? 'MFA_REQUIRED' : 'FORBIDDEN',
      message: error.message, acceso: error.access });
  } else if (error instanceof CatalogProposalConflictError) {
    sendIdentityError(response, 409, 'CONFLICT', error.message);
  } else if (error instanceof CatalogProposalNotVisibleError) {
    sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible');
  } else {
    sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible');
  }
}

export function createCatalogProposalsRouter(useCases: ManageCatalogProposals, options: AuthHttpOptions): Router {
  const router = Router();
  const security = authHttpSecurity(options);
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  const parseJson = (limit: string) => [
    json({ limit }),
    (_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      sendIdentityError(res, 400, 'BAD_REQUEST', 'Cuerpo JSON no válido');
    },
  ];

  // 1) GET /farmacias/:farmaciaId/catalogo/propuestas
  router.get('/farmacias/:farmaciaId/catalogo/propuestas', async (req: Request, res: Response) => {
    const secret = readSessionCookie(req, options);
    if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
    const farmaciaId = String(req.params.farmaciaId ?? '');
    if (!UUID.test(farmaciaId)) { sendIdentityError(res, 404, 'NOT_VISIBLE', 'Recurso no visible'); return; }
    const pagina = positiveInt(req.query.pagina, 1, 10000);
    const tamano = positiveInt(req.query.tamano, 50, 100);
    const estado = req.query.estado ? String(req.query.estado) : undefined;
    const loteId = req.query.lote ? String(req.query.lote) : undefined;
    const q = req.query.q ? String(req.query.q) : undefined;
    if (pagina === null || tamano === null ||
        (estado && !STATES.includes(estado as ProposalState)) ||
        (loteId && !UUID.test(loteId)) || (q && q.length > 120)) {
      sendIdentityError(res, 400, 'BAD_REQUEST', 'Parámetros de consulta no válidos'); return;
    }
    try {
      res.status(200).json(await useCases.listForPharmacy(secret, farmaciaId, {
        estado: estado as ProposalState | undefined, loteId, q, pagina, tamano,
      }));
    } catch (error) { sendError(res, error); }
  });

  // 2) POST /farmacias/:farmaciaId/catalogo/propuestas
  router.post('/farmacias/:farmaciaId/catalogo/propuestas', security.requireCsrf, ...parseJson('1mb'),
    async (req: Request, res: Response) => {
      const secret = readSessionCookie(req, options);
      if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
      const farmaciaId = String(req.params.farmaciaId ?? '');
      if (!UUID.test(farmaciaId)) { sendIdentityError(res, 404, 'NOT_VISIBLE', 'Recurso no visible'); return; }
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object' || Array.isArray(body) || !Array.isArray(body.items) ||
          body.items.length < 1 || body.items.length > 1000) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'El lote debe incluir entre 1 y 1000 propuestas.'); return;
      }
      const importacionId = body.importacionId === undefined || body.importacionId === null || body.importacionId === ''
        ? null : String(body.importacionId);
      if (importacionId !== null && !UUID.test(importacionId)) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'Identificador de importación no válido.'); return;
      }
      try {
        res.status(201).json(await useCases.submit(secret, farmaciaId, importacionId, body.items as SubmitProposalItem[]));
      } catch (error) { sendError(res, error); }
    });

  // 3) GET /plataforma/catalogo/acceso (T024, D-15 A)
  router.get('/plataforma/catalogo/acceso', async (req: Request, res: Response) => {
    const secret = readSessionCookie(req, options);
    if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
    try {
      res.status(200).json({ estado: await useCases.reviewAccess(secret) });
    } catch {
      sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida');
    }
  });

  // 4) GET /plataforma/catalogo/propuestas
  router.get('/plataforma/catalogo/propuestas', async (req: Request, res: Response) => {
    const secret = readSessionCookie(req, options);
    if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
    const pagina = positiveInt(req.query.pagina, 1, 10000);
    const tamano = positiveInt(req.query.tamano, 50, 100);
    const farmaciaId = req.query.farmaciaId ? String(req.query.farmaciaId) : undefined;
    const laboratorio = req.query.laboratorio ? String(req.query.laboratorio) : undefined;
    const forma = req.query.forma ? String(req.query.forma) : undefined;
    const aviso = req.query.aviso ? String(req.query.aviso) : undefined;
    const estado = req.query.estado ? String(req.query.estado) : undefined;
    const q = req.query.q ? String(req.query.q) : undefined;
    if (pagina === null || tamano === null ||
        (farmaciaId && !UUID.test(farmaciaId)) ||
        (aviso && !AVISO_FILTERS.includes(aviso)) ||
        (estado && !STATES.includes(estado as ProposalState)) ||
        (laboratorio && laboratorio.length > 120) || (forma && forma.length > 40) || (q && q.length > 120)) {
      sendIdentityError(res, 400, 'BAD_REQUEST', 'Filtros de revisión no válidos'); return;
    }
    try {
      res.status(200).json(await useCases.listForReviewer(secret, {
        farmaciaId, laboratorio, forma, aviso, q, estado: estado as ProposalState | undefined, pagina, tamano,
      }));
    } catch (error) { sendError(res, error); }
  });

  // 5) POST /plataforma/catalogo/revisiones
  router.post('/plataforma/catalogo/revisiones', security.requireCsrf, ...parseJson('128kb'),
    async (req: Request, res: Response) => {
      const secret = readSessionCookie(req, options);
      if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
      const body = req.body as Record<string, unknown> | undefined;
      const ids = body?.propuestaIds;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 || !ids.every(x => typeof x === 'string' && UUID.test(x))) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'Selección de propuestas no válida'); return;
      }
      try {
        res.status(201).json(await useCases.startReview(secret, ids));
      } catch (error) { sendError(res, error); }
    });

  // 6) PUT /plataforma/catalogo/revisiones/:revisionId/muestra/:propuestaId
  router.put('/plataforma/catalogo/revisiones/:revisionId/muestra/:propuestaId', security.requireCsrf, ...parseJson('4kb'),
    async (req: Request, res: Response) => {
      const secret = readSessionCookie(req, options);
      if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
      const revisionId = String(req.params.revisionId ?? '');
      const propuestaId = String(req.params.propuestaId ?? '');
      const resultado = (req.body as Record<string, unknown> | undefined)?.resultado;
      if (!UUID.test(revisionId) || !UUID.test(propuestaId) || (resultado !== 'CORRECTA' && resultado !== 'INCORRECTA')) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'Valoración de muestra no válida'); return;
      }
      try {
        await useCases.markSample(secret, revisionId, propuestaId, resultado);
        res.status(204).end();
      } catch (error) { sendError(res, error); }
    });

  // 7) POST /plataforma/catalogo/decisiones
  router.post('/plataforma/catalogo/decisiones', security.requireCsrf, ...parseJson('128kb'),
    async (req: Request, res: Response) => {
      const secret = readSessionCookie(req, options);
      if (!secret) { sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida'); return; }
      const body = req.body as Record<string, unknown> | undefined;
      const ids = body?.propuestaIds;
      const accion = body?.accion;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 || !ids.every(x => typeof x === 'string' && UUID.test(x)) ||
          typeof accion !== 'string' || !ACTIONS.includes(accion as DecisionAction)) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'Decisión no válida'); return;
      }
      const motivo = body?.motivo === undefined || body?.motivo === null ? null : String(body.motivo);
      const medicamentoId = body?.medicamentoId === undefined || body?.medicamentoId === null || body?.medicamentoId === ''
        ? null : String(body.medicamentoId);
      const revisionId = body?.revisionId === undefined || body?.revisionId === null || body?.revisionId === ''
        ? null : String(body.revisionId);
      if ((medicamentoId && !UUID.test(medicamentoId)) || (revisionId && !UUID.test(revisionId))) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'Identificador no válido'); return;
      }
      try {
        res.status(200).json(await useCases.decide(secret, {
          proposalIds: ids, action: accion as DecisionAction, reason: motivo,
          medicationId: medicamentoId, reviewId: revisionId,
        }));
      } catch (error) { sendError(res, error); }
    });

  return router;
}
