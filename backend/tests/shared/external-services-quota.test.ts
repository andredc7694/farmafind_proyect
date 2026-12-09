import { describe, expect, it } from 'vitest';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { RedisDailyQuotaStore, type RedisLikeClient } from '../../src/shared/external-services/daily-quota.js';

function createFakeSharedRedis(): RedisLikeClient {
  const counts = new Map<string, number>();
  const strings = new Map<string, string>();
  const locks = new Set<string>();
  return {
    isOpen: true,
    async incrBy(key: string, amount: number) {
      const next = (counts.get(key) ?? 0) + amount;
      counts.set(key, next);
      return next;
    },
    async expireAt() {
      return 1;
    },
    async set(key: string, value: string, options?: { NX?: boolean }) {
      if (options?.NX) {
        if (locks.has(key)) return null;
        locks.add(key);
        return 'OK';
      }
      strings.set(key, value);
      return 'OK';
    },
    async get(key: string) {
      return strings.get(key) ?? null;
    },
  };
}

describe('Spec 030 — configuración y cuota diaria compartida (multi-instancia)', () => {
  it('arranca con todos los interruptores en mock y límites D-03 A por defecto', () => {
    const cfg = loadExternalServicesConfig({});
    expect(cfg.mail.provider).toBe('mock');
    expect(cfg.mail.dailyLimit).toBe(200);
    expect(cfg.maps.provider).toBe('mock');
    expect(cfg.maps.defaultCity).toBe('huamanga');
    expect(cfg.maps.dailyLimit).toBe(500);
    expect(cfg.ai.provider).toBe('mock');
    expect(cfg.ai.model).toBe('gemini-3.5-flash-lite');
    expect(cfg.importAi.model).toBe('gemini-3.5-flash-lite');
    expect(cfg.ai.dailyCallLimit).toBe(250);
    expect(cfg.ai.dailyTokenLimit).toBe(100_000);
    expect(cfg.ai.timeoutMs).toBe(8000);
    expect(loadExternalServicesConfig({ FARMAFIND_AI_TIMEOUT_MS: '6000' }).ai.timeoutMs).toBe(6000);
  });

  it('comparte el límite diario exacto y el turno 1 req/s entre dos instancias de la API', async () => {
    const sharedRedis = createFakeSharedRedis();
    const fixedClock = { now: () => new Date('2026-11-30T15:00:00Z') };
    const instanceA = new RedisDailyQuotaStore(sharedRedis, fixedClock);
    const instanceB = new RedisDailyQuotaStore(sharedRedis, fixedClock);

    expect((await instanceA.consume('ai', 'calls', 1, 2)).allowed).toBe(true);
    expect((await instanceB.consume('ai', 'calls', 1, 2)).allowed).toBe(true);
    expect((await instanceA.consume('ai', 'calls', 1, 2)).allowed).toBe(false);

    // 1 petición por segundo compartida para Nominatim
    expect(await instanceA.acquireSecondSlot('maps', 1000)).toBe(true);
    expect(await instanceB.acquireSecondSlot('maps', 1000)).toBe(false);
  });

  it('falla cerrado (allowed=false) si Redis está caído o cerrado para degradar a simulado', async () => {
    const brokenRedis: RedisLikeClient = {
      isOpen: true,
      async incrBy() { throw new Error('ECONNREFUSED'); },
      async expireAt() { throw new Error('ECONNREFUSED'); },
      async set() { throw new Error('ECONNREFUSED'); },
      async get() { throw new Error('ECONNREFUSED'); },
    };
    const store = new RedisDailyQuotaStore(brokenRedis);
    expect((await store.consume('mail', 'emails', 1, 200)).allowed).toBe(false);
    expect(await store.acquireSecondSlot('maps')).toBe(false);
    expect((await new RedisDailyQuotaStore(null).consume('ai', 'calls', 1, 250)).allowed).toBe(false);
  });
});
