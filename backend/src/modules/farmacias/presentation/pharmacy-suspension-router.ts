import { Router, json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AuthHttpOptions } from '../../usuarios/contracts/http-security.js';
import { authHttpSecurity, readSessionCookie, sendIdentityError } from '../../usuarios/contracts/http-security.js';
import type { ManagePharmacySuspension } from '../application/manage-pharmacy-suspension.js';

interface LiveSession {
  session(secret: string): Promise<unknown>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function failure(error: unknown, response: Response) {
  const code = (error as { code?: string })?.code;
  const message = error instanceof Error ? error.message : '';
  if (message === 'Entrada no válida' || code === '22023') {
    sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
  } else if (message === 'No autorizado' || code === '42501') {
    sendIdentityError(response, 403, 'FORBIDDEN', 'Permiso insuficiente');
  } else if (message === 'No visible') {
    sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible');
  } else if (message === 'Conflicto' || ['23505', '23514', '40001'].includes(code ?? '')) {
    sendIdentityError(response, 409, 'CONFLICT', 'Operación no disponible');
  } else {
    sendIdentityError(response, 500, 'INTERNAL', 'No se pudo completar la solicitud');
  }
}

function readReasonBody(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 1 || !('motivo' in body)) return null;
  const motivo = (body as { motivo: unknown }).motivo;
  return typeof motivo === 'string' ? motivo : null;
}

export function createPharmacySuspensionRouter(
  identity: LiveSession,
  manage: ManagePharmacySuspension,
  options: AuthHttpOptions
): Router {
  const router = Router();
  const security = authHttpSecurity(options);
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  const jsonBody = json({ limit: '4kb' });
  const parseError = (_error: unknown, _request: Request, response: Response, _next: NextFunction) =>
    sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
  const parseBody = (request: Request, response: Response, next: NextFunction) =>
    jsonBody(request, response, (error) => {
      if (error) parseError(error, request, response, next);
      else next();
    });

  async function requireSession(request: Request, response: Response): Promise<string | null> {
    const value = readSessionCookie(request, options);
    if (!value) {
      sendIdentityError(response, 401, 'UNAUTHENTICATED', 'Sesión no válida');
      return null;
    }
    try {
      await identity.session(value);
      return value;
    } catch {
      sendIdentityError(response, 401, 'UNAUTHENTICATED', 'Sesión no válida');
      return null;
    }
  }

  router.get('/platform/pharmacies', parseBody, async (request, response) => {
    const value = await requireSession(request, response);
    if (!value) return;
    try {
      response.status(200).json({ items: await manage.listForPlatform(value) });
    } catch (error) {
      failure(error, response);
    }
  });

  router.post('/platform/pharmacies/:pharmacyId/suspend', parseBody, security.requireCsrf, async (request, response) => {
    const value = await requireSession(request, response);
    if (!value) return;
    const pharmacyId = String(request.params.pharmacyId);
    const motivo = readReasonBody(request.body);
    if (!UUID_RE.test(pharmacyId) || motivo === null) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
      return;
    }
    try {
      response.status(200).json(await manage.suspend(value, pharmacyId, motivo));
    } catch (error) {
      failure(error, response);
    }
  });

  router.post('/platform/pharmacies/:pharmacyId/reactivate', parseBody, security.requireCsrf, async (request, response) => {
    const value = await requireSession(request, response);
    if (!value) return;
    const pharmacyId = String(request.params.pharmacyId);
    const motivo = readReasonBody(request.body);
    if (!UUID_RE.test(pharmacyId) || motivo === null) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
      return;
    }
    try {
      response.status(200).json(await manage.reactivate(value, pharmacyId, motivo));
    } catch (error) {
      failure(error, response);
    }
  });

  router.get('/platform/pharmacies/:pharmacyId/status-history', parseBody, async (request, response) => {
    const value = await requireSession(request, response);
    if (!value) return;
    const pharmacyId = String(request.params.pharmacyId);
    if (!UUID_RE.test(pharmacyId)) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
      return;
    }
    try {
      response.status(200).json({ items: await manage.historyForPlatform(value, pharmacyId) });
    } catch (error) {
      failure(error, response);
    }
  });

  router.get('/farmacias/suspendidas', parseBody, async (request, response) => {
    const value = await requireSession(request, response);
    if (!value) return;
    try {
      response.status(200).json({ items: await manage.listOwnerSuspended(value) });
    } catch (error) {
      failure(error, response);
    }
  });

  router.get('/farmacias/:pharmacyId/estado', parseBody, async (request, response) => {
    const value = await requireSession(request, response);
    if (!value) return;
    const pharmacyId = String(request.params.pharmacyId);
    if (!UUID_RE.test(pharmacyId)) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
      return;
    }
    try {
      response.status(200).json(await manage.ownerStatus(value, pharmacyId));
    } catch (error) {
      failure(error, response);
    }
  });

  return router;
}
