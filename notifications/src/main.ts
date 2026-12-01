import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { Pool } from 'pg';
import { createApp } from './app.js';
import { validateConfig, validateF05Config } from './config/index.js';
import { PgApplicationEventRepository } from './events/application-repository.js';
import { ProcessEvent } from './events/process-event.js';
import { PgEventRepository } from './events/repository.js';

function loadProductionNotificationsConfig(env: NodeJS.ProcessEnv) {
  const required = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`Notificaciones (producción): falta la variable obligatoria ${name}`);
    return value;
  };
  const host = required('HOST');
  const port = Number(required('PORT'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Notificaciones (producción): PORT debe ser un entero entre 1 y 65535');
  }
  const databaseUrl = required('F05_DATABASE_URL');
  let parsedDb: URL;
  try {
    parsedDb = new URL(databaseUrl);
  } catch {
    throw new Error('Notificaciones (producción): F05_DATABASE_URL no es una URL válida');
  }
  if (!['postgres:', 'postgresql:'].includes(parsedDb.protocol) || !parsedDb.hostname || !parsedDb.pathname.slice(1)) {
    throw new Error('Notificaciones (producción): F05_DATABASE_URL debe usar postgresql:// con host y base');
  }
  const hmacSecret = required('F05_HMAC_SECRET');
  if (hmacSecret.length < 32) {
    throw new Error('Notificaciones (producción): F05_HMAC_SECRET debe tener al menos 32 caracteres');
  }
  const retentionDays = Number(env.F025_NOTIFICATION_RETENTION_DAYS ?? '30');
  if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365) {
    throw new Error('Notificaciones (producción): F025_NOTIFICATION_RETENTION_DAYS debe estar entre 1 y 365');
  }
  return { host, port, databaseUrl, hmacSecret, retentionDays };
}

const isProduction = process.env.APP_MODE === 'production' || process.env.NODE_ENV === 'production';

if (isProduction) {
  let prod;
  try {
    prod = loadProductionNotificationsConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuración de notificaciones inválida');
    process.exit(1);
  }
  const pool = new Pool({ connectionString: prod.databaseUrl, max: 6 });
  const events = {
    processor: new ProcessEvent(new PgEventRepository(pool), { now: () => new Date() }),
    secret: prod.hmacSecret,
    applicationRepository: new PgApplicationEventRepository(pool, prod.retentionDays),
  };
  const server = createApp(events).listen(prod.port, prod.host, () => {
    console.log(`farmafind-notifications production: http://${prod.host}:${prod.port}/health`);
  });
  server.on('error', error => { console.error(`Notificaciones: ${error.message}`); process.exitCode = 1; });
  const stop = () => server.close(() => void pool.end());
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} else {
  const file = new URL('../.env.local', import.meta.url);
  let config;
  try {
    const env = parseEnv(readFileSync(file, 'utf8'));
    config = env.APP_MODE === 'notifications'
      ? validateF05Config(env, [5173, 4173, 3000])
      : validateConfig(env, [5173, 4173, 3000]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuración inválida');
    process.exitCode = 1;
    throw error;
  }
  const pool = config.mode === 'notifications' ? new Pool({ connectionString: config.databaseUrl, max: 4 }) : null;
  const applicationTest = config.mode === 'notifications' &&
    /^\/farmafind_f01_test_[a-f0-9]{12}$/.test(new URL(config.databaseUrl).pathname);
  const retentionDays = Number(process.env.F025_NOTIFICATION_RETENTION_DAYS ?? '30');
  if (applicationTest && (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365)) {
    throw new Error('F02.5: retención TEST inválida');
  }
  const events = config.mode === 'notifications'
    ? {
        processor: new ProcessEvent(new PgEventRepository(pool!), { now: () => new Date() }),
        secret: config.hmacSecret,
        applicationRepository: applicationTest ? new PgApplicationEventRepository(pool!, retentionDays) : undefined,
      }
    : undefined;
  const server = createApp(events).listen(config.port, config.host, () => {
    console.log(`farmafind-notifications bootstrap: http://${config.host}:${config.port}/health`);
  });
  server.on('error', error => { console.error(`Notificaciones: ${error.message}`); process.exitCode = 1; });
  const stop = () => server.close(() => void pool?.end());
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
