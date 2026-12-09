import { Router, json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { authHttpSecurity, readSessionCookie, sendIdentityError,
  type AuthHttpOptions } from '../../usuarios/contracts/http-security.js';
import { MAX_MIN_UNIT_PRICE_CENTS, MAX_PACK_UNITS } from '../../medicamentos/contracts/fractional-rules.js';
import type { ManualInventory, ManualReviewInput } from '../application/manual-review.js';
import { SaleSettingsInputError, type PharmacySaleSettingsService } from '../application/sale-settings.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_REVIEW_KEYS = new Set([
  'precioReferencial',
  'cantidadFisica',
  'envasesCompletos',
  'unidadesSueltas',
  'unidadesPorEnvase',
  'unidadesPorFraccion',
  'precioFraccion',
  'precioUnidad',
  'motivo',
]);

function cents(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const scaled = Math.round(value * 100);
  return Number.isSafeInteger(scaled) && Math.abs(scaled / 100 - value) < 1e-9 ? scaled : null;
}

function nonNegInt(value: unknown, max = 2147483647): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null;
}

export function createInventoryRouter(
  service: Pick<ManualInventory, 'list' | 'movements' | 'review'> & Partial<Pick<ManualInventory, 'summary'>>,
  options: AuthHttpOptions,
  saleSettings?: Pick<PharmacySaleSettingsService, 'get' | 'update'>,
): Router {
  const router = Router();
  const security = authHttpSecurity(options);
  router.use((_request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });
  const jsonBody = json({ limit: '8kb' });
  const parseError = (_error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
  };
  const parseBody = (request: Request, response: Response, next: NextFunction) =>
    jsonBody(request, response, (error) => {
      if (error) parseError(error, request, response, next);
      else next();
    });

  function secretFor(request: Request, response: Response): string | null {
    const secret = readSessionCookie(request, options);
    if (!secret) sendIdentityError(response, 401, 'UNAUTHENTICATED', 'Sesión no válida');
    return secret;
  }

  if (service.summary) {
    const summary = service.summary.bind(service);
    router.get('/farmacias/:pharmacyId/inventario/resumen', parseBody, async (request, response) => {
      const secret = secretFor(request, response);
      if (!secret) return;
      if (typeof request.params.pharmacyId !== 'string' || !uuid.test(request.params.pharmacyId)) {
        sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); return;
      }
      try { response.status(200).json(await summary(secret, request.params.pharmacyId)); }
      catch { sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); }
    });
  }

  if (saleSettings) {
    router.get('/farmacias/:pharmacyId/inventario/configuracion-venta', parseBody, async (request, response) => {
      const secret = secretFor(request, response);
      if (!secret) return;
      if (typeof request.params.pharmacyId !== 'string' || !uuid.test(request.params.pharmacyId)) {
        sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); return;
      }
      try { response.status(200).json(await saleSettings.get(secret, request.params.pharmacyId)); }
      catch { sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); }
    });

    router.put('/farmacias/:pharmacyId/inventario/configuracion-venta', parseBody, security.requireCsrf, async (request, response) => {
      const secret = secretFor(request, response);
      if (!secret) return;
      const { pharmacyId } = request.params;
      if (typeof pharmacyId !== 'string' || !uuid.test(pharmacyId)) {
        sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); return;
      }
      const body = request.body as unknown;
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
          Object.keys(body).join(',') !== 'precioMinimoUnidad') {
        sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
      }
      const minCents = cents((body as Record<string, unknown>).precioMinimoUnidad);
      if (minCents === null || minCents > MAX_MIN_UNIT_PRICE_CENTS) {
        sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
      }
      try {
        response.status(200).json(await saleSettings.update(secret, pharmacyId, minCents));
      } catch (error) {
        if (error instanceof SaleSettingsInputError) {
          sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida');
        } else {
          sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible');
        }
      }
    });
  }

  router.get('/farmacias/:pharmacyId/inventario/movimientos', parseBody, async (request, response) => {
    const secret = secretFor(request, response);
    if (!secret) return;
    if (typeof request.params.pharmacyId !== 'string' || !uuid.test(request.params.pharmacyId)) {
      sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); return;
    }
    try { response.status(200).json(await service.movements(secret, request.params.pharmacyId)); }
    catch { sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); }
  });

  router.get('/farmacias/:pharmacyId/inventario', parseBody, async (request, response) => {
    const secret = secretFor(request, response);
    if (!secret) return;
    if (typeof request.params.pharmacyId !== 'string' || !uuid.test(request.params.pharmacyId)) {
      sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); return;
    }
    try { response.status(200).json(await service.list(secret, request.params.pharmacyId)); }
    catch { sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); }
  });

  router.put('/farmacias/:pharmacyId/inventario/:medicationId', parseBody, security.requireCsrf, async (request, response) => {
    const secret = secretFor(request, response);
    if (!secret) return;
    const { pharmacyId, medicationId } = request.params;
    if (typeof pharmacyId !== 'string' || typeof medicationId !== 'string' ||
        !uuid.test(pharmacyId) || !uuid.test(medicationId)) {
      sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible'); return;
    }
    const body = request.body as unknown;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
    }
    const values = body as Record<string, unknown>;
    const keys = Object.keys(values);
    if (keys.length === 0 || keys.some(k => !ALLOWED_REVIEW_KEYS.has(k))) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
    }
    const priceCents = cents(values.precioReferencial);
    if (priceCents === null || typeof values.motivo !== 'string' ||
        !values.motivo.trim() || values.motivo.length > 240) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
    }

    const hasEnvases = values.envasesCompletos !== undefined;
    const hasPhysical = values.cantidadFisica !== undefined;
    if (!hasEnvases && !hasPhysical) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
    }
    if (values.unidadesSueltas !== undefined && !hasEnvases) {
      sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
    }

    let physicalQuantity: number | undefined;
    if (hasPhysical) {
      const parsed = nonNegInt(values.cantidadFisica);
      if (parsed === null) { sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return; }
      physicalQuantity = parsed;
    }
    let envasesCompletos: number | undefined;
    if (hasEnvases) {
      const parsed = nonNegInt(values.envasesCompletos);
      if (parsed === null) { sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return; }
      envasesCompletos = parsed;
    }
    let unidadesSueltas: number | undefined;
    if (values.unidadesSueltas !== undefined) {
      const parsed = nonNegInt(values.unidadesSueltas);
      if (parsed === null) { sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return; }
      unidadesSueltas = parsed;
    }
    let unidadesPorEnvase: number | undefined;
    if (values.unidadesPorEnvase !== undefined) {
      const parsed = nonNegInt(values.unidadesPorEnvase, MAX_PACK_UNITS);
      if (parsed === null || parsed < 1) {
        sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
      }
      unidadesPorEnvase = parsed;
    }
    let unidadesPorFraccion: number | null | undefined;
    if (values.unidadesPorFraccion !== undefined) {
      if (values.unidadesPorFraccion === null) {
        unidadesPorFraccion = null;
      } else {
        const parsed = nonNegInt(values.unidadesPorFraccion, MAX_PACK_UNITS);
        if (parsed === null || parsed < 2) {
          sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
        }
        unidadesPorFraccion = parsed;
      }
    }
    let precioFraccionCentavos: number | null | undefined;
    if (values.precioFraccion !== undefined) {
      if (values.precioFraccion === null) {
        precioFraccionCentavos = null;
      } else {
        const parsed = cents(values.precioFraccion);
        if (parsed === null) {
          sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
        }
        precioFraccionCentavos = parsed;
      }
    }
    let precioUnidadCentavos: number | null | undefined;
    if (values.precioUnidad !== undefined) {
      if (values.precioUnidad === null) {
        precioUnidadCentavos = null;
      } else {
        const parsed = cents(values.precioUnidad);
        if (parsed === null) {
          sendIdentityError(response, 400, 'BAD_REQUEST', 'Entrada no válida'); return;
        }
        precioUnidadCentavos = parsed;
      }
    }

    const reviewInput: ManualReviewInput = {
      priceCents,
      ...(physicalQuantity !== undefined ? { physicalQuantity } : {}),
      ...(envasesCompletos !== undefined ? { envasesCompletos } : {}),
      ...(unidadesSueltas !== undefined ? { unidadesSueltas } : {}),
      ...(unidadesPorEnvase !== undefined ? { unidadesPorEnvase } : {}),
      ...(unidadesPorFraccion !== undefined ? { unidadesPorFraccion } : {}),
      ...(precioFraccionCentavos !== undefined ? { precioFraccionCentavos } : {}),
      ...(precioUnidadCentavos !== undefined ? { precioUnidadCentavos } : {}),
      reason: values.motivo,
    };

    try {
      response.status(200).json(await service.review(secret, pharmacyId, medicationId, reviewInput));
    } catch (error) {
      if (error instanceof Error && error.message === 'Revisión de inventario inválida') {
        sendIdentityError(response, 409, 'CONFLICT', 'Cantidad o precio en conflicto');
      } else {
        sendIdentityError(response, 404, 'NOT_VISIBLE', 'Recurso no visible');
      }
    }
  });
  return router;
}
