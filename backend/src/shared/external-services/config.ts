/**
 * Spec 030 (F09.1): Configuración centralizada de servicios externos por variables de entorno.
 * Todos los interruptores arrancan apagados ('mock') por defecto -> costo US$0 en TEST/DEMO.
 * Nunca imprime ni serializa claves en mensajes de error.
 */
export type MailProviderKind = 'mock' | 'ses';
export type MapsProviderKind = 'mock' | 'osm';
export type AiProviderKind = 'mock' | 'gemini';

export interface MailServiceConfig {
  readonly provider: MailProviderKind;
  readonly awsRegion: string | null;
  readonly awsAccessKeyId: string | null;
  readonly awsSecretAccessKey: string | null;
  readonly fromAddress: string | null;
  readonly replyToAddress: string | null;
  readonly configurationSetName: string | null;
  readonly dailyLimit: number;
  readonly destinationCooldownSeconds: number;
  readonly destinationHourlyLimit: number;
  readonly ipHourlyLimit: number;
  readonly timeoutMs: number;
}

export interface MapsServiceConfig {
  readonly provider: MapsProviderKind;
  readonly defaultCity: string;
  readonly contactEmail: string | null;
  readonly dailyLimit: number;
  readonly timeoutMs: number;
  readonly cacheTtlSeconds: number;
}

export interface AiServiceConfig {
  readonly provider: AiProviderKind;
  readonly apiKey: string | null;
  readonly model: string;
  readonly dailyCallLimit: number;
  readonly dailyTokenLimit: number;
  readonly timeoutMs: number;
  readonly maxConcurrency: number;
}

export interface ImportAiServiceConfig {
  readonly provider: AiProviderKind;
  readonly apiKey: string | null;
  readonly model: string;
  readonly dailyCallLimit: number;
  readonly dailyTokenLimit: number;
  readonly timeoutMs: number;
}

export interface ExternalServicesConfig {
  readonly mail: MailServiceConfig;
  readonly maps: MapsServiceConfig;
  readonly ai: AiServiceConfig;
  readonly importAi: ImportAiServiceConfig;
}

