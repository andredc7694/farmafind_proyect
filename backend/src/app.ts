import express from 'express';
import type { Express, RequestHandler, Router } from 'express';
import { registerHealth } from './bootstrap/health.js';

export function createApp(identityRouter?: Router, membershipRouter?: Router, geolocationRouter?: Router,
  /** F01.1: guardia de sesión restringida; debe ir antes de cualquier ruta. */
  restrictedSessionGuard?: RequestHandler,
  /** Spec 031: middleware de seguridad HTTP de producción (antes de /health y de todas las rutas). */
  beforeRoutes?: (app: Express) => void) {
  const app = express();
  app.disable('x-powered-by');
  if (beforeRoutes) beforeRoutes(app);
  registerHealth(app);
  if (restrictedSessionGuard) app.use('/api/v1', restrictedSessionGuard);
  if (identityRouter) app.use('/api/v1', identityRouter);
  if (membershipRouter) app.use('/api/v1', membershipRouter);
  if (geolocationRouter) app.use('/api/v1', geolocationRouter);
  return app;
}
