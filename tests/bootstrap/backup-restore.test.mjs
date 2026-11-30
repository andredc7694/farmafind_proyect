import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RETENTION_LIMITS,
  decryptBuffer,
  encryptBuffer,
  parseEncryptionKey,
  pruneBackups,
  runBackup,
} from '../../scripts/db/backup.mjs';
import { runRestore } from '../../scripts/db/restore.mjs';

describe('scripts/db/backup.mjs y restore.mjs (Spec 029 — D-07 local)', () => {
  const keyHex = randomBytes(32).toString('hex');

  it('cifra y descifra con AES-256-GCM y detecta cualquier alteración del archivo', () => {
    const key = parseEncryptionKey({ FF_BACKUP_ENCRYPTION_KEY: keyHex });
    const raw = Buffer.from('PGDMP-contenido-de-prueba-farmafind');
    const enc = encryptBuffer(raw, key);
    expect(enc.equals(raw)).toBe(false);
    expect(decryptBuffer(enc, key).equals(raw)).toBe(true);

    const tampered = Buffer.from(enc);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => decryptBuffer(tampered, key)).toThrow();
    expect(() => parseEncryptionKey({ FF_BACKUP_ENCRYPTION_KEY: 'corto' })).toThrow(/64 caracteres/);
  });

  it('aplica la retención exacta 7 diarios + 4 semanales + 3 mensuales (D-07 = A)', () => {
    expect(RETENTION_LIMITS).toEqual({ daily: 7, weekly: 4, monthly: 3 });
    const dir = mkdtempSync(path.join(tmpdir(), 'ff-ret-'));
    try {
      const seed = (tier, count) => {
        for (let i = 1; i <= count; i++) {
          const stamp = `202611${String(i).padStart(2, '0')}T020000Z`;
          const base = path.join(dir, `farmafind_prod_${tier}_${stamp}`);
          writeFileSync(`${base}.dump.enc`, 'x');
          writeFileSync(`${base}.manifest.json`, '{}');
        }
      };
      seed('daily', 10);
      seed('weekly', 6);
      seed('monthly', 5);

      const removed = pruneBackups(dir);
      expect(removed).toHaveLength(3 + 2 + 2);
      const remaining = readdirSync(dir).filter(f => f.endsWith('.dump.enc'));
      expect(remaining.filter(f => f.includes('_daily_'))).toHaveLength(7);
      expect(remaining.filter(f => f.includes('_weekly_'))).toHaveLength(4);
      expect(remaining.filter(f => f.includes('_monthly_'))).toHaveLength(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('bloquea respaldo y restauración sobre farmafind_f01_test y bases DEMO', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ff-guard-'));
    try {
      expect(() =>
        runBackup({
          args: { dryRun: true, tier: 'daily', outDir: dir },
          env: {
            DATABASE_BACKUP_URL: 'postgresql://ff_mig:secret@127.0.0.1:5432/farmafind_f01_test',
            FF_BACKUP_ENCRYPTION_KEY: keyHex,
          },
          protectedRoots: [],
          log: () => {},
        })
      ).toThrow(/base protegida/);

      await expect(
        runRestore({
          args: { file: path.join(dir, 'x.dump.enc'), updateEnvTarget: false, dryRun: true },
          env: {
            DATABASE_RESTORE_URL: 'postgresql://ff_mig:secret@127.0.0.1:5432/farmafind_f01_test_d0570879cf41',
            FF_BACKUP_ENCRYPTION_KEY: keyHex,
          },
          protectedRoots: [],
          log: () => {},
        })
      ).rejects.toThrow(/base protegida/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ejecuta backup cifrado + restore dry-run validando SHA-256 sin dejar dump en claro', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ff-bkp-'));
    try {
      const result = runBackup({
        args: { dryRun: false, tier: 'daily', outDir: dir },
        env: {
          DATABASE_BACKUP_URL: 'postgresql://ff_mig:secret@db.internal:5432/farmafind_prod',
          FF_BACKUP_ENCRYPTION_KEY: keyHex,
        },
        protectedRoots: [],
        dumpFn: () => Buffer.from('PGDMP-simulado-123456'),
        log: () => {},
      });
      expect(existsSync(result.encPath)).toBe(true);
      expect(existsSync(result.manifestPath)).toBe(true);
      expect(readdirSync(dir).some(f => f.endsWith('.dump'))).toBe(false);

      const restored = await runRestore({
        args: { file: result.encPath, updateEnvTarget: false, dryRun: true },
        env: {
          DATABASE_RESTORE_URL: 'postgresql://ff_mig:secret@db.internal:5432/farmafind_restore_drill',
          FF_BACKUP_ENCRYPTION_KEY: keyHex,
        },
        protectedRoots: [],
        log: () => {},
      });
      expect(restored.verified).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
