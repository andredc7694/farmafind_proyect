#!/usr/bin/env node
/**
 * Spec 035 · Importa un archivo .xlsx devuelto por el revisor externo, vuelve a ejecutar
 * el chequeo automático clínico-editorial y actualiza `fichas-aprobadas.json` ÚNICAMENTE
 * con las filas marcadas OK que incluyan Revisado por y Fecha válida.
 *
 * Uso:
 *   npm run build --workspace @farmafind/backend
 *   node scripts/farmaia/importar-fichas-excel.mjs --in "C:\ruta\revisado.xlsx" [--write]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importReviewedExcelBuffer } from '../../backend/dist/modules/asistente-ia/infrastructure/fichas-excel-adapter.js';

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

const inPath = parseArg('--in');
const shouldWrite = process.argv.includes('--write');
if (!inPath) {
  console.error('Indica el archivo revisado con --in <archivo.xlsx> (agrega --write para actualizar el JSON)');
  process.exit(1);
}

const root = fileURLToPath(new URL('../../', import.meta.url));
const targetJson = path.join(root, 'backend/src/modules/asistente-ia/data/fichas-aprobadas.json');

const buffer = readFileSync(path.resolve(inPath));
const imported = await importReviewedExcelBuffer(buffer, new Date());

if (shouldWrite) {
  writeFileSync(targetJson, `${JSON.stringify(imported.approvedFile, null, 2)}\n`, 'utf8');
}

console.log(JSON.stringify({
  modo: shouldWrite ? 'ESCRITO' : 'SIMULACION',
  destino: targetJson,
  resumen: imported.summary,
  excluidas: imported.rejected,
}, null, 2));
