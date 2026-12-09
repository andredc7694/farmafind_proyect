/**
 * Spec 030 (F09.1 — D-04 A): Contadores diarios compartidos y control 1 req/s multi-instancia.
 * - Usa Redis (INCRBY + EXPIREAT al cierre del día UTC) sin importar el paquete 'redis' directamente
 *   para respetar los límites modulares del proyecto.
 * - Política fail-closed: si Redis falla o vence el timeout, devuelve allowed=false (cae a simulado).
 */
export type ExternalServiceName = 'mail' | 'maps' | 'ai' | 'import_ai';

export interface QuotaDecision {
  readonly allowed: boolean;
  readonly used: number;
  readonly limit: number;
  readonly remaining: number;
  readonly resetAtUtc: string;
}

export interface DailyQuotaStore {
  consume(service: ExternalServiceName, unit: string, amount: number, limit: number): Promise<QuotaDecision>;
  record(service: ExternalServiceName, unit: string, amount: number): Promise<number>;
  acquireSecondSlot(service: ExternalServiceName, ttlMs?: number): Promise<boolean>;
  acquireCooldown(scope: string, keyHash: string, ttlSeconds: number): Promise<boolean>;
  consumeWindow(scope: string, keyHash: string, windowSeconds: number, limit: number): Promise<boolean>;
  getCachedJson<T>(key: string): Promise<T | null>;
  setCachedJson(key: string, value: unknown, ttlSeconds: number): Promise<void>;
}

export interface RedisLikeClient {
  readonly isOpen?: boolean;
  incrBy(key: string, increment: number): Promise<number>;
  expireAt(key: string, timestamp: number): Promise<unknown>;
  set(key: string, value: string, options?: { NX?: boolean; PX?: number; EX?: number }): Promise<string | null>;
  get(key: string): Promise<string | null>;
}

