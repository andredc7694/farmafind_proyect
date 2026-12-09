import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../migrations/f07/', import.meta.url);
const sql = (name: string) => readFileSync(new URL(name, dir), 'utf8').replaceAll('\r\n', '\n');
const sha = (name: string) => createHash('sha256').update(sql(name)).digest('hex').toUpperCase();

describe('F07.1 · migraciones aprobadas (sin base de datos)', () => {
  it('la carpeta F07 tiene exactamente las trece migraciones aprobadas (013: Spec 036c, 2026-12-09)', () => {
    expect(readdirSync(dir).filter(file => file.endsWith('.sql')).sort()).toEqual([
      '001_location.sql', '002_location_rls.sql', '003_public_projection.sql', '004_public_proximity.sql',
      '005_review_publication.sql', '006_review_audit.sql', '007_platform_location_review.sql', '008_opening_hours.sql',
      '009_platform_location_history.sql', '010_search_terms_location.sql', '011_search_identity_location.sql',
      '012_gate6_policy_owner.sql', '013_search_fractional_location.sql']);
  });

  it('007–013 coinciden con los hashes aprobados por Andre', () => {
    expect(sha('007_platform_location_review.sql')).toBe('6D7E0C118858D9160EEB3479241B00A0674DCE86CD227FB314F55967063BB0F9');
    expect(sha('008_opening_hours.sql')).toBe('0A6EB089740950D3AD1B31FB9FAC8E3FAB4CF58D76AB6CC1EC0C3D2FC26D2EBF');
    expect(sha('009_platform_location_history.sql')).toBe('21B8A3F6445C9DDA1DDD756663D5AE27631E11827DF859749A849297555845BF');
    // F03.2 v2: aprobada por Andre el 2026-11-27 (commit d588b8f); reemplaza la v1, que nunca llegó a main ni a la DEMO.
    expect(sha('010_search_terms_location.sql')).toBe('005D52E14820CEA02DC431AE9B8CFD1240B5BB8305D753B39A43CF5F5E1A3F6D');
    // F02.2: aprobada por Andre el 2026-11-29.
    expect(sha('011_search_identity_location.sql')).toBe('9AFE188400AFF77F65A4AEB2B34C9377D6958FBF22E94B35E0297BE7739B8E58');
    // F09.0 (spec 029): aprobada por Andre el 2026-11-29 (commit 9cef22e).
    expect(sha('012_gate6_policy_owner.sql')).toBe('E5AEDAE75B0949531FCF47B7D4439D7752D737FE244BB47B6F92091685C201B3');
    // Spec 036c: aprobada por Andre el 2026-12-09.
    expect(sha('013_search_fractional_location.sql')).toBe('D5FC654AD0EFC6F5CDBD4CC951333B2D9BB5B5FF6322D4C849B07395E8337F01');
  });

  it('son aditivas: no borran ni alteran políticas, no usan BYPASSRLS ni el esquema f025', () => {
    for (const name of ['007_platform_location_review.sql', '008_opening_hours.sql', '009_platform_location_history.sql', '010_search_terms_location.sql', '011_search_identity_location.sql', '013_search_fractional_location.sql']) {
      const text = sql(name).replace(/--[^\n]*/g, '');
      expect(text).not.toMatch(/\b(DROP|ALTER)\s+POLICY\b/i);
      expect(text).not.toMatch(/\bDROP\s+(TABLE|FUNCTION|CONSTRAINT|TRIGGER)\b/i);
      expect(text).not.toMatch(/\bBYPASSRLS\b(?<!NOBYPASSRLS)/);
      expect(text).not.toMatch(/\bf025\./);
      expect(text).not.toMatch(/\bTRUNCATE\b|\bDELETE\s+FROM\b/i);
    }
  });

  it('las funciones SECURITY DEFINER pertenecen a roles internos sin BYPASSRLS', () => {
    const review = sql('007_platform_location_review.sql');
    expect(review).toMatch(/CREATE ROLE f071_policy NOLOGIN NOSUPERUSER NOBYPASSRLS/);
    expect(review).toContain('ALTER FUNCTION f07.location_actor() OWNER TO f071_policy;');
    expect(review).toContain('ALTER FUNCTION f07.can_platform_location_review(uuid) OWNER TO f071_policy;');
    expect(sql('008_opening_hours.sql')).toContain('ALTER FUNCTION f07.public_opening_hours(uuid[]) OWNER TO f03_projection_owner;');
  });
});
