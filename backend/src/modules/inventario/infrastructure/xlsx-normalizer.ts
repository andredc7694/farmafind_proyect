import { deflateRawSync, inflateRawSync } from 'node:zlib';

const MAX_ENTRIES = 500;
const MAX_ENTRY_INFLATED = 20 * 1024 * 1024;
const MAX_TOTAL_INFLATED = 50 * 1024 * 1024;
const SPREADSHEETML_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

interface ZipEntryRecord {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly crc32: number;
  readonly localHeaderOffset: number;
}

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

function readZipDirectory(bytes: Buffer): readonly ZipEntryRecord[] {
  let end = -1;
  for (let pos = bytes.length - 22; pos >= Math.max(0, bytes.length - 65557); pos--) {
    if (bytes.readUInt32LE(pos) === 0x06054b50) { end = pos; break; }
  }
  if (end < 0 || bytes.readUInt16LE(end + 4) !== 0 || bytes.readUInt16LE(end + 6) !== 0) {
    throw new Error('XLSX inválido');
  }
  const count = bytes.readUInt16LE(end + 10);
  const size = bytes.readUInt32LE(end + 12);
  let pos = bytes.readUInt32LE(end + 16);
  if (count < 1 || count > MAX_ENTRIES || count === 65535 || pos + size > end) {
    throw new Error('XLSX excede límites');
  }
  const entries: ZipEntryRecord[] = [];
  let totalDeclared = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || bytes.readUInt32LE(pos) !== 0x02014b50) throw new Error('XLSX inválido');
    const flags = bytes.readUInt16LE(pos + 8);
    const method = bytes.readUInt16LE(pos + 10);
    const entryCrc = bytes.readUInt32LE(pos + 16);
    const compressedSize = bytes.readUInt32LE(pos + 20);
    const uncompressedSize = bytes.readUInt32LE(pos + 24);
    const nameLen = bytes.readUInt16LE(pos + 28);
    const extraLen = bytes.readUInt16LE(pos + 30);
    const commentLen = bytes.readUInt16LE(pos + 32);
    const localHeaderOffset = bytes.readUInt32LE(pos + 42);
    const next = pos + 46 + nameLen + extraLen + commentLen;
    if (next > end || (flags & 1) || (method !== 0 && method !== 8) ||
        compressedSize === 0xffffffff || uncompressedSize === 0xffffffff ||
        uncompressedSize > MAX_ENTRY_INFLATED) {
      throw new Error('XLSX no permitido');
    }
    const name = bytes.toString('utf8', pos + 46, pos + 46 + nameLen);
    if (name.includes('..') || name.startsWith('/') || /(?:externalLinks|embeddings|vbaProject)/i.test(name)) {
      throw new Error('XLSX contiene contenido no permitido');
    }
    totalDeclared += uncompressedSize;
    if (totalDeclared > MAX_TOTAL_INFLATED) throw new Error('XLSX excede límites');
    entries.push({ name, method, compressedSize, uncompressedSize, crc32: entryCrc, localHeaderOffset });
    pos = next;
  }
  if (pos !== bytes.readUInt32LE(end + 16) + size) throw new Error('XLSX inválido');
  return entries;
}

function extractEntryData(bytes: Buffer, entry: ZipEntryRecord, remainingBudget: number): Buffer {
  const off = entry.localHeaderOffset;
  if (off + 30 > bytes.length || bytes.readUInt32LE(off) !== 0x04034b50) throw new Error('XLSX inválido');
  const localNameLen = bytes.readUInt16LE(off + 26);
  const localExtraLen = bytes.readUInt16LE(off + 28);
  const dataStart = off + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) throw new Error('XLSX inválido');
  const raw = bytes.subarray(dataStart, dataEnd);
  if (entry.method === 0) {
    if (raw.length > Math.min(MAX_ENTRY_INFLATED, remainingBudget)) throw new Error('XLSX excede límites');
    return Buffer.from(raw);
  }
  const maxOut = Math.min(MAX_ENTRY_INFLATED, remainingBudget);
  try {
    return inflateRawSync(raw, { maxOutputLength: maxOut });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ERR_BUFFER_TOO_LARGE' || code === 'ERR_OUT_OF_RANGE') {
      throw new Error('XLSX excede límites');
    }
    throw new Error('XLSX inválido');
  }
}

