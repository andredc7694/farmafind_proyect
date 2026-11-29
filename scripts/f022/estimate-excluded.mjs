/** F02.2 (spec 020): estimación, SOLO LECTURA, de cuántas filas excluidas en las importaciones de la DEMO se recuperarían con
 *  la identidad nueva (nombre, concentración, presentación, forma, condición, laboratorio y marca; código repetido = duplicado).
 *  Lee los archivos originales con el MISMO detector del importador y los cruza con las filas guardadas de una COPIA restaurada
 *  de la DEMO (base efímera marcada). No escribe nada en ninguna base.
 *  Uso: node scripts/f022/estimate-excluded.mjs <copia> <archivo>=<FARMACIA> [...]  (requiere `npm --prefix backend run build`) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { InspectImport } from '../../backend/dist/modules/inventario/application/inspect-import.js';
import { inspectInventoryFile, selectInventoryFile } from '../../backend/dist/modules/inventario/infrastructure/file-parser.js';
import { createMedicationReference } from '../../backend/dist/modules/medicamentos/contracts/reference.js';
import { dosageForm } from '../../backend/dist/modules/asistente-ia/domain/dosage-form.js';

const { Client } = createRequire(new URL('../../backend/package.json', import.meta.url))('pg');
const [database, ...pairs] = process.argv.slice(2);
assert.match(database ?? '', /^farmafind_f01_test_[a-f0-9]{12}$/);
assert(!['farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60'].includes(database), 'Solo sobre una copia, nunca la DEMO');
const secret = readFileSync(process.env.F022_SECRET_FILE ?? new URL('../../../f025-docker/postgres-password.txt', import.meta.url), 'utf8').trim();
const url = new URL(`postgresql://127.0.0.1:55431/${database}`); url.username = 'f01_migrator'; url.password = secret;
const db = new Client({ connectionString: url.toString() }); await db.connect();
const norm = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-PE');
const empty = value => ['', '—', '-', '–', 'n/a', 'na', 'ninguno', 'ninguna'].includes(norm(value));

const total = { filas: 0, excluidas: 0, duplicadas: 0, noConciliadas: 0, recuperables: 0, duplicadoReal: 0, porCodigo: 0,
  formaNoValida: 0, sinPrincipio: 0 };
const formasNoReconocidas = new Map(); const identidadesGlobales = new Set(); const identidadesTodas = new Set(); const porFarmacia = [];
try {
  await db.query('BEGIN READ ONLY');
  const marker = (await db.query(`SELECT shobj_description(oid,'pg_database') m FROM pg_database WHERE datname=current_database()`)).rows[0].m;
  assert.equal(marker, 'FarmaFind F07 TEST efimera', 'La copia debe estar marcada como TEST efímera');
  for (const pair of pairs) {
    const [file, pharmacy] = pair.split('=');
    const bytes = readFileSync(file);
    const analysis = await new InspectImport({ authorize: async () => {} }, { inspect: inspectInventoryFile, select: selectInventoryFile })
      .run('local', 'local', bytes, path.basename(file));
    const candidate = analysis.candidatos[0];
    const inspected = await inspectInventoryFile(bytes, path.basename(file));
    const parsed = await selectInventoryFile(bytes, path.basename(file), inspected, { sheet: candidate.sheet, headerRow: candidate.headerRow });
    const col = Object.fromEntries(Object.entries(candidate.mapping).map(([field, header]) => [field, parsed.headers.indexOf(header)]));
    const named = name => parsed.headers.findIndex(header => norm(header).replaceAll(' ', '_') === name);
    const extra = { codigo: named('codigo'), forma: named('forma_farmaceutica'), laboratorio: named('laboratorio'),
      marca: named('nombre_comercial'), principio: named('nombre_generico') };
    const rows = (await db.query(`SELECT r.numero_fila, r.error_code FROM f02.importacion i JOIN f01.farmacia_referencia f ON f.id=i.farmacia_id
      JOIN f02.importacion_fila r ON r.importacion_id=i.id WHERE f.nombre_publico=$1 AND i.estado='CONFIRMADA' ORDER BY 1`, [pharmacy])).rows;
    assert.equal(rows.length, parsed.rows.length, `${pharmacy}: el archivo no corresponde a la importación confirmada`);
    const firstRow = rows[0].numero_fila;
    const seenOld = new Set(); const seenNew = new Set(); const seenCode = new Set();
    const local = { farmacia: pharmacy, archivo: path.basename(file), mapeo: candidate.mapping, filas: rows.length, excluidas: 0, recuperables: 0,
      duplicadoReal: 0, porCodigo: 0, formaNoValida: 0, sinPrincipio: 0, reproducidas: 0 };
    parsed.rows.forEach((row, index) => {
      const db = rows[index]; assert.equal(db.numero_fila, firstRow + index);
      let oldKey = null;
      try { oldKey = createMedicationReference({ name: row[col.nombre], concentration: row[col.concentracion], presentation: row[col.presentacion],
        classification: row[col.clasificacion] }).key; } catch { /* fila inválida: queda fuera del cálculo de duplicados */ }
      const formText = extra.forma < 0 ? '' : row[extra.forma];
      const form = empty(formText) ? '' : dosageForm(String(formText));
      const lab = extra.laboratorio < 0 || empty(row[extra.laboratorio]) ? '' : norm(row[extra.laboratorio]);
      const brand = extra.marca < 0 || empty(row[extra.marca]) ? '' : norm(row[extra.marca]);
      const code = extra.codigo < 0 || empty(row[extra.codigo]) ? '' : norm(row[extra.codigo]);
      const newKey = `${oldKey}|${form ?? '?'}|${lab}|${brand}`;
      const oldDuplicate = oldKey !== null && seenOld.has(oldKey);
      if ((db.error_code === 'FILA_DUPLICADA') === oldDuplicate) local.reproducidas++;
      const excluded = db.error_code === 'FILA_DUPLICADA' || db.error_code === 'REFERENCIA_NO_CONCILIADA';
      if (excluded) {
        local.excluidas++; total.excluidas++;
        if (db.error_code === 'FILA_DUPLICADA') total.duplicadas++; else total.noConciliadas++;
        if (code && seenCode.has(code)) { local.porCodigo++; total.porCodigo++; }
        else if (seenNew.has(newKey)) { local.duplicadoReal++; total.duplicadoReal++; }
        else if (form === null) { local.formaNoValida++; total.formaNoValida++; formasNoReconocidas.set(norm(formText), (formasNoReconocidas.get(norm(formText)) ?? 0) + 1); }
        else if (extra.principio < 0 || empty(row[extra.principio])) { local.sinPrincipio++; total.sinPrincipio++; }
        else { local.recuperables++; total.recuperables++; identidadesGlobales.add(newKey); }
      }
      if (oldKey !== null) seenOld.add(oldKey);
      seenNew.add(newKey); if (code) seenCode.add(code); if (form !== null) identidadesTodas.add(newKey);
    });
    total.filas += rows.length;
    porFarmacia.push(local);
  }
  await db.query('ROLLBACK');
} finally { await db.end(); }
for (const item of porFarmacia) console.log(JSON.stringify(item));
console.log(JSON.stringify({ total, productosDistintosAProponer: identidadesGlobales.size, productosDistintosAlReimportarTodo: identidadesTodas.size,
  formasNoReconocidas: Object.fromEntries([...formasNoReconocidas].sort((a, b) => b[1] - a[1])) }, null, 1));
