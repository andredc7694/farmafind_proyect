#!/usr/bin/env node
/**
 * Spec 035 · Genera borradores deterministas de 20-30 medicamentos comunes + 10 molestias comunes,
 * aplica el chequeo automático clínico-editorial y exporta un .xlsx legible para el revisor externo.
 * Nunca escribe ni publica borradores en `fichas-aprobadas.json`.
 *
 * Uso:
 *   npm run build --workspace @farmafind/backend
 *   node scripts/farmaia/generar-borradores-excel.mjs --out "C:\ruta\fuera\del\repo\borradores.xlsx"
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateDeterministicDrafts } from '../../backend/dist/modules/asistente-ia/application/ficha-draft-workflow.js';
import { exportDraftsToExcelBuffer } from '../../backend/dist/modules/asistente-ia/infrastructure/fichas-excel-adapter.js';

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

const outPath = parseArg('--out');
if (!outPath) {
  console.error('Indica la ruta destino fuera del repositorio con --out <archivo.xlsx>');
  process.exit(1);
}

const resolvedOut = path.resolve(outPath);
const result = generateDeterministicDrafts();

if (result.blockedDrafts.length > 0) {
  console.error(`Chequeo automático bloqueó ${result.blockedDrafts.length} borrador(es):`);
  for (const item of result.blockedDrafts) {
    console.error(` - ${item.id}: ${item.issues.map(i => `[${i.code}] ${i.field}`).join(', ')}`);
  }
  process.exit(1);
}

const buffer = await exportDraftsToExcelBuffer(result.medicamentos, result.sintomas);
mkdirSync(path.dirname(resolvedOut), { recursive: true });
writeFileSync(resolvedOut, buffer);

console.log(JSON.stringify({
  archivo: resolvedOut,
  medicamentosBorrador: result.medicamentos.length,
  sintomasBorrador: result.sintomas.length,
  bloqueadosPorChequeo: result.blockedDrafts.length,
  publicadosEnCatalogo: 0,
}, null, 2));
