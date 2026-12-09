import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALWAYS_FORBIDDEN_DATABASES,
  F025_PRODUCTION_EXCLUDED,
  MIGRATION_ADVISORY_LOCK_KEY,
  MIGRATION_MANIFEST,
  SCHEMA_ORDER,
  assertTargetAllowed,
  collectProtectedDatabases,
  parseArgs,
  parseRoleSpecs,
  resolveConnectionConfig,
  runMigrations,
  verifyManifest,
} from '../../scripts/db/migrate-all.mjs';

describe('scripts/db/migrate-all.mjs (Spec 029 — Migrador único)', () => {
  it('verifica la integridad SHA-256 sobre LF de las 80 migraciones aprobadas en el repositorio', () => {
    const verified = verifyManifest();
    const total = SCHEMA_ORDER.reduce((acc, schema) => acc + verified[schema].length, 0);
    expect(total).toBe(80);
    expect(verified.f01).toHaveLength(18);
    expect(verified.f02).toHaveLength(11);
    expect(verified.f03).toHaveLength(4);
    expect(verified.f04).toHaveLength(12);
    expect(verified.f05).toHaveLength(3);
    expect(verified.f07).toHaveLength(12);
    expect(verified.f025).toHaveLength(20);
    expect(F025_PRODUCTION_EXCLUDED.size).toBe(5);
  });

  it('aborta si cualquier archivo SQL del manifiesto cambia un solo byte', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ff-mig-test-'));
    try {
      for (const schema of SCHEMA_ORDER) {
        mkdirSync(path.join(dir, schema), { recursive: true });
        for (const [filename] of MIGRATION_MANIFEST[schema]) {
          writeFileSync(path.join(dir, schema, filename), '-- alterado\n', 'utf8');
        }
      }
      expect(() => verifyManifest(dir)).toThrow(/Integridad SHA-256 fallida/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parsea flags --dry-run, --env y --provision-roles y rechaza valores inválidos', () => {
    expect(parseArgs([], {})).toEqual({ dryRun: false, provisionRoles: false, env: 'production' });
    expect(parseArgs(['--dry-run', '--env=test', '--provision-roles'], {})).toEqual({
      dryRun: true,
      provisionRoles: true,
      env: 'test',
    });
    expect(() => parseArgs(['--env=staging'], {})).toThrow(/Valor inválido/);
    expect(() => parseArgs(['--unknown'], {})).toThrow(/Argumento no reconocido/);
  });

  it('acepta conexión remota por DATABASE_MIGRATE_URL o variables PG* sin exigir 127.0.0.1 ni 55431', () => {
    const fromUrl = resolveConnectionConfig({
      DATABASE_MIGRATE_URL: 'postgresql://ff_migrator:secret@db.farmafind.internal:5432/farmafind_prod',
    });
    expect(fromUrl.host).toBe('db.farmafind.internal');
    expect(fromUrl.port).toBe(5432);
    expect(fromUrl.database).toBe('farmafind_prod');
    expect(fromUrl.user).toBe('ff_migrator');

    const fromPg = resolveConnectionConfig({
      PGHOST: '10.0.1.25',
      PGPORT: '6432',
      PGDATABASE: 'farmafind_real',
      PGUSER: 'ff_migrator',
      PGPASSWORD: 'x',
      PGSSLMODE: 'verify-full',
    });
    expect(fromPg.host).toBe('10.0.1.25');
    expect(fromPg.port).toBe(6432);
    expect(fromPg.database).toBe('farmafind_real');
    expect(fromPg.pgConfig.ssl).toEqual({ rejectUnauthorized: true });
  });

  it('bloquea farmafind_f01_test, postgres/template*, las dos bases DEMO y las bases registradas en .cache', () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'ff-cache-guard-'));
    try {
      mkdirSync(path.join(tmp, '.cache/f025-docker'), { recursive: true });
      writeFileSync(
        path.join(tmp, '.cache/f025-docker/demo.local.json'),
        JSON.stringify({ database: 'farmafind_demo_dinamica' }),
        'utf8'
      );
      const protectedDbs = collectProtectedDatabases([tmp]);
      for (const db of [
        ...ALWAYS_FORBIDDEN_DATABASES,
        'farmafind_demo_dinamica',
      ]) {
        expect(() =>
          assertTargetAllowed({
            database: db,
            user: 'ff_migrator',
            isSuper: false,
            isBypassRls: false,
            comment: null,
            env: 'production',
            protectedDatabases: protectedDbs,
          })
        ).toThrow(/base protegida/);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('en producción rechaza superusuarios, BYPASSRLS, roles de aplicación y nombres/comentarios TEST/DEMO', () => {
    const protectedDbs = new Set(ALWAYS_FORBIDDEN_DATABASES);
    expect(() =>
      assertTargetAllowed({
        database: 'farmafind_prod',
        user: 'postgres',
        isSuper: true,
        isBypassRls: false,
        comment: null,
        env: 'production',
        protectedDatabases: protectedDbs,
      })
    ).toThrow(/SUPERUSER/);
    expect(() =>
      assertTargetAllowed({
        database: 'farmafind_prod',
        user: 'ff_migrator',
        isSuper: false,
        isBypassRls: true,
        comment: null,
        env: 'production',
        protectedDatabases: protectedDbs,
      })
    ).toThrow(/BYPASSRLS/);
    expect(() =>
      assertTargetAllowed({
        database: 'farmafind_prod',
        user: 'f01_runtime',
        isSuper: false,
        isBypassRls: false,
        comment: null,
        env: 'production',
        protectedDatabases: protectedDbs,
      })
    ).toThrow(/rol de aplicación/);
    expect(() =>
      assertTargetAllowed({
        database: 'farmafind_f01_test_abcdef123456',
        user: 'ff_migrator',
        isSuper: false,
        isBypassRls: false,
        comment: null,
        env: 'production',
        protectedDatabases: protectedDbs,
      })
    ).toThrow(/--env=production/);
    expect(() =>
      assertTargetAllowed({
        database: 'farmafind_prod',
        user: 'ff_migrator',
        isSuper: false,
        isBypassRls: false,
        comment: 'FarmaFind F07 TEST efimera',
        env: 'production',
        protectedDatabases: protectedDbs,
      })
    ).toThrow(/DEMO\/TEST/);
    assert.doesNotThrow(() =>
      assertTargetAllowed({
        database: 'farmafind_prod',
        user: 'ff_migrator',
        isSuper: false,
        isBypassRls: false,
        comment: null,
        env: 'production',
        protectedDatabases: protectedDbs,
      })
    );
  });

  it('valida roles de aplicación solo desde variables de entorno con mínimo 32 caracteres', () => {
    const strong = 'a'.repeat(32);
    const valid = parseRoleSpecs({
      FF_ROLE_RUNTIME_USER: 'ff_app_runtime',
      FF_ROLE_RUNTIME_PASSWORD: strong,
      FF_ROLE_AUTH_USER: 'ff_app_auth',
      FF_ROLE_AUTH_PASSWORD: strong,
      FF_ROLE_PUBLISHER_USER: 'ff_app_pub',
      FF_ROLE_PUBLISHER_PASSWORD: strong,
      FF_ROLE_NOTIFIER_USER: 'ff_app_notif',
      FF_ROLE_NOTIFIER_PASSWORD: strong,
      FF_ROLE_EXPIRATION_USER: 'ff_app_exp',
      FF_ROLE_EXPIRATION_PASSWORD: strong,
    });
    expect(valid).toHaveLength(5);
    expect(() => parseRoleSpecs({ FF_ROLE_RUNTIME_USER: 'ff_app_runtime', FF_ROLE_RUNTIME_PASSWORD: 'short' })).toThrow(
      /mínimo 32/
    );
    expect(() => parseRoleSpecs({})).toThrow(/Faltan variables de rol/);
  });

  it('impide dos ejecuciones concurrentes mediante pg_try_advisory_lock y libera el bloqueo en finally', async () => {
    const queries = [];
    const mockClient = {
      async query(sql, values) {
        queries.push({ sql: String(sql).trim(), values });
        if (sql.includes('server_version_num')) {
          return {
            rows: [{
              database: 'farmafind_prod',
              role: 'ff_migrator',
              version_num: 180006,
              createrole_self_grant: 'set, inherit',
              rolsuper: false,
              rolbypassrls: false,
              rolcreaterole: true,
              comment: null,
            }],
          };
        }
        if (sql.includes('pg_try_advisory_lock')) {
          return { rows: [{ locked: false }] };
        }
        return { rows: [] };
      },
      async end() {},
    };

    await expect(
      runMigrations({
        args: { dryRun: false, provisionRoles: false, env: 'production' },
        env: { DATABASE_MIGRATE_URL: 'postgresql://ff_migrator:secret@db.internal:5432/farmafind_prod' },
        protectedRoots: [],
        connect: async () => mockClient,
        log: () => {},
      })
    ).rejects.toThrow(/otra ejecución concurrente/i);

    const lockCall = queries.find(q => q.sql.includes('pg_try_advisory_lock'));
    expect(lockCall?.values).toEqual([MIGRATION_ADVISORY_LOCK_KEY]);
    expect(queries.some(q => q.sql === 'BEGIN')).toBe(false);
    expect(queries.some(q => q.sql.includes('pg_advisory_unlock'))).toBe(false);
  });
});
