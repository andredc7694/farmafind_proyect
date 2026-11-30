import { createHmac } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ManagePharmacySuspension } from '../../src/modules/farmacias/application/manage-pharmacy-suspension.js';
import { createPharmacySuspensionRouter } from '../../src/modules/farmacias/presentation/pharmacy-suspension-router.js';
import type { AuthHttpOptions } from '../../src/modules/usuarios/contracts/http-security.js';

const PHARMACY_ID = '11111111-2222-4333-8444-555555555555';
const ORIGIN = 'http://127.0.0.1:5174';
const CSRF_KEY = Buffer.alloc(32, 0xaa);
const HTTP_OPTS: AuthHttpOptions = { allowedOrigin: ORIGIN, csrfKey: CSRF_KEY, cookieSecure: false };

function csrfHeaders(secret: string) {
  const nonce = 'b'.repeat(64);
  const token = createHmac('sha256', CSRF_KEY)
    .update('f01-csrf\0')
    .update(nonce)
    .update('\0')
    .update(secret)
    .digest('hex');
  return {
    Cookie: `ff-session-local=${secret}; ff-csrf-local=${nonce}`,
    Origin: ORIGIN,
    'X-CSRF-Token': token,
  };
}

function buildApp(repoOverrides = {}, invalidator = { invalidate: vi.fn(async () => undefined) }) {
  const repo = {
    listForPlatform: vi.fn(async () => [
      { id: PHARMACY_ID, nombrePublico: 'Farmacia Alfa', estado: 'ACTIVA', canSuspend: true, canReactivate: true },
    ]),
    suspend: vi.fn(async () => ({
      auditoriaId: '22222222-3333-4444-8555-666666666666',
      estadoNuevo: 'INACTIVA' as const,
      reservasCanceladas: 2,
    })),
    reactivate: vi.fn(async () => ({
      auditoriaId: '33333333-4444-4555-8666-777777777777',
      estadoNuevo: 'ACTIVA' as const,
    })),
    historyForPlatform: vi.fn(async () => []),
    listOwnerSuspended: vi.fn(async () => []),
    ownerStatus: vi.fn(async () => ({
      farmaciaId: PHARMACY_ID,
      nombrePublico: 'Farmacia Alfa',
      estado: 'INACTIVA' as const,
      historial: [
        {
          id: '22222222-3333-4444-8555-666666666666',
          farmaciaId: PHARMACY_ID,
          accion: 'SUSPENDER' as const,
          estadoAnterior: 'ACTIVA' as const,
          estadoNuevo: 'INACTIVA' as const,
          motivo: 'Incumplimiento verificado en inspección',
          reservasCanceladas: 2,
          ocurridoEn: '2026-11-29T20:00:00.000Z',
        },
      ],
    })),
    ...repoOverrides,
  };
  const identity = { session: vi.fn(async () => ({ userId: 'u1' })) };
  const manage = new ManagePharmacySuspension(repo, invalidator);
  const app = express();
  app.use('/api/v1', createPharmacySuspensionRouter(identity, manage, HTTP_OPTS));
  return { app, repo, invalidator };
}

describe('F025-RF23 · Suspensión y reactivación de farmacias (unit + router)', () => {
  it('suspende una farmacia con motivo válido e invalida la caché de búsqueda F03', async () => {
    const { app, repo, invalidator } = buildApp();
    const secret = 'a'.repeat(64);
    const headers = csrfHeaders(secret);

    const res = await request(app)
      .post(`/api/v1/platform/pharmacies/${PHARMACY_ID}/suspend`)
      .set(headers)
      .send({ motivo: 'Suspensión preventiva por inspección sanitaria' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      auditoriaId: '22222222-3333-4444-8555-666666666666',
      estadoNuevo: 'INACTIVA',
      reservasCanceladas: 2,
    });
    expect(repo.suspend).toHaveBeenCalledTimes(1);
    expect(invalidator.invalidate).toHaveBeenCalledTimes(1);
  });

  it('rechaza motivo corto (< 8 chars), falta de CSRF o error 42501 de BD (sin 2FA / conflicto)', async () => {
    const { app } = buildApp({
      suspend: vi.fn(async () => {
        const err = new Error('F025-RF23: suspensión no autorizada') as Error & { code: string };
        err.code = '42501';
        throw err;
      }),
    });
    const secret = 'a'.repeat(64);
    const headers = csrfHeaders(secret);

    const shortReason = await request(app)
      .post(`/api/v1/platform/pharmacies/${PHARMACY_ID}/suspend`)
      .set(headers)
      .send({ motivo: 'corto' });
    expect(shortReason.status).toBe(400);

    const noCsrf = await request(app)
      .post(`/api/v1/platform/pharmacies/${PHARMACY_ID}/suspend`)
      .set('Cookie', `ff-session-local=${secret}`)
      .set('Origin', ORIGIN)
      .send({ motivo: 'Motivo suficientemente largo' });
    expect(noCsrf.status).toBe(403);

    const forbidden = await request(app)
      .post(`/api/v1/platform/pharmacies/${PHARMACY_ID}/suspend`)
      .set(headers)
      .send({ motivo: 'Motivo suficientemente largo' });
    expect(forbidden.status).toBe(403);
  });

  it('reactiva una farmacia con motivo válido e invalida la caché F03', async () => {
    const { app, invalidator } = buildApp();
    const secret = 'a'.repeat(64);
    const headers = csrfHeaders(secret);

    const res = await request(app)
      .post(`/api/v1/platform/pharmacies/${PHARMACY_ID}/reactivate`)
      .set(headers)
      .send({ motivo: 'Observaciones subsanadas y verificadas' });

    expect(res.status).toBe(200);
    expect(res.body.estadoNuevo).toBe('ACTIVA');
    expect(invalidator.invalidate).toHaveBeenCalledTimes(1);
  });

  it('permite al dueño ver el estado suspendido y la auditoría sin exponer actor_usuario_id', async () => {
    const { app } = buildApp();
    const secret = 'a'.repeat(64);

    const res = await request(app)
      .get(`/api/v1/farmacias/${PHARMACY_ID}/estado`)
      .set('Cookie', `ff-session-local=${secret}`);

    expect(res.status).toBe(200);
    expect(res.body.estado).toBe('INACTIVA');
    expect(res.body.historial).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain('actor');
  });
});
