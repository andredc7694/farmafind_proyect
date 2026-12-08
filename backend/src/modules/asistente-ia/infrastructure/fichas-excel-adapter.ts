import ExcelJS from '@excel.js/exceljs';
import type { MedicationFicha, SymptomFicha } from '../domain/ficha-model.js';
import {
  evaluateReviewedRows,
  type ReviewedImportResult,
  type ReviewedMedicationExcelRow,
  type ReviewedSymptomExcelRow,
} from '../application/ficha-draft-workflow.js';

/**
 * Spec 035 · Adaptador Excel (.xlsx) con @excel.js/exceljs (0 dependencias nuevas).
 * Exporta una fila por ficha con columnas legibles OK / Corrección y reimporta solo aprobadas.
 */

const MAX_EXCEL_BYTES = 5 * 1024 * 1024;

export const MEDICATION_SHEET_NAME = 'Fichas_Medicamentos';
export const SYMPTOM_SHEET_NAME = 'Fichas_Sintomas';
export const INSTRUCTIONS_SHEET_NAME = 'Instrucciones';

const MED_HEADERS = [
  'ID',
  'Principio activo',
  'Nombre visible',
  'Sinonimos',
  'Para que se usa',
  'Advertencias generales',
  'Cuando consultar',
  'Requiere receta',
  'Nota de receta',
  'Consejo de almacenamiento y vencimiento',
  'Fuente de referencia',
  'Chequeo automatico',
  'Decision (OK / Correccion)',
  'Observaciones / Correccion',
  'Revisado por',
  'Fecha revision (AAAA-MM-DD)',
  'Vigente hasta (AAAA-MM-DD)',
] as const;

const MED_WIDTHS = [22, 24, 22, 22, 42, 42, 38, 20, 34, 42, 34, 18, 24, 34, 26, 24, 24] as const;

const SYM_HEADERS = [
  'ID',
  'Sintoma comun',
  'Claves de busqueda',
  'Texto fijo revisado',
  'Opciones de uso habitual',
  'Cuando acudir al medico',
  'Fuente de referencia',
  'Chequeo automatico',
  'Decision (OK / Correccion)',
  'Observaciones / Correccion',
  'Revisado por',
  'Fecha revision (AAAA-MM-DD)',
  'Vigente hasta (AAAA-MM-DD)',
] as const;

const SYM_WIDTHS = [22, 26, 32, 48, 38, 42, 34, 18, 24, 34, 26, 24, 24] as const;

type StyledCell = {
  value: unknown;
  font?: Record<string, unknown>;
  dataValidation?: Record<string, unknown>;
};

type StyledRow = {
  getCell(column: number): StyledCell;
  font?: Record<string, unknown>;
  fill?: Record<string, unknown>;
  alignment?: Record<string, unknown>;
  height?: number;
};

type StyledWorksheet = {
  columns?: Array<{ width: number }>;
  views?: Array<Record<string, unknown>>;
};

function styleHeaderRow(row: StyledRow): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E4E5F' } };
  row.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  row.height = 28;
}

function configureSheet(sheet: unknown, widths: readonly number[], freezeHeader: boolean): void {
  const target = sheet as StyledWorksheet;
  target.columns = widths.map(width => ({ width }));
  if (freezeHeader) {
    target.views = [{ state: 'frozen', ySplit: 1 }];
  }
}

