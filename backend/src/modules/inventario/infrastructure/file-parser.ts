import ExcelJS from '@excel.js/exceljs';
import { parse } from 'csv-parse/sync';
import { createHash } from 'node:crypto';
import type { ParsedInventoryFile, InspectedInventoryFile, InventoryFileSelection, CellIssue } from '../domain/importacion.js';
import { normalizeXlsxPackage } from './xlsx-normalizer.js';

const maxBytes = 5 * 1024 * 1024;
const maxRows = 5000;
const maxInflated = 50 * 1024 * 1024;

/** Central directory preflight bounds XLSX expansion before ExcelJS loads it. */
function checkZip(bytes: Buffer): void {
  let end = -1;
  for (let position = bytes.length - 22; position >= Math.max(0, bytes.length - 65557); position--) {
    if (bytes.readUInt32LE(position) === 0x06054b50) { end = position; break; }
  }
  if (end < 0 || bytes.readUInt16LE(end + 4) !== 0 || bytes.readUInt16LE(end + 6) !== 0) {
    throw new Error('XLSX inválido');
  }
  const count = bytes.readUInt16LE(end + 10);
  const size = bytes.readUInt32LE(end + 12);
  let position = bytes.readUInt32LE(end + 16);
  if (count < 1 || count > 500 || count === 65535 || position + size > end) {
    throw new Error('XLSX excede límites');
  }
  let inflated = 0;
  for (let index = 0; index < count; index++) {
    if (position + 46 > end || bytes.readUInt32LE(position) !== 0x02014b50) throw new Error('XLSX inválido');
    const flags = bytes.readUInt16LE(position + 8);
    const method = bytes.readUInt16LE(position + 10);
    const compressed = bytes.readUInt32LE(position + 20);
    const uncompressed = bytes.readUInt32LE(position + 24);
    const nameLength = bytes.readUInt16LE(position + 28);
    const extraLength = bytes.readUInt16LE(position + 30);
    const commentLength = bytes.readUInt16LE(position + 32);
    const next = position + 46 + nameLength + extraLength + commentLength;
    if (next > end || flags & 1 || (method !== 0 && method !== 8) ||
        compressed === 0xffffffff || uncompressed === 0xffffffff || uncompressed > 20 * 1024 * 1024) {
      throw new Error('XLSX no permitido');
    }
    const name = bytes.toString('utf8', position + 46, position + 46 + nameLength);
    if (name.includes('..') || name.startsWith('/') || /(?:externalLinks|embeddings|vbaProject)/i.test(name)) {
      throw new Error('XLSX contiene contenido no permitido');
    }
    inflated += uncompressed;
    if (inflated > maxInflated) throw new Error('XLSX excede límites');
    position = next;
  }
  if (position !== bytes.readUInt32LE(end + 16) + size) throw new Error('XLSX inválido');
}

function readCachedFormulaResult(value: { result?: unknown }): { text: string; issue?: string } {
  const cached = value.result;
  if (typeof cached === 'string') return { text: cached };
  if (typeof cached === 'number' && Number.isFinite(cached)) return { text: String(cached) };
  return { text: '', issue: 'una fórmula sin valor guardado' };
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object' && ('formula' in value || 'sharedFormula' in value)) {
    const read = readCachedFormulaResult(value as { result?: unknown });
    if (!read.issue) return read.text;
  }
  // Formulas without cached scalar results, hyperlinks, rich text, dates and external values are never evaluated.
  throw new Error('Celda XLSX no permitida');
}

