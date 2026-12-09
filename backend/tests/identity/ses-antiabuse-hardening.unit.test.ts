import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { applyProductionHttpSecurity } from '../../src/config/production-runtime.js';
import type { AccountMessage } from '../../src/modules/usuarios/application/account-messages.js';
import { RateLimitedError } from '../../src/modules/usuarios/application/ports.js';
import { assessLoginLimit } from '../../src/modules/usuarios/domain/abuse-policy.js';
import {
  formatFromAddress,
  formatPeruDateTime,
  LoggedNoopEmailDelivery,
  selectEmailDelivery,
} from '../../src/modules/usuarios/infrastructure/ses-email-delivery.js';
import { createIdentityRouter } from '../../src/modules/usuarios/presentation/auth-router.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { RedisDailyQuotaStore, type RedisLikeClient } from '../../src/shared/external-services/daily-quota.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function createFakeRedis(clock: { now(): Date }): RedisLikeClient {
  const numbers = new Map<string, { value: number; expireAtMs: number | null }>();
  const strings = new Map<string, { value: string; expireAtMs: number | null }>();

  const prune = (map: Map<string, { expireAtMs: number | null }>, key: string) => {
    const entry = map.get(key);
    if (entry && entry.expireAtMs !== null && entry.expireAtMs <= clock.now().getTime()) {
      map.delete(key);
    }
  };

  return {
    isOpen: true,
    async incrBy(key, amount) {
      prune(numbers, key);
      const current = numbers.get(key);
      const next = (current?.value ?? 0) + amount;
      numbers.set(key, { value: next, expireAtMs: current?.expireAtMs ?? null });
      return next;
    },
    async expireAt(key, timestampSec) {
      const entry = numbers.get(key);
      if (entry) entry.expireAtMs = timestampSec * 1000;
      return 1;
    },
    async set(key, value, options) {
      prune(strings, key);
      if (options?.NX && strings.has(key)) return null;
      const ttlMs = options?.PX ?? (options?.EX ? options.EX * 1000 : null);
      strings.set(key, { value, expireAtMs: ttlMs !== null ? clock.now().getTime() + ttlMs : null });
      return 'OK';
    },
    async get(key) {
      prune(strings, key);
      return strings.get(key)?.value ?? null;
    },
  };
}