export async function exportDraftsToExcelBuffer(
  medications: readonly MedicationFicha[],
  symptoms: readonly SymptomFicha[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();

  const guide = workbook.addWorksheet(INSTRUCTIONS_SHEET_NAME);
  configureSheet(guide, [28, 92], false);
  const titleRow = guide.addRow(['FarmaFind · Revisión externa de fichas educativas (Spec 035)', '']) as unknown as StyledRow;
  titleRow.font = { bold: true, size: 13 };
  const rules: Array<[string, string]> = [
    ['Propósito', 'Revisar los borradores de medicamentos comunes y molestias comunes antes de habilitarlos en FarmaIA. Ningún borrador se muestra al público hasta ser aprobado aquí.'],
    ['Cómo aprobar una fila', 'En la columna "Decision (OK / Correccion)" selecciona exactamente "OK", escribe tu nombre/colegiatura en "Revisado por" y la fecha en formato AAAA-MM-DD en "Fecha revision (AAAA-MM-DD)".'],
    ['Cómo pedir corrección', 'Selecciona "Correccion" y describe el ajuste en "Observaciones / Correccion" (o edita el texto directamente). Las filas marcadas "Correccion" o vacías NO se cargarán al sistema.'],
    ['Reglas clínicas obligatorias', 'PROHIBIDO incluir dosis o posología (mg, ml, cada X horas, tabletas al día), diagnósticos, recomendaciones de combinar medicamentos, recomendaciones para niños/bebés o embarazadas/lactancia, ni promesas de curación.'],
    ['Almacenamiento seguro', 'Los consejos generales como "mantener fuera del alcance de los niños" y "revisar la fecha de vencimiento" SÍ están permitidos.'],
    ['Sin cuenta ni usuario', 'Solo guarda este archivo .xlsx y devuélvelo al responsable de FarmaFind.'],
  ];
  for (const [title, body] of rules) {
    const r = guide.addRow([title, body]) as unknown as StyledRow;
    r.getCell(1).font = { bold: true };
    r.alignment = { vertical: 'top', wrapText: true };
  }

  const medSheet = workbook.addWorksheet(MEDICATION_SHEET_NAME);
  configureSheet(medSheet, MED_WIDTHS, true);
  styleHeaderRow(medSheet.addRow([...MED_HEADERS]) as unknown as StyledRow);

  for (const med of medications) {
    const row = medSheet.addRow([
      med.id,
      med.principioActivo,
      med.nombreVisible,
      med.sinonimos.join('; '),
      med.paraQueSirve,
      med.advertenciasGenerales,
      med.cuandoConsultar,
      med.requiereReceta,
      med.notaReceta,
      med.consejoAlmacenamiento,
      med.fuenteReferencia,
      'APTO_BORRADOR',
      '',
      '',
      '',
      '',
      '',
    ]) as unknown as StyledRow;
    row.alignment = { vertical: 'top', wrapText: true };
    row.getCell(13).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"OK,Correccion"'],
    };
  }

  const symSheet = workbook.addWorksheet(SYMPTOM_SHEET_NAME);
  configureSheet(symSheet, SYM_WIDTHS, true);
  styleHeaderRow(symSheet.addRow([...SYM_HEADERS]) as unknown as StyledRow);

  for (const sym of symptoms) {
    const row = symSheet.addRow([
      sym.id,
      sym.nombreVisible,
      sym.clavesBusqueda.join('; '),
      sym.textoFijoRevisado,
      sym.opcionesUsoHabitual.join('; '),
      sym.cuandoAcudirMedico,
      sym.fuenteReferencia,
      'APTO_BORRADOR',
      '',
      '',
      '',
      '',
      '',
    ]) as unknown as StyledRow;
    row.alignment = { vertical: 'top', wrapText: true };
    row.getCell(9).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"OK,Correccion"'],
    };
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(rawBuffer);
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const obj = value as { richText?: readonly { text?: unknown }[]; text?: unknown; result?: unknown };
    if (Array.isArray(obj.richText)) {
      return obj.richText.map(part => (typeof part.text === 'string' ? part.text : '')).join('').trim();
    }
    if (typeof obj.text === 'string') return obj.text.trim();
    if (obj.result !== undefined) return cellToString(obj.result);
  }
  return '';
}

function splitList(raw: string): string[] {
  return raw.split(/[;,]/u).map(item => item.trim()).filter(Boolean);
}

function assertSafeXlsxBuffer(buffer: Buffer): void {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_EXCEL_BYTES) {
    throw new Error('Archivo Excel vacío o supera el límite seguro de 5 MB.');
  }
  const binaryText = buffer.toString('latin1');
  if (/vbaProject\.bin|externalLinks\//i.test(binaryText)) {
    throw new Error('Archivo Excel rechazado: contiene macros o vínculos externos.');
  }
}

