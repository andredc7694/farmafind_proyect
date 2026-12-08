import { describe, expect, it } from 'vitest';
import ExcelJS from '@excel.js/exceljs';
import { inspectInventoryFile, parseInventoryFile, selectInventoryFile } from '../../src/modules/inventario/infrastructure/file-parser.js';
import { normalizeXlsxPackage } from '../../src/modules/inventario/infrastructure/xlsx-normalizer.js';
import { buildSyntheticFar001Xlsx, packZipEntries } from './helpers/synthetic-far001.js';

describe('Spec 034a (US1): normalización OOXML, fórmulas cacheadas y defensas de seguridad', () => {
  it('reproduce que ExcelJS sin normalizar falla en estructura FAR001 y que file-parser la lee completa (1000 filas)', async () => {
    const far001 = buildSyntheticFar001Xlsx({ rowCount: 1000 });

    // Confirmar que el archivo sintético reproduce el mismo fallo exacto de ExcelJS sin normalizar.
    const rawWb = new ExcelJS.Workbook();
    await expect(rawWb.xlsx.load(far001)).rejects.toThrow(/Cannot read properties of undefined/);

    // Con el normalizador y file-parser, lee ambas hojas y las 1000 filas intactas.
    const inspected = await inspectInventoryFile(far001, 'FAR001_sintetico.xlsx');
    expect(inspected.sheets.map(s => ({ name: s.name, rowCount: s.rowCount }))).toEqual([
      { name: 'Medicamentos', rowCount: 1001 },
      { name: 'Información', rowCount: 8 },
    ]);

    const parsed = await selectInventoryFile(far001, 'FAR001_sintetico.xlsx', inspected, {
      sheet: 'Medicamentos',
      headerRow: 1,
    });
    expect(parsed.headers).toEqual([
      'Código producto', 'Código farmacia', 'Farmacia', 'Principio activo', 'Concentración',
      'Forma farmacéutica', 'Unidades por envase', 'Precio envase (PEN)', 'Moneda', 'Stock simulado',
    ]);
    expect(parsed.rows).toHaveLength(1000);
    expect(parsed.rows[0][0]).toBe('MED0001');
    expect(parsed.rows[999][0]).toBe('MED1000');
    expect(parsed.cellIssues).toEqual([]);
  });

  it('no ejecuta fórmulas pero lee su valor guardado; si falta valor guardado señala la incidencia', async () => {
    const withFormulas = buildSyntheticFar001Xlsx({
      rowCount: 3,
      includeCachedFormulaRow: true,
      includeUncachedFormulaRow: true,
    });
    const inspected = await inspectInventoryFile(withFormulas, 'formulas.xlsx');
    const parsed = await selectInventoryFile(withFormulas, 'formulas.xlsx', inspected, {
      sheet: 'Medicamentos',
      headerRow: 1,
    });
    // Fila 2 (índice 0): fórmula con valor guardado 12.5 -> se lee como '12.5' sin incidencia.
    expect(parsed.rows[0][7]).toBe('12.5');
    // Fila 3 (índice 1): fórmula sin valor guardado -> vacía + incidencia explícita.
    expect(parsed.rows[1][7]).toBe('');
    expect(parsed.cellIssues).toEqual([
      { sheet: 'Medicamentos', line: 3, column: 7, address: 'H3', kind: 'una fórmula sin valor guardado' },
    ]);
  });

  it('conserva todas las defensas: macros, vínculos externos, embeddings, TargetMode External y zip bombs', async () => {
    const withMacro = buildSyntheticFar001Xlsx({
      rowCount: 2,
      extraEntries: [{ name: 'xl/vbaProject.bin', content: Buffer.from('macro') }],
    });
    await expect(inspectInventoryFile(withMacro, 'macro.xlsx')).rejects.toThrow('contenido no permitido');

    const withExternalLink = buildSyntheticFar001Xlsx({
      rowCount: 2,
      extraEntries: [{ name: 'xl/externalLinks/externalLink1.xml', content: '<externalLink/>' }],
    });
    await expect(inspectInventoryFile(withExternalLink, 'ext.xlsx')).rejects.toThrow('contenido no permitido');

    const withEmbedding = buildSyntheticFar001Xlsx({
      rowCount: 2,
      extraEntries: [{ name: 'xl/embeddings/oleObject1.bin', content: Buffer.from('ole') }],
    });
    await expect(inspectInventoryFile(withEmbedding, 'ole.xlsx')).rejects.toThrow('contenido no permitido');

    const withExternalRel = packZipEntries([
      {
        name: 'xl/worksheets/_rels/sheet1.xml.rels',
        content: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://evil.example" TargetMode="External" Id="rId1"/></Relationships>',
      },
    ]);
    expect(() => normalizeXlsxPackage(withExternalRel)).toThrow('contenido no permitido');

    // Zip bomb: entrada que declara descomprimir > 20 MB o supera límite total de 50 MB.
    const huge = Buffer.alloc(21 * 1024 * 1024, 65);
    const bomb = packZipEntries([{ name: 'xl/worksheets/sheet1.xml', content: huge }]);
    await expect(inspectInventoryFile(bomb, 'bomb.xlsx')).rejects.toThrow(/no permitido|excede límites/);
  });

  it('mantiene compatibilidad con archivos XLSX estándar (sin reescritura) y CSV UTF-8', async () => {
    const wb = new ExcelJS.Workbook();
    const s = wb.addWorksheet('Precios');
    s.addRow(['Nombre', 'Precio', 'Stock']);
    s.addRow(['Paracetamol 500 mg', 4.5, 20]);
    const standardBytes = Buffer.from(await wb.xlsx.writeBuffer());
    // Sin prefijo x: ni rutas absolutas: devuelve exactamente la misma referencia Buffer.
    expect(normalizeXlsxPackage(standardBytes)).toBe(standardBytes);
    const parsedXlsx = await parseInventoryFile(standardBytes, 'estandar.xlsx');
    expect(parsedXlsx.rows).toEqual([['Paracetamol 500 mg', '4.5', '20']]);

    const csv = Buffer.from('Nombre,Precio,Stock\nIbuprofeno 400 mg,"S/ 8,50",15\n', 'utf8');
    const inspectedCsv = await inspectInventoryFile(csv, 'estandar.csv');
    const parsedCsv = await selectInventoryFile(csv, 'estandar.csv', inspectedCsv, { sheet: 'CSV', headerRow: 1 });
    expect(parsedCsv.rows).toEqual([['Ibuprofeno 400 mg', 'S/ 8,50', '15']]);
  });
});
