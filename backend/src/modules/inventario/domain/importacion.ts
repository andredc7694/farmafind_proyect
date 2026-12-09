import { catalogKey, type MedicationReference } from '../../medicamentos/contracts/reference.js';
import { dosageForm, normalizeDosageFormInput, type DosageForm } from '../../medicamentos/contracts/dosage-form.js';
import { formatDosageFormLabel } from '../../medicamentos/contracts/display.js';
import {
  DEFAULT_MIN_UNIT_PRICE_CENTS,
  evaluateFractionalSaleConfig,
  MAX_PACK_UNITS,
  type NonBlockingWarning,
} from '../../medicamentos/contracts/fractional-rules.js';
import { detectColumns, type AnyDetectableField, type RequiredDetectableField } from './column-detector.js';

export interface ParsedInventoryFile {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly sourceLines?: readonly number[];
  /** Celdas que no son texto ni número (fecha, fórmula, enlace…): no se evalúan; se señalan si caen en una columna usada. */
  readonly cellIssues?: readonly CellIssue[];
}

export interface CellIssue {
  readonly sheet: string;
  readonly line: number;
  readonly column: number;
  readonly address: string;
  readonly kind: string;
}

export interface InspectedInventoryFile {
  readonly digest: string;
  readonly sheets: readonly { name: string; headerRows: readonly number[]; rowCount: number }[];
}

export interface InventoryFileSelection {
  readonly sheet: string;
  readonly headerRow: number;
}

export interface ImportMapping {
  readonly nombre: string;
  readonly concentracion?: string;
  readonly presentacion?: string;
  readonly clasificacion?: string;
  readonly precioReferencial: string;
  readonly cantidadFisica: string;
  readonly farmaciaId?: string;
  readonly codigo?: string;
  readonly laboratorio?: string;
  readonly marca?: string;
  readonly formaFarmaceutica?: string;
  readonly principioActivo?: string;
  readonly unidadesPorEnvase?: string;
  readonly moneda?: string;
  readonly unidadesPorFraccion?: string;
  readonly precioFraccion?: string;
  readonly precioUnidad?: string;
  readonly unidadesSueltas?: string;
}

export interface PreviewRowProduct {
  readonly nombre: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly clasificacion: string;
  readonly formaFarmaceutica?: DosageForm | '';
  readonly laboratorio?: string;
  readonly marca?: string;
  readonly codigo?: string;
  readonly principioActivo?: string;
  readonly avisoForma?: 'SIN_FORMA';
}

export interface ReconciledImportRow {
  readonly line: number;
  readonly medicationId: string | null;
  readonly priceCents: number | null;
  readonly physicalQuantity: number | null;
  readonly unidadesPorEnvase?: number;
  readonly unidadesPorFraccion?: number | null;
  readonly precioFraccionCentavos?: number | null;
  readonly precioUnidadCentavos?: number | null;
  readonly unidadPublicada?: boolean;
  readonly stockTexto?: string | null;
  readonly avisos?: readonly NonBlockingWarning[];
  readonly errorCode: string | null;
  readonly incidents?: readonly ImportIncident[];
  /** Solo en la respuesta de la vista previa (no se persiste): lo que el propio usuario envió. */
  readonly producto?: PreviewRowProduct;
}

export interface ImportIncident {
  readonly line: number;
  readonly field: string;
  readonly column: string;
  readonly code: string;
  readonly title: string;
  readonly cause: string;
  readonly action: string;
  readonly supportCode: string;
}