function mapHeaders(sheet: { getRow(n: number): { getCell(col: number): { value: unknown } }; columnCount: number }): Map<string, number> {
  const map = new Map<string, number>();
  const headerRow = sheet.getRow(1);
  const maxCols = Math.max(sheet.columnCount, 30);
  for (let col = 1; col <= maxCols; col += 1) {
    const label = cellToString(headerRow.getCell(col).value);
    if (label) map.set(label.toLowerCase(), col);
  }
  return map;
}

export async function importReviewedExcelBuffer(
  buffer: Buffer,
  now: Date = new Date(),
): Promise<ReviewedImportResult> {
  assertSafeXlsxBuffer(buffer);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const medSheet = workbook.getWorksheet(MEDICATION_SHEET_NAME);
  const symSheet = workbook.getWorksheet(SYMPTOM_SHEET_NAME);
  if (!medSheet && !symSheet) {
    throw new Error(`El archivo Excel debe incluir las hojas '${MEDICATION_SHEET_NAME}' y/o '${SYMPTOM_SHEET_NAME}'.`);
  }

  const medRows: ReviewedMedicationExcelRow[] = [];
  if (medSheet && medSheet.rowCount > 1) {
    const headers = mapHeaders(medSheet);
    const read = (row: { getCell(col: number): { value: unknown } }, name: string) => {
      const idx = headers.get(name.toLowerCase()) ?? -1;
      return idx > 0 ? cellToString(row.getCell(idx).value) : '';
    };
    for (let r = 2; r <= medSheet.rowCount; r += 1) {
      const row = medSheet.getRow(r);
      const id = read(row, 'ID');
      const principioActivo = read(row, 'Principio activo');
      if (!id && !principioActivo) continue;
      medRows.push({
        rowNumber: r,
        id,
        principioActivo,
        nombreVisible: read(row, 'Nombre visible'),
        sinonimos: splitList(read(row, 'Sinonimos')),
        paraQueSirve: read(row, 'Para que se usa'),
        advertenciasGenerales: read(row, 'Advertencias generales'),
        cuandoConsultar: read(row, 'Cuando consultar'),
        requiereReceta: read(row, 'Requiere receta'),
        notaReceta: read(row, 'Nota de receta'),
        consejoAlmacenamiento: read(row, 'Consejo de almacenamiento y vencimiento'),
        fuenteReferencia: read(row, 'Fuente de referencia'),
        decision: read(row, 'Decision (OK / Correccion)'),
        observaciones: read(row, 'Observaciones / Correccion'),
        revisadoPor: read(row, 'Revisado por'),
        revisadoEl: read(row, 'Fecha revision (AAAA-MM-DD)'),
        vigenteHasta: read(row, 'Vigente hasta (AAAA-MM-DD)') || null,
      });
    }
  }

  const symRows: ReviewedSymptomExcelRow[] = [];
  if (symSheet && symSheet.rowCount > 1) {
    const headers = mapHeaders(symSheet);
    const read = (row: { getCell(col: number): { value: unknown } }, name: string) => {
      const idx = headers.get(name.toLowerCase()) ?? -1;
      return idx > 0 ? cellToString(row.getCell(idx).value) : '';
    };
    for (let r = 2; r <= symSheet.rowCount; r += 1) {
      const row = symSheet.getRow(r);
      const id = read(row, 'ID');
      const nombreVisible = read(row, 'Sintoma comun');
      if (!id && !nombreVisible) continue;
      symRows.push({
        rowNumber: r,
        id,
        nombreVisible,
        clavesBusqueda: splitList(read(row, 'Claves de busqueda')),
        textoFijoRevisado: read(row, 'Texto fijo revisado'),
        opcionesUsoHabitual: splitList(read(row, 'Opciones de uso habitual')),
        cuandoAcudirMedico: read(row, 'Cuando acudir al medico'),
        fuenteReferencia: read(row, 'Fuente de referencia'),
        decision: read(row, 'Decision (OK / Correccion)'),
        observaciones: read(row, 'Observaciones / Correccion'),
        revisadoPor: read(row, 'Revisado por'),
        revisadoEl: read(row, 'Fecha revision (AAAA-MM-DD)'),
        vigenteHasta: read(row, 'Vigente hasta (AAAA-MM-DD)') || null,
      });
    }
  }

  return evaluateReviewedRows(medRows, symRows, now);
}
