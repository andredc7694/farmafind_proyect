import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { Pool } from 'pg';
import { createApp } from './app.js';
import { validateConfig } from './config/index.js';
import { loadProductionApiConfig } from './config/production-runtime.js';
import { loadReservationConfig } from './config/reservations.js';
import { createLocalIdentityApp } from './identity-app.js';

const isProduction = process.env.APP_MODE === 'production' || process.env.NODE_ENV === 'production';

if (isProduction) {
  let prod;
  try {
    prod = loadProductionApiConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuración de producción inválida');
    process.exit(1);
  }

  const composed = await createLocalIdentityApp(
    {
      authDatabaseUrl: prod.authDatabaseUrl,
      tenantDatabaseUrl: prod.tenantDatabaseUrl,
      allowedOrigin: prod.allowedOrigin,
      csrfKey: prod.csrfKey,
      abuseKey: prod.abuseKey,
      mfaKey: prod.mfaKey,
      cookieSecure: true,
      productionMode: true,
      reservations: loadReservationConfig(process.env),
      search: {
        redisUrl: prod.redisUrl,
        cacheTtlSeconds: prod.cacheTtlSeconds,
        cacheTimeoutMs: prod.cacheTimeoutMs,
        candidateLimit: prod.candidateLimit,
      },
    },
    url => new Pool({ connectionString: url, max: 10 })
  );

  const server = composed.app.listen(prod.port, prod.host, () => {
    console.log(`farmafind-api production: http://${prod.host}:${prod.port}/health`);
  });
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    server.close(() => void composed.close());
  };
  server.on('error', async error => {
    console.error(`API: ${error.message}`);
    await composed.close();
    process.exitCode = 1;
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} else {
  const file = new URL('../.env.local', import.meta.url);
  let config;
  try {
    config = validateConfig(parseEnv(readFileSync(file, 'utf8')), [5173, 4173, 3001]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuración inválida');
    process.exitCode = 1;
    throw error;
  }
  const server = createApp().listen(config.port, config.host, () => {
    console.log(`farmafind-api bootstrap: http://${config.host}:${config.port}/health`);
  });
  server.on('error', error => { console.error(`API: ${error.message}`); process.exitCode = 1; });
  process.on('SIGINT', () => server.close());
  process.on('SIGTERM', () => server.close());
}