const incidentMessages: Readonly<Record<string, readonly [string, string, string]>> = {
  PRECIO_REQUERIDO: ['Falta el precio', 'La celda está vacía', 'Completa un precio válido y vuelve a validar'],
  PRECIO_INVALIDO: ['Precio inválido', 'El formato o rango no es válido', 'Corrige el precio y vuelve a validar'],
  CANTIDAD_REQUERIDA: ['Falta la cantidad', 'La celda está vacía', 'Completa la cantidad y vuelve a validar'],
  CANTIDAD_INVALIDA: ['Cantidad inválida', 'El formato o rango no es válido', 'Corrige la cantidad y vuelve a validar'],
  REFERENCIA_NO_CONCILIADA: ['Referencia no encontrada', 'No coincide con el catálogo autorizado', 'Puedes proponer este producto al catálogo desde la vista previa'],
  REFERENCIA_AMBIGUA: ['Referencia ambigua', 'Hay más de una coincidencia exacta', 'Resuelve la referencia antes de confirmar'],
  REFERENCIA_INVALIDA: ['Referencia inválida', 'Faltan atributos requeridos o hay un valor no reconocido', 'Completa o corrige los campos del producto'],
  FILA_DUPLICADA: ['Fila duplicada', 'El producto aparece más de una vez', 'Elimina o corrige la fila repetida'],
  FARMACIA_AJENA: ['Farmacia distinta', 'La fila declara otra farmacia', 'Usa un archivo de la farmacia autorizada'],
};

function incident(line: number, field: string, column: string, code: string): ImportIncident {
  const [title, cause, action] = incidentMessages[code];
  return { line, field, column, code, title, cause, action, supportCode: `F021-${code}` };
}

export type ImportState = 'VISTA_PREVIA' | 'CONFIRMADA' | 'RECHAZADA' | 'EXPIRADA';
export type ConfirmationAssessment = 'CONFIRMABLE' | 'ALREADY_CONFIRMED' | 'EXPIRADA' | 'RECHAZADA' | 'CONFLICT';

export function assessConfirmation(state: ImportState, expiresAt: string, now: string,
  rows: readonly ReconciledImportRow[]): ConfirmationAssessment {
  if (state === 'CONFIRMADA') return 'ALREADY_CONFIRMED';
  if (state !== 'VISTA_PREVIA') return 'CONFLICT';
  if (Date.parse(expiresAt) <= Date.parse(now)) return 'EXPIRADA';
  if (rows.length === 0 || rows.some(row => row.errorCode !== null || !row.medicationId ||
      row.priceCents === null || row.physicalQuantity === null)) return 'RECHAZADA';
  return 'CONFIRMABLE';
}

/** Lo único que el usuario puede dejar fuera de forma explícita. Los errores de datos siempre bloquean. */
export const EXCLUDABLE_ROW_CODES = ['FILA_DUPLICADA', 'REFERENCIA_NO_CONCILIADA'] as const;

/** Decisión explícita: cuántas filas de cada tipo vio y aceptó excluir el usuario. */
export interface ImportExclusion { readonly duplicadas: number; readonly pendientes: number; }

/**
 * Filas que se aplicarán tras excluir. Devuelve null si los números no coinciden exactamente con la vista previa
 * guardada, si no hay nada que excluir, si alguna fila tiene un error no excluible o si no queda ninguna lista.
 */
export function rowsAfterExclusion(rows: readonly ReconciledImportRow[], incidents: readonly ImportIncident[],
  exclusion: ImportExclusion): readonly ReconciledImportRow[] | null {
  const excludable: readonly string[] = EXCLUDABLE_ROW_CODES;
  const excluded = new Set(rows.filter(row => row.errorCode !== null && excludable.includes(row.errorCode)).map(row => row.line));
  const count = (code: string) => rows.filter(row => row.errorCode === code).length;
  if (excluded.size === 0 || count('FILA_DUPLICADA') !== exclusion.duplicadas ||
      count('REFERENCIA_NO_CONCILIADA') !== exclusion.pendientes) return null;
  if (incidents.some(item => excluded.has(item.line) && !excludable.includes(item.code))) return null;
  const included = rows.filter(row => !excluded.has(row.line));
  if (included.length === 0 || included.some(row => row.errorCode !== null)) return null;
  return included;
}

function normalizedHeader(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase('es-PE');
}

export const IMPORT_ALIAS_VERSION = 1;

export function validateImportProfileName(name: string): string {
  if (!/^[\p{L}\p{N} ._-]{1,80}$/u.test(name) || name.trim() !== name) {
    throw new Error('Nombre de perfil inválido');
  }
  return name;
}

