import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createLocalIdentityApp } from '../../src/identity-app.js';
import { loadApprovedFichasCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

describe('Spec 035 · empaquetado de fichas-aprobadas.json en imagen/build y log de arranque', () => {
  it('backend/Dockerfile.production copia backend/src/modules/asistente-ia/data a ./backend/dist/modules/asistente-ia/data', () => {
    const dockerfilePath = path.join(ROOT, 'backend/Dockerfile.production');
    const dockerfile = readFileSync(dockerfilePath, 'utf8');
    expect(dockerfile).toMatch(
      /COPY\s+--from=build\s+--chown=farmafind:farmafind\s+\/workspace\/backend\/src\/modules\/asistente-ia\/data\s+\.\/backend\/dist\/modules\/asistente-ia\/data/,
    );
  });

  it('si existe el build compilado en backend/dist, incluye backend/dist/modules/asistente-ia/data/fichas-aprobadas.json válido', () => {
    const distCatalogJs = path.join(ROOT, 'backend/dist/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js');
    const distFichasJson = path.join(ROOT, 'backend/dist/modules/asistente-ia/data/fichas-aprobadas.json');
    if (existsSync(distCatalogJs)) {
      expect(existsSync(distFichasJson)).toBe(true);
      const catalog = loadApprovedFichasCatalog({
        productionMode: true,
        filePath: distFichasJson,
        now: () => new Date('2026-12-08T18:00:00.000Z'),
      });
      expect(catalog.counts).toEqual({ medicamentos: 26, sintomas: 10 });
    }
  });

  it('al arrancar registra solo conteos numéricos de fichas cargadas sin datos sensibles', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const pool = () => ({
      query: async () => ({ rows: [{ rolsuper: false, rolbypassrls: false, permitted: true, forbidden: false }] }),
      connect: async () => { throw new Error('No se debe conectar en esta prueba'); },
      end: async () => undefined,
    });
    const composed = await createLocalIdentityApp({
      authDatabaseUrl: 'TEST-AUTH',
      tenantDatabaseUrl: 'TEST-RUNTIME',
      csrfKey: Buffer.alloc(32, 1),
      abuseKey: Buffer.alloc(32, 2),
      allowedOrigin: 'http://127.0.0.1:5173',
      cookieSecure: false,
      search: {
        redisUrl: 'redis://127.0.0.1:56378',
        cacheTtlSeconds: 60,
        cacheTimeoutMs: 50,
        candidateLimit: 20,
      },
    }, pool);
    try {
      const fichaLogs = logSpy.mock.calls.map(args => String(args[0] ?? '')).filter(line => line.includes('FarmaIA fichas cargadas:'));
      expect(fichaLogs).toEqual(['FarmaIA fichas cargadas: total=36 medicamentos=26 sintomas=10']);
    } finally {
      await composed.close();
      logSpy.mockRestore();
    }
  });
});
