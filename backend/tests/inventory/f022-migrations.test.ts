import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const sha = (url: URL) =>
  createHash('sha256').update(readFileSync(url, 'utf8').replaceAll('\r\n', '\n')).digest('hex').toUpperCase();

const APPROVED: ReadonlyArray<readonly [string, string, string]> = [
  ['../../migrations/f02/007_product_identity.sql', '../../../specs/020-f022-identidad-producto-catalogo/sql/f02_007_product_identity.sql',
    'E3887FDC855514CEB9C9173441BDAB2DD42F1E340B0BE46CC3BEC7B8C196BCD3'],
  ['../../migrations/f02/008_catalog_proposals.sql', '../../../specs/020-f022-identidad-producto-catalogo/sql/f02_008_catalog_proposals.sql',
    '44A92814B8B2EFCEE56B1C701165EA416A45F0466E8430D33825BCE1EC0ED698'],
  ['../../migrations/f03/004_public_search_identity.sql', '../../../specs/020-f022-identidad-producto-catalogo/sql/f03_004_public_search_identity.sql',
    '3EDF5C02F3A781F8F4E9D2560B6CA4C53E76FA53116BB93863CF8E3428988B45'],
  ['../../migrations/f07/011_search_identity_location.sql', '../../../specs/020-f022-identidad-producto-catalogo/sql/f07_011_search_identity_location.sql',
    '9AFE188400AFF77F65A4AEB2B34C9377D6958FBF22E94B35E0297BE7739B8E58'],
];

describe('F02.2 · migraciones aprobadas (copia literal y SHA-256)', () => {
  it('los 4 SQL en backend/migrations son copia literal de los aprobados por Andre el 2026-11-29', () => {
    for (const [dest, src, expectedSha] of APPROVED) {
      const destUrl = new URL(dest, import.meta.url);
      const srcUrl = new URL(src, import.meta.url);
      expect(readFileSync(destUrl)).toEqual(readFileSync(srcUrl));
      expect(sha(destUrl)).toBe(expectedSha);
    }
  });

  it('008 no usa BYPASSRLS ni otorga escritura directa del catálogo a f01_runtime', () => {
    const text = readFileSync(new URL('../../migrations/f02/008_catalog_proposals.sql', import.meta.url), 'utf8')
      .replace(/--[^\n]*/g, '');
    expect(text).not.toMatch(/\bBYPASSRLS\b(?<!NOBYPASSRLS)/);
    expect(text).toMatch(/CREATE ROLE f022_catalog NOLOGIN NOSUPERUSER NOBYPASSRLS/);
    expect(text).not.toMatch(/GRANT\s+(INSERT|UPDATE|DELETE|ALL)[^;]*f02\.medicamento\s+TO\s+f01_runtime/i);
  });
});
