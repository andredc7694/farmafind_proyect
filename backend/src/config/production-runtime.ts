import type { Express } from 'express';

export interface ProductionApiConfig {
  readonly host: string;
  readonly port: number;
  readonly authDatabaseUrl: string;
  readonly tenantDatabaseUrl: string;
  readonly allowedOrigin: string;
  readonly csrfKey: Buffer;
  readonly abuseKey: Buffer;
  readonly mfaKey: Buffer;
  readonly cookieSecure: true;
  readonly trustProxy: 1;
  readonly redisUrl: string;
  readonly cacheTtlSeconds: number;
  readonly cacheTimeoutMs: number;
  readonly candidateLimit: number;
}

function requiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Configuración de producción incompleta: falta la variable obligatoria ${name}`);
  }
  return value;
}

function hexKey32(env: NodeJS.ProcessEnv, name: string): Buffer {
  const value = requiredEnv(env, name);
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error(`Configuración de producción inválida: ${name} debe tener exactamente 64 dígitos hexadecimales`);
  }
  return Buffer.from(value, 'hex');
}

function postgresUrl(env: NodeJS.ProcessEnv, name: string): string {
  const raw = requiredEnv(env, name);
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Configuración de producción inválida: ${name} no es una URL válida`);
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname || !parsed.pathname.slice(1)) {
    throw new Error(`Configuración de producción inválida: ${name} debe usar postgresql:// con host y base`);
  }
  return raw;
}

function redisUrlWithPassword(env: NodeJS.ProcessEnv): string {
  const raw = requiredEnv(env, 'REDIS_URL');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Configuración de producción inválida: REDIS_URL no es una URL válida');
  }
  if (!['redis:', 'rediss:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error('Configuración de producción inválida: REDIS_URL debe usar redis:// o rediss://');
  }
  if (!parsed.password) {
    throw new Error('Configuración de producción inválida: REDIS_URL debe incluir contraseña');
  }
  return raw;
}

function allowedOriginHttps(env: NodeJS.ProcessEnv): string {
  const raw = requiredEnv(env, 'FARMAFIND_ALLOWED_ORIGIN');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Configuración de producción inválida: FARMAFIND_ALLOWED_ORIGIN no es una URL válida');
  }
  if (parsed.origin !== raw) {
    throw new Error('Configuración de producción inválida: FARMAFIND_ALLOWED_ORIGIN no debe incluir ruta ni barra final');
  }
  const allowLocalHttp = env.FARMAFIND_ALLOW_LOCAL_HTTP_ORIGIN === 'true';
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !(allowLocalHttp && isLoopback && parsed.protocol === 'http:')) {
    throw new Error('Configuración de producción inválida: FARMAFIND_ALLOWED_ORIGIN debe usar https://');
  }
  return raw;
}

function intEnv(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Configuración de producción inválida: ${name} fuera de rango (${min}..${max})`);
  }
  return parsed;
}

/**
 * Valida TODA la configuración de producción desde variables de entorno (Spec 031 / F092-FR-001, FR-002).
 * Si falta una variable obligatoria, lanza un error claro antes de abrir puertos y sin imprimir secretos.
 */
export function loadProductionApiConfig(env: NodeJS.ProcessEnv = process.env): ProductionApiConfig {
  const host = requiredEnv(env, 'HOST');
  const portRaw = requiredEnv(env, 'PORT');
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Configuración de producción inválida: PORT debe ser un entero entre 1 y 65535');
  }
  return {
    host,
    port,
    authDatabaseUrl: postgresUrl(env, 'F01_AUTH_DATABASE_URL'),
    tenantDatabaseUrl: postgresUrl(env, 'F01_DATABASE_URL'),
    allowedOrigin: allowedOriginHttps(env),
    csrfKey: hexKey32(env, 'F01_CSRF_KEY_HEX'),
    abuseKey: hexKey32(env, 'F01_ABUSE_KEY_HEX'),
    mfaKey: hexKey32(env, 'F01_MFA_KEY_HEX'),
    cookieSecure: true,
    trustProxy: 1,
    redisUrl: redisUrlWithPassword(env),
    cacheTtlSeconds: intEnv(env, 'FARMAFIND_CACHE_TTL_SEC', 60, 5, 3600),
    cacheTimeoutMs: intEnv(env, 'FARMAFIND_CACHE_TIMEOUT_MS', 200, 20, 5000),
    candidateLimit: intEnv(env, 'FARMAFIND_SEARCH_CANDIDATE_LIMIT', 200, 10, 500),
  };
}

/**
 * Aplica seguridad HTTP de producción (Spec 031 / F092-FR-002):
 * - trust proxy = 1 (HTTPS asumido detrás del proxy inverso).
 * - CORS estricto exclusivamente para FARMAFIND_ALLOWED_ORIGIN.
 * - Encabezados de seguridad (HSTS, nosniff, DENY, Referrer-Policy, Permissions-Policy).
 */
export function applyProductionHttpSecurity(app: Express, allowedOrigin: string): void {
  app.set('trust proxy', 1);
  app.use((request, response, next) => {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    response.setHeader('Vary', 'Origin');

    const origin = request.header('origin');
    if (origin && origin === allowedOrigin) {
      response.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      response.setHeader('Access-Control-Allow-Credentials', 'true');
      response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-CSRF-Token,Idempotency-Key');
    }
    if (request.method === 'OPTIONS') {
      response.status(origin && origin === allowedOrigin ? 204 : 403).end();
      return;
    }
    next();
  });
}
