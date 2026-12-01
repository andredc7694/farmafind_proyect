import { describe, expect, it } from 'vitest';
import { RedisPublicRateLimit, type RedisRateLimitClient } from '../../src/modules/busqueda/presentation/public-rate-limit.js';

function createSharedRedis(): RedisRateLimitClient & { fail: boolean } {
  const counts = new Map<string, number>();
  return {
    isOpen: true,
    fail: false,
    async incr(key: string) {
      if (this.fail) throw new Error('ECONNREFUSED');
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
    async pExpire() {
      if (this.fail) throw new Error('ECONNREFUSED');
      return 1;
    },
  };
}

describe('Spec 031 — Límite de peticiones compartido en Redis con caída a memoria (T003)', () => {
  it('dos instancias de la API comparten el mismo límite exacto en Redis', async () => {
    const sharedRedis = createSharedRedis();
    const now = 1_764_500_000_000;
    const instanceA = new RedisPublicRateLimit(sharedRedis, 'search', 3, 60_000);
    const instanceB = new RedisPublicRateLimit(sharedRedis, 'search', 3, 60_000);

    expect((await instanceA.allow('203.0.113.10', now)).allowed).toBe(true);
    expect((await instanceB.allow('203.0.113.10', now + 100)).allowed).toBe(true);
    expect((await instanceA.allow('203.0.113.10', now + 200)).allowed).toBe(true);
    const blocked = await instanceB.allow('203.0.113.10', now + 300);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThanOrEqual(1);
  });

  it('si Redis cae, cada instancia degrada automáticamente al límite en memoria sin romper el servicio', async () => {
    const sharedRedis = createSharedRedis();
    sharedRedis.fail = true;
    const now = 1_764_500_000_000;
    const instanceA = new RedisPublicRateLimit(sharedRedis, 'search', 2, 60_000);

    expect((await instanceA.allow('198.51.100.5', now)).allowed).toBe(true);
    expect((await instanceA.allow('198.51.100.5', now + 100)).allowed).toBe(true);
    expect((await instanceA.allow('198.51.100.5', now + 200)).allowed).toBe(false);
  });
});
