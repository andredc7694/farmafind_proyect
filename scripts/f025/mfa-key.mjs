/** Carga o crea una sola vez una clave MFA estable (32 bytes hex) en un archivo local ignorado por Git. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const HEX64 = /^[a-f0-9]{64}$/i;

export function loadOrCreateStableMfaKey(filePath) {
  if (existsSync(filePath)) {
    const existing = readFileSync(filePath, 'utf8').trim();
    assert.match(existing, HEX64, 'Clave MFA local inválida; no se regenera automáticamente.');
    return existing;
  }
  mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const key = randomBytes(32).toString('hex');
  writeFileSync(filePath, `${key}\n`, { flag: 'wx', mode: 0o600 });
  return key;
}
