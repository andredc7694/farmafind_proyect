import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadOrCreateStableMfaKey } from '../../../scripts/f025/mfa-key.mjs';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('DEMO · clave MFA estable entre reinicios', () => {
  it('crea 32 bytes hex una sola vez y reutiliza exactamente la misma clave al reiniciar', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ff-mfa-key-'));
    dirs.push(dir);
    const keyFile = path.join(dir, 'mfa-key.local.txt');

    const first = loadOrCreateStableMfaKey(keyFile);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(readFileSync(keyFile, 'utf8').trim()).toBe(first);

    const second = loadOrCreateStableMfaKey(keyFile);
    expect(second).toBe(first);
    expect(readFileSync(keyFile, 'utf8').trim()).toBe(first);
  });

  it('falla cerrado y no sobrescribe un archivo existente corrupto', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ff-mfa-key-'));
    dirs.push(dir);
    const keyFile = path.join(dir, 'mfa-key.local.txt');
    writeFileSync(keyFile, 'clave-invalida\n', 'utf8');

    expect(() => loadOrCreateStableMfaKey(keyFile)).toThrow(/inválida/);
    expect(readFileSync(keyFile, 'utf8')).toBe('clave-invalida\n');
  });
});