export function isImportProfileCompatible(profile: {
  readonly version: number; readonly headerDigest: string;
  readonly sheet: string; readonly headerRow: number;
}, headerDigest: string, sheet: string, headerRow: number): boolean {
  return profile.version === IMPORT_ALIAS_VERSION && profile.headerDigest === headerDigest &&
    profile.sheet === sheet && profile.headerRow === headerRow;
}

/** Delegado en el detector determinista (nombre + contenido). Con filas, el contenido desempata. */
export function suggestImportMapping(headers: readonly string[], rows: readonly (readonly string[])[] = []): {
  readonly mapping: Partial<Record<AnyDetectableField, string>>;
  readonly ambiguous: readonly AnyDetectableField[];
  readonly missing: readonly RequiredDetectableField[];
  readonly headerMatches: number;
} {
  return detectColumns(headers, rows);
}

export const DEFAULT_CLASSIFICATION = 'No especificada';

/** Limpia precios con símbolos/moneda ("S/ 10,50", "10.5 PEN", separadores de miles y >2 decimales redondeados half-up). */
export function parsePriceCents(value: string): number | null {
  let text = value.normalize('NFKC').trim();
  if (!text) return null;
  text = text.replace(/^(?:s\/\.?|pen|sol(?:es)?)\s*/i, '').replace(/\s*(?:pen|s\/\.?|sol(?:es)?)$/i, '').trim();
  if (!text || text.startsWith('-')) return null;

  // Normalizar separadores de miles y decimales (p. ej. "1,250.50" o "1.250,50" o "10,50").
  const lastDot = text.lastIndexOf('.');
  const lastComma = text.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    if (lastComma > lastDot) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    const parts = text.split(',');
    if (parts.length === 2 && parts[1].length >= 1 && parts[1].length <= 6) {
      text = `${parts[0]}.${parts[1]}`;
    } else if (parts.length > 1 && parts.slice(1).every(p => p.length === 3)) {
      text = parts.join('');
    } else {
      return null;
    }
  } else if (lastDot >= 0) {
    const parts = text.split('.');
    if (parts.length > 2) {
      if (parts.slice(1).every(p => p.length === 3)) text = parts.join('');
      else return null;
    }
  }

  if (!/^\d{1,12}(?:\.\d{1,6})?$/.test(text)) return null;
  const [unitsStr, decRaw = ''] = text.split('.');
  const units = Number(unitsStr);
  let cents = Number(decRaw.slice(0, 2).padEnd(2, '0'));
  if (decRaw.length > 2 && Number(decRaw[2]) >= 5) cents += 1;
  const result = units * 100 + cents;
  return Number.isSafeInteger(result) ? result : null;
}

export function normalizeCurrency(raw: string | undefined): 'PEN' | '' | 'INVALID' {
  const cleaned = String(raw ?? '').normalize('NFKC').trim();
  if (!cleaned || /^[-—–]+$/.test(cleaned)) return '';
  if (/^(?:pen|s\/\.?|sol(?:es)?)$/i.test(cleaned)) return 'PEN';
  return 'INVALID';
}

export function composePresentation(rawPresentation: string, resolvedForm: DosageForm | '', rawUnits: string): string {
  const explicit = optionalCell(rawPresentation);
  if (explicit) return explicit;
  const units = optionalCell(rawUnits);
  if (units && /^[1-9]\d{0,5}$/.test(units)) {
    const label = resolvedForm ? formatDosageFormLabel(resolvedForm) : 'envase';
    return `${label} x ${units}`;
  }
  return '';
}

function quantity(value: string): number | null {
  const cleaned = value.normalize('NFKC').trim();
  if (!/^(?:0|[1-9]\d{0,9})$/.test(cleaned)) return null;
  const result = Number(cleaned);
  return Number.isInteger(result) && result <= 2147483647 ? result : null;
}