function utcDayInfo(now: Date): { readonly dayKey: string; readonly expireAtSec: number; readonly resetIso: string } {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const endOfDayMs = Date.UTC(y, now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  return {
    dayKey: `${y}-${m}-${d}`,
    expireAtSec: Math.floor(endOfDayMs / 1000) + 60,
    resetIso: new Date(endOfDayMs).toISOString(),
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Quota store timeout')), timeoutMs);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export class RedisDailyQuotaStore implements DailyQuotaStore {
  constructor(
    private readonly client: RedisLikeClient | null,
    private readonly clock: { now(): Date } = { now: () => new Date() },
    private readonly timeoutMs = 300
  ) {}

  private key(service: ExternalServiceName, unit: string, dayKey: string): string {
    return `ff:quota:${service}:${unit}:${dayKey}`;
  }

  async consume(service: ExternalServiceName, unit: string, amount: number, limit: number): Promise<QuotaDecision> {
    const { dayKey, expireAtSec, resetIso } = utcDayInfo(this.clock.now());
    if (!Number.isInteger(amount) || amount < 1 || !Number.isInteger(limit) || limit < 1) {
      return { allowed: false, used: limit, limit: Math.max(0, limit), remaining: 0, resetAtUtc: resetIso };
    }
    if (!this.client || this.client.isOpen === false) {
      return { allowed: false, used: limit, limit, remaining: 0, resetAtUtc: resetIso };
    }
    const k = this.key(service, unit, dayKey);
    try {
      const next = await withTimeout(this.client.incrBy(k, amount), this.timeoutMs);
      if (next === amount) {
        await withTimeout(this.client.expireAt(k, expireAtSec), this.timeoutMs);
      }
      if (next > limit) {
        return { allowed: false, used: next, limit, remaining: 0, resetAtUtc: resetIso };
      }
      return { allowed: true, used: next, limit, remaining: Math.max(0, limit - next), resetAtUtc: resetIso };
    } catch {
      return { allowed: false, used: limit, limit, remaining: 0, resetAtUtc: resetIso };
    }
  }

  async record(service: ExternalServiceName, unit: string, amount: number): Promise<number> {
    if (!Number.isInteger(amount) || amount < 1 || !this.client || this.client.isOpen === false) return 0;
    const { dayKey, expireAtSec } = utcDayInfo(this.clock.now());
    const k = this.key(service, unit, dayKey);
    try {
      const next = await withTimeout(this.client.incrBy(k, amount), this.timeoutMs);
      if (next === amount) await withTimeout(this.client.expireAt(k, expireAtSec), this.timeoutMs);
      return next;
    } catch {
      return 0;
    }
  }

  async acquireSecondSlot(service: ExternalServiceName, ttlMs = 1000): Promise<boolean> {
    if (!this.client || this.client.isOpen === false) return false;
    const k = `ff:rate:${service}:1s`;
    try {
      const result = await withTimeout(this.client.set(k, '1', { NX: true, PX: ttlMs }), this.timeoutMs);
      return result === 'OK';
    } catch {
      return false;
    }
  }

  /** Bloqueo atómico de enfriamiento en Redis (fail-closed): true solo si no existía en la ventana ttlSeconds. */
  async acquireCooldown(scope: string, keyHash: string, ttlSeconds: number): Promise<boolean> {
    if (!this.client || this.client.isOpen === false || !Number.isInteger(ttlSeconds) || ttlSeconds < 1) {
      return false;
    }
    const k = `ff:cd:${scope}:${keyHash}`;
    try {
      const result = await withTimeout(this.client.set(k, '1', { NX: true, EX: ttlSeconds }), this.timeoutMs);
      return result === 'OK';
    } catch {
      return false;
    }
  }

  /** Contador atómico por ventana temporal compartida en Redis (fail-closed): true si el conteo <= limit. */
  async consumeWindow(scope: string, keyHash: string, windowSeconds: number, limit: number): Promise<boolean> {
    if (
      !this.client ||
      this.client.isOpen === false ||
      !Number.isInteger(windowSeconds) ||
      windowSeconds < 1 ||
      !Number.isInteger(limit) ||
      limit < 1
    ) {
      return false;
    }
    const nowSec = Math.floor(this.clock.now().getTime() / 1000);
    const bucket = Math.floor(nowSec / windowSeconds);
    const expireAtSec = (bucket + 1) * windowSeconds + 60;
    const k = `ff:win:${scope}:${keyHash}:${bucket}`;
    try {
      const next = await withTimeout(this.client.incrBy(k, 1), this.timeoutMs);
      if (next === 1) {
        await withTimeout(this.client.expireAt(k, expireAtSec), this.timeoutMs);
      }
      return next <= limit;
    } catch {
      return false;
    }
  }

  async getCachedJson<T>(key: string): Promise<T | null> {
    if (!this.client || this.client.isOpen === false) return null;
    try {
      const raw = await withTimeout(this.client.get(`ff:extcache:${key}`), this.timeoutMs);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setCachedJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.client || this.client.isOpen === false || ttlSeconds < 1) return;
    try {
      await withTimeout(this.client.set(`ff:extcache:${key}`, JSON.stringify(value), { EX: ttlSeconds }), this.timeoutMs);
    } catch {
      // Fallo de caché nunca detiene el flujo.
    }
  }
}

/** Almacén en memoria exclusivamente para pruebas unitarias aisladas (nunca en producción multi-instancia). */
export class InMemoryDailyQuotaStore implements DailyQuotaStore {
  private readonly counters = new Map<string, number>();
  private readonly slots = new Map<string, number>();
  private readonly cache = new Map<string, { expiresAt: number; value: unknown }>();

  constructor(private readonly clock: { now(): Date } = { now: () => new Date() }) {}

  async consume(service: ExternalServiceName, unit: string, amount: number, limit: number): Promise<QuotaDecision> {
    const { dayKey, resetIso } = utcDayInfo(this.clock.now());
    const k = `${service}:${unit}:${dayKey}`;
    const next = (this.counters.get(k) ?? 0) + amount;
    this.counters.set(k, next);
    if (next > limit) {
      return { allowed: false, used: next, limit, remaining: 0, resetAtUtc: resetIso };
    }
    return { allowed: true, used: next, limit, remaining: Math.max(0, limit - next), resetAtUtc: resetIso };
  }

  async record(service: ExternalServiceName, unit: string, amount: number): Promise<number> {
    const { dayKey } = utcDayInfo(this.clock.now());
    const k = `${service}:${unit}:${dayKey}`;
    const next = (this.counters.get(k) ?? 0) + amount;
    this.counters.set(k, next);
    return next;
  }

  async acquireSecondSlot(service: ExternalServiceName, ttlMs = 1000): Promise<boolean> {
    const nowMs = this.clock.now().getTime();
    const until = this.slots.get(service) ?? 0;
    if (nowMs < until) return false;
    this.slots.set(service, nowMs + ttlMs);
    return true;
  }

  async acquireCooldown(scope: string, keyHash: string, ttlSeconds: number): Promise<boolean> {
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1) return false;
    const nowMs = this.clock.now().getTime();
    const k = `cd:${scope}:${keyHash}`;
    const until = this.slots.get(k) ?? 0;
    if (nowMs < until) return false;
    this.slots.set(k, nowMs + ttlSeconds * 1000);
    return true;
  }

  async consumeWindow(scope: string, keyHash: string, windowSeconds: number, limit: number): Promise<boolean> {
    if (!Number.isInteger(windowSeconds) || windowSeconds < 1 || !Number.isInteger(limit) || limit < 1) return false;
    const bucket = Math.floor(Math.floor(this.clock.now().getTime() / 1000) / windowSeconds);
    const k = `win:${scope}:${keyHash}:${bucket}`;
    const next = (this.counters.get(k) ?? 0) + 1;
    this.counters.set(k, next);
    return next <= limit;
  }

  async getCachedJson<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);
    if (!entry || entry.expiresAt <= this.clock.now().getTime()) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async setCachedJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    this.cache.set(key, { expiresAt: this.clock.now().getTime() + ttlSeconds * 1000, value });
  }
}
