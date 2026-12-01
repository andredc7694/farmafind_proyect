export interface RateLimitResult {
  readonly allowed: boolean;
  readonly retryAfter: number;
}

export interface PublicRateLimit {
  allow(key: string, now?: number): RateLimitResult | Promise<RateLimitResult>;
}

export interface RedisRateLimitClient {
  readonly isOpen?: boolean;
  incr(key: string): Promise<number>;
  pExpire(key: string, milliseconds: number): Promise<unknown>;
  pTTL?(key: string): Promise<number>;
}

export class InMemoryPublicRateLimit implements PublicRateLimit {
  private readonly windows = new Map<string, { start: number; count: number }>();
  constructor(private readonly maximum = 60, private readonly windowMs = 60_000) {}
  allow(key: string, now = Date.now()): RateLimitResult {
    const current = this.windows.get(key);
    if (!current || now - current.start >= this.windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      return { allowed: true, retryAfter: 0 };
    }
    current.count += 1;
    return {
      allowed: current.count <= this.maximum,
      retryAfter: Math.max(1, Math.ceil((this.windowMs - (now - current.start)) / 1000)),
    };
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Rate limit Redis timeout')), timeoutMs);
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

/**
 * Spec 031 (F092-FR-003): Límite de peticiones compartido en Redis entre múltiples instancias.
 * Si Redis cae o supera el timeout, degrada automáticamente a InMemoryPublicRateLimit por instancia.
 */
export class RedisPublicRateLimit implements PublicRateLimit {
  private readonly fallback: InMemoryPublicRateLimit;

  constructor(
    private readonly client: RedisRateLimitClient | null,
    private readonly prefix: string,
    private readonly maximum = 60,
    private readonly windowMs = 60_000,
    private readonly timeoutMs = 200
  ) {
    this.fallback = new InMemoryPublicRateLimit(maximum, windowMs);
  }

  async allow(key: string, now = Date.now()): Promise<RateLimitResult> {
    if (!this.client || this.client.isOpen === false) {
      return this.fallback.allow(key, now);
    }
    const bucket = Math.floor(now / this.windowMs);
    const redisKey = `ff:rl:${this.prefix}:${key}:${bucket}`;
    try {
      const count = await withTimeout(this.client.incr(redisKey), this.timeoutMs);
      if (count === 1) {
        await withTimeout(this.client.pExpire(redisKey, this.windowMs + 1000), this.timeoutMs);
      }
      if (count <= this.maximum) {
        return { allowed: true, retryAfter: 0 };
      }
      const remainingMs = this.windowMs - (now % this.windowMs);
      return { allowed: false, retryAfter: Math.max(1, Math.ceil(remainingMs / 1000)) };
    } catch {
      return this.fallback.allow(key, now);
    }
  }
}