/** Ruta F02.1/034a: lee texto, números y valor guardado de fórmulas (sin ejecutar fórmulas); lo demás se señala. */
function readCell(value: unknown): { text: string; issue?: string } {
  if (value === null || value === undefined) return { text: '' };
  if (typeof value === 'string' || typeof value === 'number') return { text: String(value) };
  if (value instanceof Date) return { text: '', issue: 'una fecha' };
  if (typeof value === 'object') {
    const rich = (value as { richText?: readonly { text?: unknown }[] }).richText;
    if (Array.isArray(rich)) return { text: rich.map(part => typeof part.text === 'string' ? part.text : '').join('') };
    if ('formula' in value || 'sharedFormula' in value) return readCachedFormulaResult(value as { result?: unknown });
    if ('hyperlink' in value) return { text: '', issue: 'un enlace' };
  }
  return { text: '', issue: 'un tipo de dato no admitido' };
}

function columnLetter(column: number): string {
  let letter = '';
  for (let rest = column; rest > 0; rest = Math.floor((rest - 1) / 26)) letter = String.fromCharCode(65 + ((rest - 1) % 26)) + letter;
  return letter;
}

function checkedRows(rows: readonly (readonly string[])[]): ParsedInventoryFile {
  if (rows.length < 2 || rows.length - 1 > maxRows) throw new Error('Archivo sin filas o excede límite');
  const width = rows[0].length;
  if (width < 1 || width > 50 || rows[0].some(value => !value.trim())) throw new Error('Encabezados inválidos');
  if (rows.some(row => row.length !== width || row.some(value => value.length > 10000))) {
    throw new Error('Filas inválidas');
  }
  return { headers: rows[0], rows: rows.slice(1) };
}

function checkInput(bytes: Buffer): void {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > maxBytes) {
    throw new Error('Archivo excede límites');
  }
}