function cleanTextCell(raw: string | undefined): string {
  return String(raw ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

function optionalCell(raw: string | undefined): string {
  const cleaned = cleanTextCell(raw);
  if (!cleaned || /^[-—–]+$/.test(cleaned) || /^(?:n\/?a|ningun[ao])$/i.test(cleaned)) return '';
  return cleaned;
}

export function reconcileImportRows(parsed: ParsedInventoryFile, mapping: ImportMapping,
  catalog: readonly MedicationReference[], pharmacyId: string,
  minUnitPriceCents = DEFAULT_MIN_UNIT_PRICE_CENTS): readonly ReconciledImportRow[] {
  const headers = parsed.headers.map(normalizedHeader);
  if (new Set(headers).size !== headers.length) throw new Error('Encabezados duplicados');
  const required = ['nombre', 'precioReferencial', 'cantidadFisica'] as const;
  const indexes = Object.fromEntries(required.map(key => [key, headers.indexOf(normalizedHeader(mapping[key]))])) as
    Record<(typeof required)[number], number>;
  if (Object.values(indexes).some(index => index < 0) || new Set(Object.values(indexes)).size !== required.length) {
    throw new Error('Mapeo incompleto o duplicado');
  }
  const declaredPharmacy = mapping.farmaciaId === undefined ? headers.indexOf('farmacia_id')
    : headers.indexOf(normalizedHeader(mapping.farmaciaId));
  if (mapping.farmaciaId !== undefined && declaredPharmacy < 0) throw new Error('Mapeo de farmacia inválido');

  const optionalKeys = [
    'concentracion', 'presentacion', 'clasificacion',
    'codigo', 'laboratorio', 'marca', 'formaFarmaceutica', 'principioActivo', 'unidadesPorEnvase', 'moneda',
    'unidadesPorFraccion', 'precioFraccion', 'precioUnidad', 'unidadesSueltas',
  ] as const;
  const optIndexes: Record<(typeof optionalKeys)[number], number> = {
    concentracion: -1, presentacion: -1, clasificacion: -1,
    codigo: -1, laboratorio: -1, marca: -1, formaFarmaceutica: -1, principioActivo: -1,
    unidadesPorEnvase: -1, moneda: -1,
    unidadesPorFraccion: -1, precioFraccion: -1, precioUnidad: -1, unidadesSueltas: -1,
  };
  for (const field of optionalKeys) {
    const colName = mapping[field];
    if (colName !== undefined && colName.trim() !== '') {
      const idx = headers.indexOf(normalizedHeader(colName));
      if (idx < 0) throw new Error(`Mapeo de ${field} inválido`);
      optIndexes[field] = idx;
    }
  }

  const catalogByKey = new Map<string, MedicationReference[]>();
  for (const item of catalog) {
    if (item.state !== 'ACTIVO') continue;
    const list = catalogByKey.get(item.key);
    if (list) list.push(item); else catalogByKey.set(item.key, [item]);
  }

  const seenIdentity = new Map<string, number>(); // identidad completa -> primera fila
  const seenCode = new Map<string, number>(); // código del archivo -> primera fila

  return parsed.rows.map((row, index) => {
    const line = parsed.sourceLines?.[index] ?? index + 2;
    const incidents: ImportIncident[] = [];
    let errorCode: string | null = null;
    let medicationId: string | null = null;
    let key = '';

    const rawName = cleanTextCell(row[indexes.nombre]);
    const rawConc = optIndexes.concentracion >= 0 ? optionalCell(row[optIndexes.concentracion]) : '';
    const rawPresCell = optIndexes.presentacion >= 0 ? cleanTextCell(row[optIndexes.presentacion]) : '';
    const rawClasCell = optIndexes.clasificacion >= 0 ? optionalCell(row[optIndexes.clasificacion]) : '';
    const rawClas = rawClasCell || DEFAULT_CLASSIFICATION;
    const rawCode = optIndexes.codigo >= 0 ? optionalCell(row[optIndexes.codigo]) : '';
    const rawLab = optIndexes.laboratorio >= 0 ? optionalCell(row[optIndexes.laboratorio]) : '';
    const rawBrand = optIndexes.marca >= 0 ? optionalCell(row[optIndexes.marca]) : '';
    const rawIngredient = optIndexes.principioActivo >= 0 ? optionalCell(row[optIndexes.principioActivo]) : '';
    const rawUnits = optIndexes.unidadesPorEnvase >= 0 ? optionalCell(row[optIndexes.unidadesPorEnvase]) : '';
    const rawCurrency = optIndexes.moneda >= 0 ? cleanTextCell(row[optIndexes.moneda]) : '';
    const rawFracUnits = optIndexes.unidadesPorFraccion >= 0 ? optionalCell(row[optIndexes.unidadesPorFraccion]) : '';
    const rawFracPrice = optIndexes.precioFraccion >= 0 ? optionalCell(row[optIndexes.precioFraccion]) : '';
    const rawUnitPrice = optIndexes.precioUnidad >= 0 ? optionalCell(row[optIndexes.precioUnidad]) : '';
    const rawLooseUnits = optIndexes.unidadesSueltas >= 0 ? optionalCell(row[optIndexes.unidadesSueltas]) : '';
    const hasFormColumn = optIndexes.formaFarmaceutica >= 0;
    const rawFormCell = hasFormColumn ? cleanTextCell(row[optIndexes.formaFarmaceutica]) : '';

    // D-06 A + D-13 A + validación fila por fila de forma farmacéutica
    let resolvedForm: DosageForm | '' = '';
    let formInvalid = false;
    let avisoForma: 'SIN_FORMA' | undefined;
    if (hasFormColumn && optionalCell(rawFormCell) !== '') {
      const parsedForm = normalizeDosageFormInput(rawFormCell);
      if (parsedForm === null) {
        formInvalid = true;
        errorCode = 'REFERENCIA_INVALIDA';
        incidents.push({
          line, field: 'formaFarmaceutica', column: mapping.formaFarmaceutica!,
          code: 'REFERENCIA_INVALIDA', title: 'Forma farmacéutica no reconocida',
          cause: `Forma farmacéutica no reconocida: «${rawFormCell}»`,
          action: 'Usa una forma farmacéutica de la lista cerrada (p. ej. tableta, cápsula, inyectable) o déjala vacía',
          supportCode: 'F022-FORMA_NO_RECONOCIDA',
        });
      } else {
        resolvedForm = parsedForm;
      }
    } else if (hasFormColumn || rawLab || rawBrand) {
      const deduced = dosageForm(rawPresCell) ?? dosageForm(`${rawName} ${rawPresCell}`);
      if (deduced) resolvedForm = deduced;
      else avisoForma = 'SIN_FORMA';
    } else {
      const deduced = dosageForm(rawPresCell) ?? dosageForm(`${rawName} ${rawPresCell}`);
      if (!deduced) avisoForma = 'SIN_FORMA';
    }

    const rawPres = composePresentation(rawPresCell, resolvedForm, rawUnits);

    if (!formInvalid) {
      try {
        key = catalogKey({
          name: rawName, concentration: rawConc, presentation: rawPres, classification: rawClas,
          dosageForm: resolvedForm, laboratory: rawLab, brand: rawBrand,
        });
        const matches = catalogByKey.get(key) ?? [];
        if (matches.length === 0) errorCode = 'REFERENCIA_NO_CONCILIADA';
        else if (matches.length > 1) errorCode = 'REFERENCIA_AMBIGUA';
        else medicationId = matches[0].id ?? null;
      } catch {
        errorCode = 'REFERENCIA_INVALIDA';
      }
      if (errorCode) incidents.push(incident(line, 'nombre', mapping.nombre, errorCode));
    }

    // D-02 A: duplicado real por código repetido o por identidad completa repetida
    const normalizedCode = rawCode ? rawCode.toLocaleLowerCase('es-PE') : '';
    if (normalizedCode && seenCode.has(normalizedCode)) {
      errorCode = 'FILA_DUPLICADA';
      incidents.push({
        ...incident(line, 'codigo', mapping.codigo!, 'FILA_DUPLICADA'),
        cause: `Repite el código «${rawCode}» de la fila ${seenCode.get(normalizedCode)}`,
      });
    } else if (key && seenIdentity.has(key)) {
      errorCode = 'FILA_DUPLICADA';
      incidents.push({
        ...incident(line, 'nombre', mapping.nombre, 'FILA_DUPLICADA'),
        cause: `Repite el mismo producto, concentración, presentación, forma, condición, laboratorio y marca de la fila ${seenIdentity.get(key)}`,
      });
    }
    if (normalizedCode && !seenCode.has(normalizedCode)) seenCode.set(normalizedCode, line);
    if (key && !seenIdentity.has(key)) seenIdentity.set(key, line);

    const price = parsePriceCents(row[indexes.precioReferencial] ?? '');
    const physicalEnvases = quantity(row[indexes.cantidadFisica] ?? '');
    if (price === null) incidents.push(incident(line, 'precioReferencial', mapping.precioReferencial,
      (row[indexes.precioReferencial] ?? '').trim() ? 'PRECIO_INVALIDO' : 'PRECIO_REQUERIDO'));
    if (physicalEnvases === null) incidents.push(incident(line, 'cantidadFisica', mapping.cantidadFisica,
      (row[indexes.cantidadFisica] ?? '').trim() ? 'CANTIDAD_INVALIDA' : 'CANTIDAD_REQUERIDA'));

    const explicitPackUnits = rawUnits ? quantity(rawUnits) : null;
    if (rawUnits && (explicitPackUnits === null || explicitPackUnits < 1 || explicitPackUnits > MAX_PACK_UNITS)) {
      incidents.push(incident(line, 'unidadesPorEnvase', mapping.unidadesPorEnvase ?? mapping.cantidadFisica, 'CANTIDAD_INVALIDA'));
      errorCode = 'VALOR_INVALIDO';
    }
    const parsedFracUnits = rawFracUnits ? quantity(rawFracUnits) : null;
    if (rawFracUnits && (parsedFracUnits === null || parsedFracUnits > MAX_PACK_UNITS)) {
      incidents.push(incident(line, 'unidadesPorFraccion', mapping.unidadesPorFraccion!, 'CANTIDAD_INVALIDA'));
      errorCode = 'VALOR_INVALIDO';
    }
    const parsedFracPrice = rawFracPrice ? parsePriceCents(rawFracPrice) : null;
    if (rawFracPrice && parsedFracPrice === null) {
      incidents.push(incident(line, 'precioFraccion', mapping.precioFraccion!, 'PRECIO_INVALIDO'));
      errorCode = 'VALOR_INVALIDO';
    }
    const parsedUnitPrice = rawUnitPrice ? parsePriceCents(rawUnitPrice) : null;
    if (rawUnitPrice && parsedUnitPrice === null) {
      incidents.push(incident(line, 'precioUnidad', mapping.precioUnidad!, 'PRECIO_INVALIDO'));
      errorCode = 'VALOR_INVALIDO';
    }
    const parsedLoose = rawLooseUnits ? quantity(rawLooseUnits) : null;
    if (rawLooseUnits && parsedLoose === null) {
      incidents.push(incident(line, 'unidadesSueltas', mapping.unidadesSueltas!, 'CANTIDAD_INVALIDA'));
      errorCode = 'VALOR_INVALIDO';
    }

    if (optIndexes.moneda >= 0 && normalizeCurrency(rawCurrency) === 'INVALID') {
      errorCode = 'VALOR_INVALIDO';
      incidents.push({
        line, field: 'moneda', column: mapping.moneda!, code: 'PRECIO_INVALIDO',
        title: 'Moneda no admitida',
        cause: `Moneda no admitida: «${rawCurrency}» (solo se acepta PEN / S/)`,
        action: 'Convierte los precios a soles (PEN) antes de importar',
        supportCode: 'IMP34-MONEDA_NO_ADMITIDA',
      });
    }
    if (price === null || physicalEnvases === null) errorCode = 'VALOR_INVALIDO';

    const matchedRef = medicationId ? (catalogByKey.get(key)?.[0] ?? null) : null;
    const effectiveForm: DosageForm | '' = (matchedRef?.dosageForm ?? resolvedForm) || '';
    const effectivePresentation = matchedRef?.presentation || rawPres;
    let physicalBase: number | null = physicalEnvases;
    let unidadesPorEnvase = 1;
    let unidadesPorFraccion: number | null = null;
    let precioFraccionCentavos: number | null = null;
    let precioUnidadCentavos: number | null = null;
    let unidadPublicada = false;
    let stockTexto: string | null = null;
    let avisos: readonly NonBlockingWarning[] = [];

    if (price !== null && physicalEnvases !== null && errorCode !== 'VALOR_INVALIDO') {
      const evaluated = evaluateFractionalSaleConfig({
        forma: effectiveForm,
        presentacion: effectivePresentation,
        envasePriceCents: price,
        explicitPackUnits,
        fractionUnits: parsedFracUnits,
        fractionPriceCents: parsedFracPrice,
        unitPriceCents: parsedUnitPrice,
        stockEnvases: physicalEnvases,
        looseUnits: parsedLoose,
        minUnitPriceCents,
      });
      unidadesPorEnvase = evaluated.unidadesPorEnvase;
      unidadesPorFraccion = evaluated.unidadesPorFraccion;
      precioFraccionCentavos = evaluated.precioFraccionCentavos;
      precioUnidadCentavos = evaluated.precioUnidadCentavos;
      unidadPublicada = evaluated.unidadPublicada;
      physicalBase = evaluated.cantidadFisicaBase;
      stockTexto = evaluated.stockTexto;
      avisos = evaluated.avisos;
      if (physicalBase === null) {
        incidents.push(incident(line, 'cantidadFisica', mapping.cantidadFisica, 'CANTIDAD_INVALIDA'));
        errorCode = 'VALOR_INVALIDO';
      }
    }

    if (declaredPharmacy >= 0 && row[declaredPharmacy].trim() !== pharmacyId) {
      errorCode = 'FARMACIA_AJENA';
      incidents.push(incident(line, 'farmaciaId', mapping.farmaciaId ?? 'farmacia_id', errorCode));
    }

    // Celdas no admitidas en columnas usadas: se señalan con hoja, celda, causa y solución (nunca se evalúan).
    for (const issue of parsed.cellIssues ?? []) {
      if (issue.line !== line) continue;
      const reqField = required.find(k => indexes[k] === issue.column);
      const optField = optionalKeys.find(k => optIndexes[k] === issue.column);
      const field = reqField ?? optField;
      if (!field) continue;
      const colLabel = reqField ? mapping[reqField] : mapping[optField!]!;
      const code = field === 'precioReferencial' || field === 'precioFraccion' || field === 'precioUnidad'
        ? 'PRECIO_INVALIDO'
        : field === 'cantidadFisica' || field === 'unidadesSueltas' || field === 'unidadesPorFraccion' || field === 'unidadesPorEnvase'
        ? 'CANTIDAD_INVALIDA' : 'REFERENCIA_INVALIDA';
      const detail: ImportIncident = { line, field, column: colLabel, code, title: 'Celda no admitida',
        cause: `Hoja «${issue.sheet}», celda ${issue.address}: contiene ${issue.kind}`,
        action: 'Escribe ese valor como texto o número y vuelve a cargar el archivo', supportCode: `IMP-${code}` };
      const same = incidents.findIndex(item => item.field === field);
      if (same >= 0) incidents.splice(same, 1, detail); else incidents.push(detail);
      errorCode = code === 'REFERENCIA_INVALIDA' ? 'REFERENCIA_INVALIDA' : 'VALOR_INVALIDO';
    }

    const producto: PreviewRowProduct = {
      nombre: rawName, concentracion: rawConc, presentacion: rawPres, clasificacion: rawClas,
      ...(resolvedForm !== '' || hasFormColumn ? { formaFarmaceutica: resolvedForm } : {}),
      ...(rawLab ? { laboratorio: rawLab } : {}),
      ...(rawBrand ? { marca: rawBrand } : {}),
      ...(rawCode ? { codigo: rawCode } : {}),
      ...(rawIngredient ? { principioActivo: rawIngredient } : {}),
      ...(avisoForma ? { avisoForma } : {}),
    };
    return {
      line, medicationId, priceCents: price, physicalQuantity: physicalBase,
      unidadesPorEnvase, unidadesPorFraccion, precioFraccionCentavos, precioUnidadCentavos,
      unidadPublicada, stockTexto, avisos, errorCode, incidents, producto,
    };
  });
}