function toRelativePosix(fromDir: string, absTarget: string): string {
  const cleanTarget = absTarget.replace(/^\/+/, '');
  if (cleanTarget.includes('..')) throw new Error('XLSX contiene contenido no permitido');
  const fromParts = fromDir ? fromDir.split('/').filter(Boolean) : [];
  const toParts = cleanTarget.split('/').filter(Boolean);
  let common = 0;
  while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
    common++;
  }
  const ups = Array.from({ length: fromParts.length - common }, () => '..');
  return [...ups, ...toParts.slice(common)].join('/');
}

function baseDirForRels(relsPath: string): string {
  const normalized = relsPath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/_rels/');
  if (idx >= 0) return normalized.slice(0, idx);
  if (normalized.startsWith('_rels/')) return '';
  const slash = normalized.lastIndexOf('/');
  return slash >= 0 ? normalized.slice(0, slash) : '';
}

function normalizeSpreadsheetXml(text: string): { text: string; changed: boolean } {
  const nsRegex = /xmlns:([A-Za-z_][\w.-]*)="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/;
  const match = nsRegex.exec(text);
  if (!match) return { text, changed: false };
  const prefix = match[1];
  const hasDefaultNs = new RegExp(`\\bxmlns="${SPREADSHEETML_NS.replace(/\//g, '\\/')}"`).test(text);
  let out = hasDefaultNs
    ? text.replace(new RegExp(`\\s*xmlns:${prefix}="${SPREADSHEETML_NS.replace(/\//g, '\\/')}"`, 'g'), '')
    : text.replace(new RegExp(`xmlns:${prefix}="${SPREADSHEETML_NS.replace(/\//g, '\\/')}"`, 'g'), `xmlns="${SPREADSHEETML_NS}"`);
  out = out.replace(new RegExp(`<(\\/?)${prefix}:`, 'g'), '<$1');
  return { text: out, changed: out !== text };
}

function normalizeRelsXml(relsPath: string, text: string): { text: string; changed: boolean } {
  if (/TargetMode\s*=\s*["']External["']/i.test(text)) {
    throw new Error('XLSX contiene contenido no permitido');
  }
  if (!/Target\s*=\s*"\//.test(text)) return { text, changed: false };
  const fromDir = baseDirForRels(relsPath);
  const out = text.replace(/Target="(\/[^"]+)"/g, (_full, absTarget: string) => {
    const rel = toRelativePosix(fromDir, absTarget);
    return `Target="${rel}"`;
  });
  return { text: out, changed: out !== text };
}

function buildZip(files: readonly { readonly name: string; readonly data: Buffer }[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const compressed = deflateRawSync(file.data);
    const useDeflate = compressed.length < file.data.length;
    const payload = useDeflate ? compressed : file.data;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(file.data);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localChunks.push(local, payload);
    centralChunks.push(central);
    offset += local.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralBuf, eocd]);
}

/**
 * Normaliza un paquete .xlsx en memoria antes de abrirlo con @excel.js/exceljs (Spec 034a):
 * - Retira prefijos XML (p. ej. `x:workbook`) en el namespace principal de SpreadsheetML.
 * - Convierte rutas absolutas en `.rels` (p. ej. `/xl/tables/table1.xml`) en rutas relativas válidas.
 * - Rechaza relaciones `TargetMode="External"` y respeta los límites estrictos de descompresión.
 * Si el paquete ya es estándar y no requiere reescritura, devuelve los mismos bytes sin coste adicional.
 */
export function normalizeXlsxPackage(bytes: Buffer): Buffer {
  const entries = readZipDirectory(bytes);
  let inflatedTotal = 0;
  let anyChanged = false;
  const extracted: { name: string; data: Buffer }[] = [];

  for (const entry of entries) {
    if (entry.name.endsWith('/')) continue;
    const remaining = MAX_TOTAL_INFLATED - inflatedTotal;
    if (remaining <= 0) throw new Error('XLSX excede límites');
    const data = extractEntryData(bytes, entry, remaining);
    inflatedTotal += data.length;
    if (inflatedTotal > MAX_TOTAL_INFLATED) throw new Error('XLSX excede límites');

    if (entry.name.endsWith('.rels')) {
      const res = normalizeRelsXml(entry.name, data.toString('utf8'));
      if (res.changed) anyChanged = true;
      extracted.push({ name: entry.name, data: res.changed ? Buffer.from(res.text, 'utf8') : data });
    } else if (entry.name.endsWith('.xml')) {
      const res = normalizeSpreadsheetXml(data.toString('utf8'));
      if (res.changed) anyChanged = true;
      extracted.push({ name: entry.name, data: res.changed ? Buffer.from(res.text, 'utf8') : data });
    } else {
      extracted.push({ name: entry.name, data });
    }
  }

  return anyChanged ? buildZip(extracted) : bytes;
}
