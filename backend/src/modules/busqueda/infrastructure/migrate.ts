import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

interface MigrationClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  end(): Promise<void>;
}
const directory = fileURLToPath(new URL('../../../../migrations/f03/', import.meta.url));
const f07Directory = fileURLToPath(new URL('../../../../migrations/f07/', import.meta.url));

/** Lista cerrada de migraciones F03. 001–002 (F03) sin hash histórico; 003 (F03.2, v2) aprobada por Andre el
 *  2026-11-27; 004 (F02.2) aprobada por Andre el 2026-11-29 con su SHA-256 sobre el texto normalizado a LF. */
const F03_APPROVED: ReadonlyArray<readonly [string, string | null]> = [
  ['001_public_search.sql', null], ['002_public_projection.sql', null],
  ['003_search_terms.sql', 'FDCBBD7F0A7381D7C9A8700406C3A0D4C4CF84384E85B50C10AC4736E003E5BB'],
  ['004_public_search_identity.sql', '3EDF5C02F3A781F8F4E9D2560B6CA4C53E76FA53116BB93863CF8E3428988B45'],
  ['005_public_search_fractional.sql', '2BCA4B549DECB7FD912F1E8DD502B17F41D28B4B0A2B0F4A14A4BB4B11C38EFE'],
];

/** Lista cerrada de migraciones F07 aprobadas. 001–006 (F07) sin hash histórico; 007–009 (F07.1),
 *  010 (F03.2) y 011 (F02.2, aprobada el 2026-11-29) con su SHA-256 sobre el texto normalizado a LF. */
const F07_APPROVED: ReadonlyArray<readonly [string, string | null]> = [
  ['001_location.sql', null], ['002_location_rls.sql', null], ['003_public_projection.sql', null],
  ['004_public_proximity.sql', null], ['005_review_publication.sql', null], ['006_review_audit.sql', null],
  ['007_platform_location_review.sql', '6D7E0C118858D9160EEB3479241B00A0674DCE86CD227FB314F55967063BB0F9'],
  ['008_opening_hours.sql', '0A6EB089740950D3AD1B31FB9FAC8E3FAB4CF58D76AB6CC1EC0C3D2FC26D2EBF'],
  ['009_platform_location_history.sql', '21B8A3F6445C9DDA1DDD756663D5AE27631E11827DF859749A849297555845BF'],
  ['010_search_terms_location.sql', '005D52E14820CEA02DC431AE9B8CFD1240B5BB8305D753B39A43CF5F5E1A3F6D'],
  ['011_search_identity_location.sql', '9AFE188400AFF77F65A4AEB2B34C9377D6958FBF22E94B35E0297BE7739B8E58'],
  ['012_gate6_policy_owner.sql', 'E5AEDAE75B0949531FCF47B7D4439D7752D737FE244BB47B6F92091685C201B3'],
  ['013_search_fractional_location.sql', 'D5FC654AD0EFC6F5CDBD4CC951333B2D9BB5B5FF6322D4C849B07395E8337F01'],
];

