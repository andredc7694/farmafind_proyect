import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { applyProductionHttpSecurity, loadProductionApiConfig } from '../../src/config/production-runtime.js';

const validProdEnv: NodeJS.ProcessEnv = {
  HOST: '0.0.0.0',
  PORT: '3000',
  F01_AUTH_DATABASE_URL: 'postgresql://ff_auth:secret@db.internal:5432/farmafind_prod',
  F01_DATABASE_URL: 'postgresql://ff_runtime:secret@db.internal:5432/farmafind_prod',
  FARMAFIND_ALLOWED_ORIGIN: 'https://farmafind.pe',
  F01_CSRF_KEY_HEX: 'a'.repeat(64),
  F01_ABUSE_KEY_HEX: 'b'.repeat(64),
  F01_MFA_KEY_HEX: 'c'.repeat(64),
  REDIS_URL: 'redis://:supersecret@redis.internal:6379/0',
};

describe('Spec 031 — configuración de producción, CORS estricto y encabezados de seguridad (T002)', () => {
  it('falla al arrancar con mensaje claro cuando falta una variable obligatoria o falta contraseña en Redis', () => {
    expect(() => loadProductionApiConfig({ ...validProdEnv, FARMAFIND_ALLOWED_ORIGIN: '' })).toThrow(/FARMAFIND_ALLOWED_ORIGIN/);
    expect(() => loadProductionApiConfig({ ...validProdEnv, F01_CSRF_KEY_HEX: '' })).toThrow(/F01_CSRF_KEY_HEX/);
    expect(() => loadProductionApiConfig({ ...validProdEnv, REDIS_URL: 'redis://redis.internal:6379/0' })).toThrow(/contraseña/);
    expect(() => loadProductionApiConfig({ ...validProdEnv, FARMAFIND_ALLOWED_ORIGIN: 'http://farmafind.pe' })).toThrow(/https/);
  });

  it('carga configuración válida con cookieSecure=true y trustProxy=1', () => {
    const cfg = loadProductionApiConfig(validProdEnv);
    expect(cfg.cookieSecure).toBe(true);
    expect(cfg.trustProxy).toBe(1);
    expect(cfg.allowedOrigin).toBe('https://farmafind.pe');
  });

  it('aplica trust proxy=1, encabezados de seguridad y CORS solo para FARMAFIND_ALLOWED_ORIGIN', async () => {
    const app = express();
    applyProductionHttpSecurity(app, 'https://farmafind.pe');
    app.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }));

    expect(app.get('trust proxy')).toBe(1);

    const ok = await request(app).get('/health').set('Origin', 'https://farmafind.pe').expect(200);
    expect(ok.headers['access-control-allow-origin']).toBe('https://farmafind.pe');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    expect(ok.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['x-frame-options']).toBe('DENY');

    const denied = await request(app).get('/health').set('Origin', 'https://evil.example').expect(200);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();

    await request(app).options('/health').set('Origin', 'https://evil.example').expect(403);
    await request(app).options('/health').set('Origin', 'https://farmafind.pe').expect(204);
  });

  it('permite el preflight de envío de solicitud con Idempotency-Key y solo las cabeceras usadas por el frontend', async () => {
    const app = express();
    applyProductionHttpSecurity(app, 'https://farmafind.click');

    const response = await request(app).options('/api/v1/pharmacy-applications/x/submit')
      .set('Origin', 'https://farmafind.click')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'idempotency-key,content-type')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe('https://farmafind.click');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-headers'].toLowerCase().split(','))
      .toEqual(['content-type', 'x-csrf-token', 'idempotency-key']);
  });
});
