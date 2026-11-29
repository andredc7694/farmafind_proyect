/**
 * SOLO DEMO/TEST: carga en el catálogo de una base TEST de F02.5 los productos distintos de un archivo ficticio.
 * Se niega fuera del clúster y la base TEST marcados. No toca inventario, farmacias, permisos ni producción.
 * El principio activo sale de la columna «nombre_generico» o «principio_activo»; sin él F03 no publica el producto.
 * También completa el principio activo vacío de productos ya cargados (nunca reemplaza uno existente).
 * F02.2 (spec 020): usa la identidad nueva (nombre, concentración, presentación, forma, condición, laboratorio y marca;
 * restricción medicamento_identidad_unica de f02/007). Columnas opcionales «forma_farmaceutica», «laboratorio» y
 * «nombre_comercial» (o «marca»). La forma se valida fila por fila: una forma no reconocida excluye SOLO esa fila (se
 * informa el motivo) y no detiene la carga. Se niega si la base no tiene aún la migración f02/007.
 * Además deja una copia local sin filas repetidas (ignorada por Git) para poder probar la confirmación.
 * Uso: node scripts/f025/load-demo-catalog.mjs <archivo.xlsx|csv> [manual|tecnica]
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from '@excel.js/exceljs';
import { Client } from 'pg';
import { InspectImport } from '../../backend/dist/modules/inventario/application/inspect-import.js';
import { inspectInventoryFile, selectInventoryFile } from '../../backend/dist/modules/inventario/infrastructure/file-parser.js';
import { createMedicationReference } from '../../backend/dist/modules/medicamentos/contracts/reference.js';
import { dosageForm } from '../../backend/dist/modules/asistente-ia/domain/dosage-form.js';
import { assertF025EphemeralDatabase, F025_CLUSTER_NAME, F025_TEST_MARKER } from './test-env.mjs';

const [file, slot = 'manual'] = process.argv.slice(2);
assert(file && ['manual', 'tecnica'].includes(slot), 'Uso: node scripts/f025/load-demo-catalog.mjs <archivo> [manual|tecnica]');
const bytes = readFileSync(file);
const filename = path.basename(file);

const analysis = await new InspectImport({ authorize: async () => {} }, { inspect: inspectInventoryFile, select: selectInventoryFile })
  .run('local', 'local', bytes, filename);
const candidate = analysis.candidatos[0];
assert(candidate && candidate.preguntas.length === 0, 'El archivo no tiene las seis columnas claras; no se carga nada');
const inspected = await inspectInventoryFile(bytes, filename);
const parsed = await selectInventoryFile(bytes, filename, inspected, { sheet: candidate.sheet, headerRow: candidate.headerRow });
const index = Object.fromEntries(Object.entries(candidate.mapping).map(([field, header]) => [field, parsed.headers.indexOf(header)]));

const normalizedText = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-PE');
const column = names => parsed.headers.findIndex(header => names.includes(normalizedText(header).replaceAll(' ', '_')));
const ingredientColumn = column(['nombre_generico', 'principio_activo']);
const formColumn = column(['forma_farmaceutica', 'forma']);
const labColumn = column(['laboratorio']);
const brandColumn = column(['nombre_comercial', 'marca']);
// Celdas que significan «sin dato» en los archivos ficticios (p. ej. «—» en nombre_comercial de los genéricos).
const optional = (row, at) => { const value = at < 0 ? '' : normalizedText(row[at]); return ['', '—', '–', '-', 'n/a'].includes(value) ? '' : value; };
const ingredients = new Map();
const references = new Map(); const uniqueRows = []; let skipped = 0; const excluded = new Map();
for (const [position, row] of parsed.rows.entries()) {
  let reference;
  try {
    reference = createMedicationReference({ name: row[index.nombre], concentration: row[index.concentracion],
      presentation: row[index.presentacion], classification: row[index.clasificacion] });
  } catch { skipped++; continue; }
  // Forma: columna si existe; vacía = «sin forma»; texto no reconocido (o con dos formas) = fila excluida con motivo.
  const formText = optional(row, formColumn);
  const form = formText === '' ? '' : dosageForm(formText);
  if (form === null) { excluded.set(`fila ${candidate.headerRow + 1 + position}: forma no reconocida «${formText}»`, true); continue; }
  const laboratorio = optional(row, labColumn).slice(0, 120);
  const marca = optional(row, brandColumn).slice(0, 120);
  const key = JSON.stringify([reference.key, form, laboratorio, marca]);
  if (!references.has(key)) { references.set(key, { ...reference, form, laboratorio, marca }); uniqueRows.push(row);
    ingredients.set(key, ingredientColumn < 0 ? null : normalizedText(row[ingredientColumn]).slice(0, 160) || null); }
}

const dir = new URL('../../.cache/f025-docker/', import.meta.url);
const state = JSON.parse(readFileSync(new URL(slot === 'manual' ? 'state.manual.local.json' : 'state.local.json', dir), 'utf8'));
const secret = readFileSync(new URL('postgres-password.txt', dir), 'utf8').trim();
const url = new URL(`postgresql://127.0.0.1:55431/${state.database}`);
url.username = 'f01_migrator'; url.password = secret;
assertF025EphemeralDatabase(url.toString(), { migration: true });
const client = new Client({ connectionString: url.toString() });
await client.connect();
try {
  const target = (await client.query(`SELECT current_setting('cluster_name') AS cluster,
    (SELECT description FROM pg_shdescription WHERE objoid=(SELECT oid FROM pg_database WHERE datname=current_database())) AS marker`)).rows[0];
  assert.equal(target.cluster, F025_CLUSTER_NAME, 'Solo el clúster TEST F02.5');
  assert.equal(target.marker, F025_TEST_MARKER, 'Solo una base marcada como TEST');
  const identity = (await client.query(`SELECT count(*)::int AS n FROM pg_constraint
    WHERE conrelid='f02.medicamento'::regclass AND conname='medicamento_identidad_unica'`)).rows[0].n;
  assert.equal(identity, 1, 'La base no tiene la migración f02/007 (identidad con forma, laboratorio y marca); no se carga nada');
  let added = 0; let completed = 0;
  await client.query('BEGIN');
  try {
    for (const [key, item] of references) {
      // El catálogo exige texto en minúsculas y con espacios simples (restricciones de f02.medicamento).
      const result = await client.query(`INSERT INTO f02.medicamento(nombre,concentracion,presentacion,clasificacion,principio_activo,
          forma_farmaceutica,laboratorio,marca)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT medicamento_identidad_unica
        DO UPDATE SET principio_activo=EXCLUDED.principio_activo
          WHERE f02.medicamento.principio_activo IS NULL AND EXCLUDED.principio_activo IS NOT NULL
        RETURNING (xmax=0) AS inserted`,
      [...[item.name, item.concentration, item.presentation, item.classification].map(normalizedText), ingredients.get(key),
        item.form, item.laboratorio, item.marca]);
      if (result.rows[0]?.inserted) added++; else completed += result.rowCount;
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  const { n: total, publicables } = (await client.query('SELECT count(*)::int AS n,count(principio_activo)::int AS publicables FROM f02.medicamento')).rows[0];
  if (ingredientColumn < 0) console.log('Aviso: sin columna de principio activo; esos productos no aparecerán en la búsqueda pública.');
  console.log(`Base TEST ${slot}: ${parsed.rows.length} filas leídas, ${references.size} productos distintos, ${added} añadidos al catálogo, ${completed} completados con principio activo (total ${total}, con principio activo ${publicables}); ${skipped} filas sin datos suficientes; ${excluded.size} filas excluidas por forma no reconocida.`);
  for (const reason of [...excluded.keys()].slice(0, 20)) console.log(`  excluida · ${reason}`);
} finally { await client.end(); }

const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet(candidate.sheet);
sheet.addRow([...parsed.headers]);
for (const row of uniqueRows) sheet.addRow(row.map((value, column) => (column === index.precioReferencial || column === index.cantidadFisica) && value !== '' ? Number(value) : value));
const outDir = new URL('imports/', dir); mkdirSync(outDir, { recursive: true });
const out = new URL(`${path.parse(filename).name}-sin-duplicados.xlsx`, outDir);
await book.xlsx.writeFile(out.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
console.log(`Copia sin filas repetidas (${uniqueRows.length} filas): .cache/f025-docker/imports/${path.parse(filename).name}-sin-duplicados.xlsx`);