function positiveInt(raw: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name}: valor entero fuera de rango (${min}..${max})`);
  }
  return parsed;
}

function clean(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export function loadExternalServicesConfig(env: NodeJS.ProcessEnv = process.env): ExternalServicesConfig {
  const mailRaw = (env.FARMAFIND_MAIL_PROVIDER ?? 'mock').trim().toLowerCase();
  if (mailRaw !== 'mock' && mailRaw !== 'ses') {
    throw new Error('FARMAFIND_MAIL_PROVIDER inválido (use mock o ses)');
  }
  const replyToAddress = clean(env.FARMAFIND_SES_REPLY_TO);
  if (replyToAddress && (!replyToAddress.includes('@') || /\s/u.test(replyToAddress))) {
    throw new Error('FARMAFIND_SES_REPLY_TO inválido');
  }
  const configurationSetName = clean(env.FARMAFIND_SES_CONFIGURATION_SET);
  if (configurationSetName && !/^[A-Za-z0-9_-]{1,64}$/u.test(configurationSetName)) {
    throw new Error('FARMAFIND_SES_CONFIGURATION_SET inválido');
  }
  const mail: MailServiceConfig = {
    provider: mailRaw,
    awsRegion: clean(env.AWS_REGION),
    awsAccessKeyId: clean(env.AWS_ACCESS_KEY_ID),
    awsSecretAccessKey: clean(env.AWS_SECRET_ACCESS_KEY),
    fromAddress: clean(env.FARMAFIND_SES_FROM),
    replyToAddress,
    configurationSetName,
    dailyLimit: positiveInt(env.FARMAFIND_MAIL_DAILY_LIMIT, 200, 1, 10_000, 'FARMAFIND_MAIL_DAILY_LIMIT'),
    destinationCooldownSeconds: positiveInt(env.FARMAFIND_MAIL_DEST_COOLDOWN_SEC, 60, 1, 3_600, 'FARMAFIND_MAIL_DEST_COOLDOWN_SEC'),
    destinationHourlyLimit: positiveInt(env.FARMAFIND_MAIL_DEST_HOURLY_LIMIT, 5, 1, 100, 'FARMAFIND_MAIL_DEST_HOURLY_LIMIT'),
    ipHourlyLimit: positiveInt(env.FARMAFIND_MAIL_IP_HOURLY_LIMIT, 10, 1, 500, 'FARMAFIND_MAIL_IP_HOURLY_LIMIT'),
    timeoutMs: positiveInt(env.FARMAFIND_MAIL_TIMEOUT_MS, 5000, 500, 10_000, 'FARMAFIND_MAIL_TIMEOUT_MS'),
  };

  const mapsRaw = (env.FARMAFIND_MAPS_PROVIDER ?? 'mock').trim().toLowerCase();
  if (mapsRaw !== 'mock' && mapsRaw !== 'osm') {
    throw new Error('FARMAFIND_MAPS_PROVIDER inválido (use mock o osm)');
  }
  const maps: MapsServiceConfig = {
    provider: mapsRaw,
    defaultCity: (clean(env.FARMAFIND_MAPS_DEFAULT_CITY) ?? 'huamanga').toLowerCase(),
    contactEmail: clean(env.FARMAFIND_NOMINATIM_CONTACT_EMAIL),
    dailyLimit: positiveInt(env.FARMAFIND_MAPS_DAILY_LIMIT, 500, 1, 10_000, 'FARMAFIND_MAPS_DAILY_LIMIT'),
    timeoutMs: positiveInt(env.FARMAFIND_MAPS_TIMEOUT_MS, 4000, 500, 10_000, 'FARMAFIND_MAPS_TIMEOUT_MS'),
    cacheTtlSeconds: positiveInt(env.FARMAFIND_MAPS_CACHE_TTL_SEC, 86_400, 60, 604_800, 'FARMAFIND_MAPS_CACHE_TTL_SEC'),
  };

  const aiRaw = (env.FARMAFIND_AI_PROVIDER ?? 'mock').trim().toLowerCase();
  if (aiRaw !== 'mock' && aiRaw !== 'gemini') {
    throw new Error('FARMAFIND_AI_PROVIDER inválido (use mock o gemini)');
  }
  const model = clean(env.GEMINI_MODEL) ?? 'gemini-3.5-flash-lite';
  if (!/^gemini-[a-z0-9.-]+$/u.test(model)) {
    throw new Error('GEMINI_MODEL inválido');
  }
  const ai: AiServiceConfig = {
    provider: aiRaw,
    apiKey: clean(env.GEMINI_API_KEY),
    model,
    dailyCallLimit: positiveInt(env.FARMAFIND_AI_DAILY_CALL_LIMIT, 250, 1, 10_000, 'FARMAFIND_AI_DAILY_CALL_LIMIT'),
    dailyTokenLimit: positiveInt(env.FARMAFIND_AI_DAILY_TOKEN_LIMIT, 100_000, 100, 5_000_000, 'FARMAFIND_AI_DAILY_TOKEN_LIMIT'),
    timeoutMs: positiveInt(env.FARMAFIND_AI_TIMEOUT_MS, 8000, 500, 10_000, 'FARMAFIND_AI_TIMEOUT_MS'),
    maxConcurrency: positiveInt(env.FARMAFIND_AI_MAX_CONCURRENCY, 2, 1, 10, 'FARMAFIND_AI_MAX_CONCURRENCY'),
  };

  const importAiRaw = (env.FARMAFIND_IMPORT_AI_ADVISOR ?? 'mock').trim().toLowerCase();
  if (importAiRaw !== 'mock' && importAiRaw !== 'gemini') {
    throw new Error('FARMAFIND_IMPORT_AI_ADVISOR inválido (use mock o gemini)');
  }
  const importAi: ImportAiServiceConfig = {
    provider: importAiRaw,
    apiKey: clean(env.GEMINI_API_KEY),
    model,
    dailyCallLimit: positiveInt(env.FARMAFIND_IMPORT_AI_DAILY_CALL_LIMIT, 50, 1, 10_000, 'FARMAFIND_IMPORT_AI_DAILY_CALL_LIMIT'),
    dailyTokenLimit: positiveInt(env.FARMAFIND_IMPORT_AI_DAILY_TOKEN_LIMIT, 25_000, 100, 5_000_000, 'FARMAFIND_IMPORT_AI_DAILY_TOKEN_LIMIT'),
    timeoutMs: positiveInt(env.FARMAFIND_IMPORT_AI_TIMEOUT_MS, 5000, 500, 10_000, 'FARMAFIND_IMPORT_AI_TIMEOUT_MS'),
  };

  return { mail, maps, ai, importAi };
}