async function readSheets(bytes: Buffer, filename: string): Promise<readonly {
  name: string; rows: readonly string[][]; sourceLines: readonly number[]; issues?: readonly CellIssue[] }[]> {
  checkInput(bytes);
  if (/\.csv$/i.test(filename)) {
    const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (content.includes('\0')) throw new Error('CSV inválido');
    const records = parse(content, { bom: true, skip_empty_lines: false, relax_column_count: true,
      max_record_size: 10000, info: true }) as unknown as { record: string[]; info: { lines: number } }[];
    const rows = records.map(item => item.record);
    if (rows.length > maxRows + 10) throw new Error('CSV excede límite de filas');
    const sourceLines = records.map((item, index) => index === 0 ? 1 : records[index - 1].info.lines + 1);
    return [{ name: 'CSV', rows, sourceLines }];
  }
  if (!/\.xlsx$/i.test(filename)) throw new Error('Formato no permitido');
  checkZip(bytes);
  const normalizedBytes = normalizeXlsxPackage(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(normalizedBytes);
  if (workbook.worksheets.length < 1 || workbook.worksheets.length > 20) {
    throw new Error('XLSX excede límite de hojas');
  }
  let totalRows = 0;
  return workbook.worksheets.map(sheet => {
    if (sheet.rowCount > maxRows + 10 || sheet.columnCount > 50) throw new Error('XLSX excede límites');
    const rows: string[][] = [];
    const issues: CellIssue[] = [];
    // rowCount/columnCount recorren la hoja en cada lectura: se calculan una sola vez (medición F02.1).
    const rowCount = sheet.rowCount;
    const columnCount = sheet.columnCount;
    for (let number = 1; number <= rowCount; number++) {
      const row = sheet.getRow(number);
      const cells: string[] = [];
      for (let column = 1; column <= columnCount; column++) {
        const read = readCell(row.getCell(column).value);
        if (read.text.length > 10000) throw new Error('Celda XLSX excede límites');
        if (read.issue) issues.push({ sheet: sheet.name, line: number, column: column - 1, address: `${columnLetter(column)}${number}`, kind: read.issue });
        cells.push(read.text);
      }
      rows.push(cells);
    }
    totalRows += rows.length;
    if (totalRows > maxRows + 10) throw new Error('XLSX excede límite de filas');
    return { name: sheet.name, rows, sourceLines: rows.map((_, index) => index + 1), issues };
  });
}

/** Read-only inspection; all sheets are checked, including sheets the user will not select. */
export async function inspectInventoryFile(bytes: Buffer, filename: string): Promise<InspectedInventoryFile> {
  const sheets = await readSheets(bytes, filename);
  return {
    digest: createHash('sha256').update(bytes).digest('hex'),
    sheets: sheets.map(sheet => ({ name: sheet.name, rowCount: sheet.rows.length,
      headerRows: sheet.rows.slice(0, 10).flatMap((row, index) =>
        row.length >= 2 && row.length <= 50 && row.filter(value => value.trim()).length >= 2
          ? [sheet.sourceLines[index]] : []) })),
  };
}

/** Selection is bound to the inspected bytes so an edited file cannot silently reuse a mapping. */
export async function selectInventoryFile(bytes: Buffer, filename: string,
  inspected: InspectedInventoryFile, selection: InventoryFileSelection): Promise<ParsedInventoryFile> {
  checkInput(bytes);
  if (createHash('sha256').update(bytes).digest('hex') !== inspected.digest) throw new Error('Archivo distinto');
  const sheets = await readSheets(bytes, filename);
  const sheet = sheets.find(item => item.name === selection.sheet);
  const headerIndex = sheet?.sourceLines.indexOf(selection.headerRow) ?? -1;
  if (!sheet || !Number.isInteger(selection.headerRow) || selection.headerRow < 1 ||
      headerIndex < 0 || !inspected.sheets.find(item => item.name === selection.sheet)
        ?.headerRows.includes(selection.headerRow)) throw new Error('Selección inválida');
  const issues = sheet.issues ?? [];
  const flagged = new Set(issues.map(issue => issue.line));
  const keep = (row: readonly string[], index: number) => row.some(value => value.trim()) || flagged.has(sheet.sourceLines[index]);
  const rows = [sheet.rows[headerIndex], ...sheet.rows.slice(headerIndex + 1).filter((row, index) => keep(row, headerIndex + 1 + index))];
  const parsed = checkedRows(rows);
  const sourceLines = sheet.rows.slice(headerIndex + 1).flatMap((row, index) =>
    keep(row, headerIndex + 1 + index) ? [sheet.sourceLines[headerIndex + index + 1]] : []);
  if (sourceLines.some(line => line > 5242880)) throw new Error('CSV excede límite de líneas');
  return { ...parsed, sourceLines, cellIssues: issues.filter(issue => issue.line > selection.headerRow) };
}

export async function parseInventoryFile(bytes: Buffer, filename: string): Promise<ParsedInventoryFile> {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > maxBytes) {
    throw new Error('Archivo excede límites');
  }
  if (/\.csv$/i.test(filename)) {
    const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (content.includes('\0')) throw new Error('CSV inválido');
    const rows = parse(content, { bom: true, skip_empty_lines: true, max_record_size: 10000 }) as string[][];
    return checkedRows(rows);
  }
  if (!/\.xlsx$/i.test(filename)) throw new Error('Formato no permitido');
  checkZip(bytes);
  const normalizedBytes = normalizeXlsxPackage(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(normalizedBytes);
  if (workbook.worksheets.length !== 1) throw new Error('XLSX debe tener una hoja');
  const sheet = workbook.worksheets[0];
  if (sheet.actualRowCount < 2 || sheet.actualRowCount > maxRows + 1 || sheet.columnCount > 50) {
    throw new Error('XLSX excede límites');
  }
  const rows: string[][] = [];
  const columnCount = sheet.columnCount;
  sheet.eachRow({ includeEmpty: true }, row => {
    if (rows.length > maxRows) throw new Error('XLSX excede límite de filas');
    const cells: string[] = [];
    for (let column = 1; column <= columnCount; column++) {
      cells.push(cellText(row.getCell(column).value));
    }
    rows.push(cells);
  });
  return checkedRows(rows);
}