describe('Fase A · Endurecimiento de IP real, correos multipart SES y límites anti-abuso en Redis', () => {
  it('con trust proxy = 1 dos IPs distintas detrás de Nginx tienen límites independientes y 5 fallos de IP A no bloquean a IP B', async () => {
    const origin = 'https://farmafind.click';
    const ipFailures = new Map<string, Date[]>();
    const app = express();
    applyProductionHttpSecurity(app, origin);

    const router = createIdentityRouter(
      {
        register: vi.fn().mockResolvedValue(undefined),
        login: vi.fn(async (_identifier, _password, ip) => {
          const now = new Date('2026-12-08T18:00:00Z');
          const attempts = ipFailures.get(ip) ?? [];
          const decision = assessLoginLimit([], attempts, now);
          if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
          attempts.push(now);
          ipFailures.set(ip, attempts);
          throw new Error('Credenciales inválidas');
        }),
        session: vi.fn(),
        logout: vi.fn(),
      },
      { allowedOrigin: origin, csrfKey: Buffer.alloc(32, 7), cookieSecure: true },
    );
    app.use('/api/v1', router);

    const issueCsrf = async (ip: string) => {
      const res = await request(app)
        .get('/api/v1/auth/csrf')
        .set('X-Forwarded-Proto', 'https')
        .set('X-Forwarded-For', ip);
      const cookie = (res.headers['set-cookie'] as string[])[0].split(';')[0];
      return { cookie, token: res.body.csrfToken as string };
    };

    const csrfA = await issueCsrf('203.0.113.10');
    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-Forwarded-Proto', 'https')
        .set('X-Forwarded-For', '203.0.113.10')
        .set('Cookie', csrfA.cookie)
        .set('X-CSRF-Token', csrfA.token)
        .send({ identifier: `u${i}@example.test`, password: 'wrong' });
      expect(res.status).toBe(401);
    }

    // 6.º intento desde IP A -> 429
    const blockedA = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-Forwarded-Proto', 'https')
      .set('X-Forwarded-For', '203.0.113.10')
      .set('Cookie', csrfA.cookie)
      .set('X-CSRF-Token', csrfA.token)
      .send({ identifier: 'u6@example.test', password: 'wrong' });
    expect(blockedA.status).toBe(429);

    // IP B (otra IP distinta detrás del mismo proxy) NO está bloqueada
    const csrfB = await issueCsrf('198.51.100.20');
    const allowedB = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-Forwarded-Proto', 'https')
      .set('X-Forwarded-For', '198.51.100.20')
      .set('Cookie', csrfB.cookie)
      .set('X-CSRF-Token', csrfB.token)
      .send({ identifier: 'u7@example.test', password: 'wrong' });
    expect(allowedB.status).toBe(401);
    expect([...ipFailures.keys()].sort()).toEqual(['198.51.100.20', '203.0.113.10']);
  });

  it('comparte en Redis (api-1/api-2) enfriamiento de 60 s por destino, tope 5/h por destino, tope por IP y fail-closed', async () => {
    let nowMs = Date.parse('2026-12-09T02:00:00Z');
    const clock = { now: () => new Date(nowMs) };
    const sharedRedis = createFakeRedis(clock);
    const transport = vi.fn(async () => new Response(JSON.stringify({ MessageId: 'ok' }), { status: 200 }));
    const reasons: string[] = [];

    const cfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses',
      AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.click',
    });

    const api1 = selectEmailDelivery(
      cfg.mail,
      new RedisDailyQuotaStore(sharedRedis, clock),
      new LoggedNoopEmailDelivery(() => undefined),
      transport as unknown as typeof fetch,
      reason => reasons.push(reason),
    );
    const api2 = selectEmailDelivery(
      cfg.mail,
      new RedisDailyQuotaStore(sharedRedis, clock),
      new LoggedNoopEmailDelivery(() => undefined),
      transport as unknown as typeof fetch,
      reason => reasons.push(reason),
    );

    const msg = (to: string, kind: AccountMessage['kind'], sourceIp: string): AccountMessage => ({
      kind,
      to,
      code: 'CODE-123456',
      expiresAt: new Date(nowMs + 30 * 60_000),
      sourceIp,
    });

    // 1. Primer envío por api-1 pasa
    await api1.deliver(msg('ana@example.test', 'RESTABLECER_CLAVE', '203.0.113.1'));
    expect(transport).toHaveBeenCalledTimes(1);

    // 2. Segundo envío antes de 60 s por api-2 al mismo destino -> bloqueado por enfriamiento
    nowMs += 30_000;
    await api2.deliver(msg('ana@example.test', 'RESTABLECER_CLAVE', '203.0.113.1'));
    expect(transport).toHaveBeenCalledTimes(1);
    expect(reasons).toEqual(['DestinationCooldown']);

    // 3. Tras 61 s permite hasta 5/hora para el mismo destino (mezclando recuperación, verificación y cambio)
    const kinds: AccountMessage['kind'][] = ['VERIFICAR_CORREO', 'CAMBIO_CORREO', 'RESTABLECER_CLAVE', 'VERIFICAR_CORREO'];
    for (const kind of kinds) {
      nowMs += 61_000;
      await api1.deliver(msg('ana@example.test', kind, '203.0.113.1'));
    }
    expect(transport).toHaveBeenCalledTimes(5);

    // 6.º correo al mismo destino dentro de la misma hora (aun pasando 61 s) -> bloqueado por tope 5/hora
    nowMs += 61_000;
    await api2.deliver(msg('ana@example.test', 'RESTABLECER_CLAVE', '203.0.113.1'));
    expect(transport).toHaveBeenCalledTimes(5);
    expect(reasons.at(-1)).toBe('DestinationHourlyLimit');

    // 4. Tope por IP (default 10/hora): 5 más desde la misma IP a distintos destinos pasan; el 11.º se bloquea
    for (let i = 1; i <= 5; i += 1) {
      await api1.deliver(msg(`otro${i}@example.test`, 'RESTABLECER_CLAVE', '203.0.113.1'));
    }
    expect(transport).toHaveBeenCalledTimes(10);

    await api2.deliver(msg('otro6@example.test', 'RESTABLECER_CLAVE', '203.0.113.1'));
    expect(transport).toHaveBeenCalledTimes(10);
    expect(reasons.at(-1)).toBe('IpHourlyLimit');

    // Otra IP distinta sí puede enviar
    await api1.deliver(msg('otro7@example.test', 'RESTABLECER_CLAVE', '198.51.100.99'));
    expect(transport).toHaveBeenCalledTimes(11);

    // 5. Fail-closed si Redis falla: no envía ningún correo
    const brokenDelivery = selectEmailDelivery(
      cfg.mail,
      new RedisDailyQuotaStore(null, clock),
      new LoggedNoopEmailDelivery(() => undefined),
      transport as unknown as typeof fetch,
      reason => reasons.push(reason),
    );
    await brokenDelivery.deliver(msg('failclosed@example.test', 'RESTABLECER_CLAVE', '198.51.100.99'));
    expect(transport).toHaveBeenCalledTimes(11);
  });

  it('construye remitente FarmaFind <...>, multipart HTML + texto en horario de Perú, y Reply-To / ConfigurationSetName opcionales sin valor por defecto', async () => {
    const transport = vi.fn(async () => new Response(JSON.stringify({ MessageId: 'ok' }), { status: 200 }));
    const expiresAt = new Date('2026-12-09T02:30:00Z'); // 8 dic 2026, 21:30 America/Lima

    // Sin opcionales -> ReplyToAddresses y ConfigurationSetName NO se envían
    const baseCfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses',
      AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.click',
    });
    expect(baseCfg.mail.replyToAddress).toBeNull();
    expect(baseCfg.mail.configurationSetName).toBeNull();
    expect('sandboxMode' in baseCfg.mail).toBe(false);

    const store = new RedisDailyQuotaStore(createFakeRedis({ now: () => new Date('2026-12-09T02:00:00Z') }), {
      now: () => new Date('2026-12-09T02:00:00Z'),
    });
    const baseDelivery = selectEmailDelivery(
      baseCfg.mail,
      store,
      new LoggedNoopEmailDelivery(() => undefined),
      transport as unknown as typeof fetch,
    );
    await baseDelivery.deliver({
      kind: 'RESTABLECER_CLAVE',
      to: 'prueba@example.test',
      code: 'ABC-123',
      expiresAt,
      sourceIp: '203.0.113.5',
    });

    const firstBody = JSON.parse(String((transport.mock.calls[0]?.[1] as RequestInit)?.body ?? '{}'));
    expect(firstBody.FromEmailAddress).toBe('FarmaFind <no-reply@farmafind.click>');
    expect(firstBody.ReplyToAddresses).toBeUndefined();
    expect(firstBody.ConfigurationSetName).toBeUndefined();
    expect(firstBody.Content.Simple.Body.Text.Data).toContain('ABC-123');
    expect(firstBody.Content.Simple.Body.Text.Data).toContain('hora de Perú');
    expect(firstBody.Content.Simple.Body.Text.Data).not.toContain('2026-12-09T02:30:00.000Z');
    expect(firstBody.Content.Simple.Body.Html.Data).toContain('<html lang="es">');
    expect(firstBody.Content.Simple.Body.Html.Data).toContain('ABC-123');
    expect(firstBody.Content.Simple.Body.Html.Data).toContain('hora de Perú');
    expect(formatFromAddress('no-reply@farmafind.click')).toBe('FarmaFind <no-reply@farmafind.click>');
    expect(formatPeruDateTime(expiresAt)).toContain('21:30');

    // Con Reply-To y ConfigurationSetName opcionales configurados -> sí se incluyen
    const optCfg = loadExternalServicesConfig({
      FARMAFIND_MAIL_PROVIDER: 'ses',
      AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'AKIAFAKETESTKEY00001',
      AWS_SECRET_ACCESS_KEY: 'secret-fake-key-never-logged-12345',
      FARMAFIND_SES_FROM: 'no-reply@farmafind.click',
      FARMAFIND_SES_REPLY_TO: 'soporte@farmafind.click',
      FARMAFIND_SES_CONFIGURATION_SET: 'farmafind-transactional',
    });
    const optDelivery = selectEmailDelivery(
      optCfg.mail,
      store,
      new LoggedNoopEmailDelivery(() => undefined),
      transport as unknown as typeof fetch,
    );
    await optDelivery.deliver({
      kind: 'VERIFICAR_CORREO',
      to: 'prueba2@example.test',
      code: 'XYZ-789',
      expiresAt,
      sourceIp: '203.0.113.5',
    });
    const secondBody = JSON.parse(String((transport.mock.calls[1]?.[1] as RequestInit)?.body ?? '{}'));
    expect(secondBody.ReplyToAddresses).toEqual(['soporte@farmafind.click']);
    expect(secondBody.ConfigurationSetName).toBe('farmafind-transactional');
  });

  it('FARMAFIND_SES_SANDBOX fue retirado de .env.example y deploy/.env.production.example', () => {
    const envExample = readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
    const prodExample = readFileSync(path.join(REPO_ROOT, 'deploy/.env.production.example'), 'utf8');
    expect(envExample).not.toContain('FARMAFIND_SES_SANDBOX');
    expect(prodExample).not.toContain('FARMAFIND_SES_SANDBOX');
  });
});
