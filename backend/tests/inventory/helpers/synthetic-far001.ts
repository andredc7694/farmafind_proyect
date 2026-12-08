import { deflateRawSync } from 'node:zlib';

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function packZipEntries(files: readonly { name: string; content: string | Buffer }[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;
  for (const item of files) {
    const data = Buffer.isBuffer(item.content) ? item.content : Buffer.from(item.content, 'utf8');
    const nameBuf = Buffer.from(item.name, 'utf8');
    const compressed = deflateRawSync(data);
    const checksum = crc32(data);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localChunks.push(local, compressed);
    centralChunks.push(central);
    offset += local.length + compressed.length;
  }
  const centralBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localChunks, centralBuf, eocd]);
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const HEADERS = [
  'Código producto',
  'Código farmacia',
  'Farmacia',
  'Principio activo',
  'Concentración',
  'Forma farmacéutica',
  'Unidades por envase',
  'Precio envase (PEN)',
  'Moneda',
  'Stock simulado',
] as const;

const FORMS = [
  'tableta',
  'tableta efervescente',
  'cápsula',
  'tableta de liberación modificada',
  'tableta de liberación prolongada',
  'cápsula de liberación prolongada',
] as const;

const PACK_SIZES = [10, 20, 30, 60, 100] as const;

function inlineCell(ref: string, text: string): string {
  return `<x:c r="${ref}" t="inlineStr"><x:is><x:t>${escapeXml(text)}</x:t></x:is></x:c>`;
}

function numCell(ref: string, num: number): string {
  return `<x:c r="${ref}"><x:v>${num}</x:v></x:c>`;
}

function formulaCell(ref: string, formula: string, cachedResult?: string | number): string {
  if (cachedResult === undefined) return `<x:c r="${ref}"><x:f>${escapeXml(formula)}</x:f></x:c>`;
  if (typeof cachedResult === 'string') {
    return `<x:c r="${ref}" t="str"><x:f>${escapeXml(formula)}</x:f><x:v>${escapeXml(cachedResult)}</x:v></x:c>`;
  }
  return `<x:c r="${ref}"><x:f>${escapeXml(formula)}</x:f><x:v>${cachedResult}</x:v></x:c>`;
}

export interface SyntheticFar001Options {
  readonly rowCount?: number;
  readonly includeCachedFormulaRow?: boolean;
  readonly includeUncachedFormulaRow?: boolean;
  readonly extraEntries?: readonly { name: string; content: string | Buffer }[];
}

/**
 * Genera en memoria un archivo .xlsx sintético con la misma estructura OOXML que FAR001:
 * - Etiquetas XML con prefijo `x:` en el namespace SpreadsheetML.
 * - Relación de tabla con ruta absoluta `/xl/tables/table1.xml`.
 * - Hojas `Medicamentos` (1000 filas por defecto, tabla `Catalogo`) e `Información`.
 * - Cero datos reales: todos los nombres, códigos y farmacia son ficticios.
 */
