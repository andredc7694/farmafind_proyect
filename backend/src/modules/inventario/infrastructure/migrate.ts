import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
interface MigrationClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  end(): Promise<void>;
}

const directory = fileURLToPath(new URL('../../../../migrations/f02/', import.meta.url));

/** Lista cerrada de migraciones F02. 001–006 sin hash histórico; 007–008 (F02.2) aprobadas por Andre el
 *  2026-11-29 con su SHA-256 sobre el texto normalizado a LF. */
const F02_APPROVED: ReadonlyArray<readonly [string, string | null]> = [
  ['001_permissions.sql', null], ['002_catalog.sql', null], ['003_inventory.sql', null],
  ['004_imports.sql', null], ['005_smart_import.sql', null], ['006_worker_delegation.sql', null],
  ['007_product_identity.sql', 'E3887FDC855514CEB9C9173441BDAB2DD42F1E340B0BE46CC3BEC7B8C196BCD3'],
  ['008_catalog_proposals.sql', '44A92814B8B2EFCEE56B1C701165EA416A45F0466E8430D33825BCE1EC0ED698'],
  ['009_gate6_policy_owner.sql', '16B918A05BC57D22B18173A2EFBCC40154E2829484F69ED92E5D75DDE041F665'],
  ['010_direct_import.sql', '9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820'],
  ['011_fractional_inventory.sql', 'EF7D68A00CA196DCAE46E4E1668D8B186C74CF8887E50C74BCD7223696313B9A'],
];

/** F02 migrations only on a new F01-shaped local TEST database. */
export async function migrateF02TestDatabase(urlText: string,
  connect: (url: string) => Promise<MigrationClient>): Promise<readonly string[]> {
  const url = new URL(urlText);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' ||
      url.port !== '55431' || !/^\/farmafind_f01_test_[a-f0-9]{12}$/.test(url.pathname) ||
      !url.username || !url.password || url.username === 'f01_runtime') {
    throw new Error('F02: migraciones limitadas a base TEST aislada en loopback');
  }
  const client = await connect(urlText);
  try {
    const identity = await client.query('SELECT current_database() AS database, current_user AS role');
    if (identity.rows[0]?.database !== url.pathname.slice(1) || identity.rows[0]?.role === 'f01_runtime') {
      throw new Error('F02: identidad de migración incorrecta');
    }
    const files = readdirSync(directory).filter(file => /^\d{3}_[a-z0-9_]+\.sql$/.test(file)).sort();
    if (files.length === 0) throw new Error('F02: no hay migraciones');
    if (files.join(',') !== F02_APPROVED.map(([name]) => name).join(',')) {
      throw new Error('F02: el conjunto de migraciones no coincide con la lista aprobada');
    }
    for (const [name, expected] of F02_APPROVED) {
      if (!expected) continue;
      const text = readFileSync(new URL(`../../../../migrations/f02/${name}`, import.meta.url), 'utf8');
      const actual = createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex').toUpperCase();
      if (actual !== expected) throw new Error(`F02: ${name} cambió desde la revisión humana`);
    }
    await client.query('BEGIN');
    try {
      await client.query('CREATE SCHEMA IF NOT EXISTS f02');
      await client.query(`CREATE TABLE IF NOT EXISTS f02.schema_migrations (
        filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
      )`);
      const known = new Set((await client.query('SELECT filename FROM f02.schema_migrations')).rows
        .map(row => String(row.filename)));
      const applied: string[] = [];
      for (const file of files) {
        if (known.has(file)) continue;
        await client.query(readFileSync(new URL(`../../../../migrations/f02/${file}`, import.meta.url), 'utf8'));
        await client.query('INSERT INTO f02.schema_migrations(filename) VALUES($1)', [file]);
        applied.push(file);
      }
      await client.query('COMMIT');
      return applied;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    await client.end();
  }
}