/** Apply only F03 migrations to an isolated F01/F02-shaped local TEST database. */
export async function migrateF03TestDatabase(urlText: string,
  connect: (url: string) => Promise<MigrationClient>): Promise<readonly string[]> {
  const url = new URL(urlText);
  if (!['postgres:','postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' || url.port !== '55431' ||
      !/^\/farmafind_f01_test_[a-f0-9]{12}$/.test(url.pathname) || !url.username || !url.password || url.username === 'f01_runtime') {
    throw new Error('F03: migraciones limitadas a base TEST aislada en loopback');
  }
  const client = await connect(urlText);
  try {
    const identity = await client.query('SELECT current_database() AS database,current_user AS role');
    if (identity.rows[0]?.database !== url.pathname.slice(1) || identity.rows[0]?.role === 'f01_runtime') {
      throw new Error('F03: identidad de migración incorrecta');
    }
    const files = readdirSync(directory).filter(file => /^\d{3}_[a-z0-9_]+\.sql$/.test(file)).sort();
    if (files.length === 0) throw new Error('F03: no hay migraciones');
    if (files.join(',') !== F03_APPROVED.map(([name]) => name).join(',')) {
      throw new Error('F03: el conjunto de migraciones no coincide con la lista aprobada');
    }
    for (const [name, expected] of F03_APPROVED) {
      if (!expected) continue;
      const text = readFileSync(new URL(`../../../../migrations/f03/${name}`, import.meta.url), 'utf8');
      const actual = createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex').toUpperCase();
      if (actual !== expected) throw new Error(`F03: ${name} cambió desde la revisión humana`);
    }
    await client.query('BEGIN');
    try {
      await client.query('CREATE SCHEMA IF NOT EXISTS f03');
      await client.query(`CREATE TABLE IF NOT EXISTS f03.schema_migrations (
        filename text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())`);
      const known = new Set((await client.query('SELECT filename FROM f03.schema_migrations')).rows.map(row => String(row.filename)));
      const applied: string[] = [];
      for (const file of files) {
        if (known.has(file)) continue;
        await client.query(readFileSync(new URL(`../../../../migrations/f03/${file}`, import.meta.url), 'utf8'));
        await client.query('INSERT INTO f03.schema_migrations(filename) VALUES($1)', [file]);
        applied.push(file);
      }
      await client.query('COMMIT');
      return applied;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
  } finally { await client.end(); }
}

/** F07 may run only on a separately named, explicitly marked local TEST database. */
export async function migrateF07TestDatabase(urlText: string,
  connect: (url: string) => Promise<MigrationClient>): Promise<readonly string[]> {
  const url = new URL(urlText);
  if (!['postgres:','postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' || url.port !== '55431' ||
      !/^\/farmafind_f01_test_[a-f0-9]{12}$/.test(url.pathname) || !url.username || !url.password || url.username === 'f01_runtime') {
    throw new Error('F07: migraciones limitadas a base TEST aislada en loopback');
  }
  const client = await connect(urlText);
  try {
    const identity = await client.query(`SELECT current_database() AS database,current_user AS role,
      (SELECT description FROM pg_shdescription WHERE objoid=(SELECT oid FROM pg_database WHERE datname=current_database())) AS marker`);
    if (identity.rows[0]?.database !== url.pathname.slice(1) || identity.rows[0]?.role === 'f01_runtime' ||
        identity.rows[0]?.marker !== 'FarmaFind F07 TEST efimera') {
      throw new Error('F07: identidad o marca de base TEST incorrecta');
    }
    const files = readdirSync(f07Directory).filter(file => /^\d{3}_[a-z0-9_]+\.sql$/.test(file)).sort();
    if (files.join(',') !== F07_APPROVED.map(([name]) => name).join(',')) {
      throw new Error('F07: el conjunto de migraciones no coincide con la lista aprobada');
    }
    for (const [name, expected] of F07_APPROVED) {
      if (!expected) continue;
      const text = readFileSync(new URL(`../../../../migrations/f07/${name}`, import.meta.url), 'utf8');
      const actual = createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex').toUpperCase();
      if (actual !== expected) throw new Error(`F07: ${name} cambió desde la revisión humana`);
    }
    await client.query('BEGIN');
    try {
      await client.query('CREATE SCHEMA IF NOT EXISTS f07');
      await client.query(`CREATE TABLE IF NOT EXISTS f07.schema_migrations (
        filename text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())`);
      const known = new Set((await client.query('SELECT filename FROM f07.schema_migrations')).rows.map(row => String(row.filename)));
      const applied: string[] = [];
      for (const file of files) {
        if (known.has(file)) continue;
        await client.query(readFileSync(new URL(`../../../../migrations/f07/${file}`, import.meta.url), 'utf8'));
        await client.query('INSERT INTO f07.schema_migrations(filename) VALUES($1)', [file]);
        applied.push(file);
      }
      await client.query('COMMIT');
      return applied;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
  } finally { await client.end(); }
}