export function buildSyntheticFar001Xlsx(options: SyntheticFar001Options = {}): Buffer {
  const rowCount = options.rowCount ?? 1000;
  const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const rowsXml: string[] = [];

  rowsXml.push(
    `<x:row r="1">${HEADERS.map((h, i) => inlineCell(`${cols[i]}1`, h)).join('')}</x:row>`
  );

  for (let i = 0; i < rowCount; i++) {
    const r = i + 2;
    const drugIndex = Math.floor(i / PACK_SIZES.length) + 1;
    const pack = PACK_SIZES[i % PACK_SIZES.length];
    const form = FORMS[drugIndex % FORMS.length];
    const code = `MED${String(i + 1).padStart(4, '0')}`;
    const pa = `Principio Ficticio ${String(drugIndex).padStart(3, '0')}`;
    const conc = `${(drugIndex % 5 + 1) * 50} mg`;
    const price = Number((8.5 + (i % 40) * 0.65).toFixed(2));
    const stock = 5 + (i % 95);

    let priceXml = numCell(`H${r}`, price);
    if (options.includeCachedFormulaRow && i === 0) {
      priceXml = formulaCell(`H${r}`, '10+2.5', 12.5);
    } else if (options.includeUncachedFormulaRow && i === 1) {
      priceXml = formulaCell(`H${r}`, '10+2.5');
    }

    rowsXml.push(
      `<x:row r="${r}">` +
      inlineCell(`A${r}`, code) +
      inlineCell(`B${r}`, 'FAR-SYNTH-001') +
      inlineCell(`C${r}`, 'Farmacia Sintética Prueba') +
      inlineCell(`D${r}`, pa) +
      inlineCell(`E${r}`, conc) +
      inlineCell(`F${r}`, form) +
      numCell(`G${r}`, pack) +
      priceXml +
      inlineCell(`I${r}`, 'PEN') +
      numCell(`J${r}`, stock) +
      '</x:row>'
    );
  }

  const lastRow = rowCount + 1;
  const sheet1Xml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<x:sheetData>${rowsXml.join('')}</x:sheetData>` +
    '<x:tableParts count="1"><x:tablePart r:id="R0097cd08381f4c38" /></x:tableParts>' +
    '</x:worksheet>';

  const infoRows = [
    ['Campo', 'Detalle'],
    ['Archivo', 'Fixture sintético FAR001 para pruebas automatizadas'],
    ['Farmacia', 'Farmacia Sintética Prueba (datos ficticios)'],
    ['Moneda', 'PEN'],
    ['Filas', String(rowCount)],
    ['Origen', 'Generador determinista Spec 034a'],
    ['Nota', 'Sin datos reales de farmacias ni clientes'],
    ['Estado', 'TEST'],
  ];
  const sheet2Xml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>' +
    infoRows.map((row, idx) => `<x:row r="${idx + 1}">${inlineCell(`A${idx + 1}`, row[0])}${inlineCell(`B${idx + 1}`, row[1])}</x:row>`).join('') +
    '</x:sheetData></x:worksheet>';

  const table1Xml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    `<x:table id="1" name="Catalogo" displayName="Catalogo" ref="A1:J${lastRow}" headerRowCount="1" totalsRowCount="0" ` +
    'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<x:tableColumns count="${HEADERS.length}">` +
    HEADERS.map((h, i) => `<x:tableColumn id="${i + 1}" name="${escapeXml(h)}" />`).join('') +
    '</x:tableColumns><x:tableStyleInfo name="TableStyleMedium2" showRowStripes="1" /></x:table>';

  const workbookXml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<x:sheets>' +
    '<x:sheet name="Medicamentos" sheetId="1" r:id="Rc2ad6bd2377a4c44" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" />' +
    '<x:sheet name="Información" sheetId="2" r:id="R0713a75ff89e41d0" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" />' +
    '</x:sheets></x:workbook>';

  const stylesXml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<x:styleSheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<x:fonts count="1"><x:font><x:sz val="11" /><x:name val="Carlito" /></x:font></x:fonts>' +
    '<x:fills count="2"><x:fill><x:patternFill patternType="none" /></x:fill><x:fill><x:patternFill patternType="gray125" /></x:fill></x:fills>' +
    '<x:borders count="1"><x:border /></x:borders>' +
    '<x:cellStyleXfs count="1"><x:xf numFmtId="0" fontId="0" fillId="0" borderId="0" /></x:cellStyleXfs>' +
    '<x:cellXfs count="1"><x:xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" /></x:cellXfs>' +
    '</x:styleSheet>';

  const sharedStringsXml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" />';

  const rootRels =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/xl/workbook.xml" Id="R373e773237ee486e" />' +
    '</Relationships>';

  const workbookRels =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="/xl/styles.xml" Id="Rcc22c89928ac427c" />' +
    '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="/xl/sharedStrings.xml" Id="R78ac30b4045a42d0" />' +
    '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet1.xml" Id="Rc2ad6bd2377a4c44" />' +
    '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml" Id="R0713a75ff89e41d0" />' +
    '</Relationships>';

  const sheet1Rels =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="/xl/tables/table1.xml" Id="R0097cd08381f4c38" />' +
    '</Relationships>';

  const contentTypes =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" />' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml" />' +
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml" />' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" />' +
    '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" />' +
    '<Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml" />' +
    '</Types>';

  return packZipEntries([
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/sharedStrings.xml', content: sharedStringsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
    { name: 'xl/tables/table1.xml', content: table1Xml },
    { name: 'xl/worksheets/sheet2.xml', content: sheet2Xml },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/worksheets/_rels/sheet1.xml.rels', content: sheet1Rels },
    { name: '[Content_Types].xml', content: contentTypes },
    ...(options.extraEntries ?? []),
  ]);
}
