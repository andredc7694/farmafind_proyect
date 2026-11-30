import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_F025_CAPABILITIES,
  bootstrapPlatformAdmin,
  parseBootstrapEnv,
} from '../../scripts/db/bootstrap-platform-admin.mjs';

describe('scripts/db/bootstrap-platform-admin.mjs (Spec 029 — Bootstrap offline)', () => {
  it('valida variables de entorno, exige contraseña fuerte y nunca incluye F025_DOCUMENT_READ en producción', () => {
    expect(PRODUCTION_F025_CAPABILITIES).not.toContain('F025_DOCUMENT_READ');
    expect(PRODUCTION_F025_CAPABILITIES).toContain('F025_PHARMACY_SUSPEND');
    expect(PRODUCTION_F025_CAPABILITIES).toContain('F025_PHARMACY_REACTIVATE');

    expect(() => parseBootstrapEnv({})).toThrow(/DATABASE_BOOTSTRAP_URL/);
    expect(() =>
      parseBootstrapEnv({
        DATABASE_BOOTSTRAP_URL: 'postgresql://ff_boot:secret@db.internal:5432/farmafind_prod',
        DATABASE_AUTH_URL: 'postgresql://ff_auth:secret@db.internal:5432/farmafind_prod',
        FF_BOOTSTRAP_ADMIN_EMAIL: 'admin@farmafind.pe',
        FF_BOOTSTRAP_ADMIN_PASSWORD: 'weak',
      })
    ).toThrow(/mínimo 12/);

    const parsed = parseBootstrapEnv({
      DATABASE_BOOTSTRAP_URL: 'postgresql://ff_boot:secret@db.internal:5432/farmafind_prod',
      DATABASE_AUTH_URL: 'postgresql://ff_auth:secret@db.internal:5432/farmafind_prod',
      FF_BOOTSTRAP_ADMIN_EMAIL: 'Admin@FarmaFind.pe',
      FF_BOOTSTRAP_ADMIN_PASSWORD: 'SuperSecretPassword123',
    });
    expect(parsed.email).toBe('admin@farmafind.pe');
    expect(parsed.grantCapabilities).toBe(true);
  });

  it('nunca imprime la contraseña ni el hash en logs y exige 2FA en el primer ingreso', async () => {
    const logs = [];
    const secretPassword = 'MiClaveUltraSecreta2026';
    const userId = '11111111-2222-4333-8444-555555555555';
    const connect = async () => ({
      async query(sql) {
        const s = String(sql);
        if (s.includes('rolsuper')) {
          return { rows: [{ database: 'farmafind_prod', role: 'ff_boot', rolsuper: false, rolbypassrls: false, comment: null }] };
        }
        if (s.includes('FROM f01.usuario WHERE email_canonico')) return { rows: [] };
        if (s.includes('INSERT INTO f01.usuario')) return { rows: [{ id: userId }] };
        if (s.includes('f01.mfa_requirement()')) return { rows: [{ req: 'ENROLL' }] };
        return { rows: [] };
      },
      async end() {},
    });

    const result = await bootstrapPlatformAdmin({
      env: {
        DATABASE_BOOTSTRAP_URL: 'postgresql://ff_boot:secret@db.internal:5432/farmafind_prod',
        DATABASE_AUTH_URL: 'postgresql://ff_auth:secret@db.internal:5432/farmafind_prod',
        FF_BOOTSTRAP_ADMIN_EMAIL: 'admin@farmafind.pe',
        FF_BOOTSTRAP_ADMIN_PASSWORD: secretPassword,
      },
      protectedRoots: [],
      connect,
      hasher: { hash: async () => '$argon2id$mock-hash-value' },
      log: msg => logs.push(msg),
    });

    expect(result.targetUserId).toBe(userId);
    expect(result.userCreated).toBe(true);
    expect(result.mfaRequirement).toBe('ENROLL');
    expect(result.grantedCapabilities).toHaveLength(8);
    expect(logs.join('\n')).not.toContain(secretPassword);
    expect(logs.join('\n')).not.toContain('$argon2id$');
  });

  it('rechaza ejecutar sobre la DEMO, farmafind_f01_test o con superusuario en producción', async () => {
    const makeSuperConnect = db => async () => ({
      async query(sql) {
        if (String(sql).includes('rolsuper')) {
          return { rows: [{ database: db, role: 'postgres', rolsuper: true, rolbypassrls: true, comment: null }] };
        }
        return { rows: [] };
      },
      async end() {},
    });

    await expect(
      bootstrapPlatformAdmin({
        env: {
          DATABASE_BOOTSTRAP_URL: 'postgresql://postgres:secret@db.internal:5432/farmafind_f01_test',
          FF_BOOTSTRAP_ADMIN_USER_ID: '11111111-2222-4333-8444-555555555555',
        },
        protectedRoots: [],
        connect: makeSuperConnect('farmafind_f01_test'),
        log: () => {},
      })
    ).rejects.toThrow(/base protegida/);

    await expect(
      bootstrapPlatformAdmin({
        env: {
          DATABASE_BOOTSTRAP_URL: 'postgresql://postgres:secret@db.internal:5432/farmafind_prod',
          FF_BOOTSTRAP_ADMIN_USER_ID: '11111111-2222-4333-8444-555555555555',
        },
        protectedRoots: [],
        connect: makeSuperConnect('farmafind_prod'),
        log: () => {},
      })
    ).rejects.toThrow(/SUPERUSER/);
  });
});
