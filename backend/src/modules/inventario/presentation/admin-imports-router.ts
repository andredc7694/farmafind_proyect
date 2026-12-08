import { Router, json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  authHttpSecurity,
  readSessionCookie,
  sendIdentityError,
  type AuthHttpOptions,
} from '../../usuarios/contracts/http-security.js';
import {
  AdminCatalogForbiddenError,
  AdminCatalogInputError,
  AdminCatalogNotFoundError,
  type AdminCatalogImports,
} from '../application/admin-catalog-imports.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function positiveInt(raw: unknown, fallback: number, max: number): number | null {
  if (raw === undefined || raw === '') return fallback;
  if (typeof raw !== 'string' || !/^[1-9]\d{0,5}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= max ? n : null;
}

function sendAdminError(response: Response, error: unknown): void {
  if (error instanceof AdminCatalogInputError) {
    sendIdentityError(response, 400, 'BAD_REQUEST', error.message);
  } else if (error instanceof AdminCatalogForbiddenError) {
    response.status(403).json({
      code: error.access === 'FALTA_SEGUNDO_FACTOR' ? 'MFA_REQUIRED' : 'FORBIDDEN',
      message: error.message,
      acceso: error.access,
    });
  } else if (error instanceof AdminCatalogNotFoundError) {
    sendIdentityError(response, 404, 'NOT_VISIBLE', 'Producto no encontrado');
  } else {
    sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible');
  }
}

export function createAdminImportsRouter(
  useCases: Pick<AdminCatalogImports, 'listImports' | 'deactivateProduct'>,
  options: AuthHttpOptions
): Router {
  const router = Router();
  const security = authHttpSecurity(options);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const parseJson = [
    json({ limit: '4kb' }),
    (_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      sendIdentityError(res, 400, 'BAD_REQUEST', 'Cuerpo JSON no válido');
    },
  ];

  router.get('/plataforma/catalogo/importaciones', async (req: Request, res: Response) => {
    const secret = readSessionCookie(req, options);
    if (!secret) {
      sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida');
      return;
    }
    const pagina = positiveInt(req.query.pagina, 1, 10000);
    const tamano = positiveInt(req.query.tamano, 50, 100);
    const farmaciaId = req.query.farmaciaId ? String(req.query.farmaciaId) : undefined;
    if (pagina === null || tamano === null || (farmaciaId && !UUID.test(farmaciaId))) {
      sendIdentityError(res, 400, 'BAD_REQUEST', 'Parámetros de consulta no válidos');
      return;
    }
    try {
      res.status(200).json(await useCases.listImports(secret, { pagina, tamano, farmaciaId }));
    } catch (error) {
      sendAdminError(res, error);
    }
  });

  router.post(
    '/plataforma/catalogo/medicamentos/:medicamentoId/desactivar',
    security.requireCsrf,
    ...parseJson,
    async (req: Request, res: Response) => {
      const secret = readSessionCookie(req, options);
      if (!secret) {
        sendIdentityError(res, 401, 'UNAUTHENTICATED', 'Sesión no válida');
        return;
      }
      const medicamentoId = String(req.params.medicamentoId ?? '');
      if (!UUID.test(medicamentoId)) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'Identificador de producto no válido');
        return;
      }
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
          Object.keys(body).join(',') !== 'motivo' ||
          typeof body.motivo !== 'string' ||
          body.motivo.trim().length < 5 || body.motivo.trim().length > 500) {
        sendIdentityError(res, 400, 'BAD_REQUEST', 'El motivo debe tener entre 5 y 500 caracteres.');
        return;
      }
      try {
        res.status(200).json(await useCases.deactivateProduct(secret, medicamentoId, body.motivo));
      } catch (error) {
        sendAdminError(res, error);
      }
    }
  );

  return router;
}
