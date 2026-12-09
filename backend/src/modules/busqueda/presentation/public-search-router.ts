import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { SearchPublicOffers } from '../application/search-public-offers.js';
import { PublicQueryError } from '../contracts/public-search.js';
import { parsePublicQuery } from '../domain/public-query.js';
import { InMemoryPublicRateLimit, type PublicRateLimit } from './public-rate-limit.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorBody(code: string, message: string, correlationId: string) { return { code, message, correlationId }; }

export function createPublicSearchRouter(search: Pick<SearchPublicOffers, 'execute'> & Partial<Pick<SearchPublicOffers, 'offerOptions'>>, rateLimit: PublicRateLimit = new InMemoryPublicRateLimit()): Router {
  const router = Router();
  router.get('/busquedas', async (request, response) => {
    const correlationId = randomUUID();
    const limit = await rateLimit.allow(request.ip || 'local');
    if (!limit.allowed) return response.status(429).set('Retry-After', String(limit.retryAfter))
      .json(errorBody('RATE_LIMITED', 'Demasiadas consultas; intenta nuevamente.', correlationId));
    try {
      return response.json(await search.execute(parsePublicQuery(request.query as Record<string, unknown>)));
    } catch (error) {
      if (error instanceof PublicQueryError) return response.status(error.code === 'INCOMPATIBLE_PARAMETERS' ? 422 : 400)
        .json(errorBody(error.code, error.message, correlationId));
      return response.status(503).json(errorBody('SOURCE_UNAVAILABLE', 'La búsqueda no está disponible temporalmente.', correlationId));
    }
  });

  router.get('/busquedas/ofertas/:pharmacyId/:medicationId/opciones', async (request, response) => {
    const correlationId = randomUUID();
    const limit = await rateLimit.allow(request.ip || 'local');
    if (!limit.allowed) return response.status(429).set('Retry-After', String(limit.retryAfter))
      .json(errorBody('RATE_LIMITED', 'Demasiadas consultas; intenta nuevamente.', correlationId));
    const { pharmacyId, medicationId } = request.params;
    if (typeof pharmacyId !== 'string' || typeof medicationId !== 'string' || !uuid.test(pharmacyId) || !uuid.test(medicationId)) {
      return response.status(400).json(errorBody('INVALID_QUERY', 'Identificadores de oferta inválidos.', correlationId));
    }
    try {
      const offer = search.offerOptions ? await search.offerOptions(pharmacyId, medicationId) : null;
      if (!offer) return response.status(404).json(errorBody('NOT_FOUND', 'Oferta sin opciones disponibles.', correlationId));
      return response.json(offer);
    } catch {
      return response.status(503).json(errorBody('SOURCE_UNAVAILABLE', 'La consulta de opciones no está disponible temporalmente.', correlationId));
    }
  });
  return router;
}
