import {
  DETECTABLE_FIELDS, OPTIONAL_DETECTABLE_FIELDS, REQUIRED_DETECTABLE_FIELDS,
  normalizeLabel, type AnyDetectableField,
} from './column-detector.js';

export interface SafeColumnSummary {
  readonly header: string;
  readonly samples: readonly string[];
}

export interface SafeColumnAdvisorInput {
  readonly columns: readonly SafeColumnSummary[];
  readonly unresolvedFields: readonly AnyDetectableField[];
}

const MAX_SAMPLES_PER_COLUMN = 5;
const MAX_SAMPLE_LENGTH = 40;

const ALL_ALLOWED_FIELDS: readonly AnyDetectableField[] = [
  ...DETECTABLE_FIELDS,
  ...OPTIONAL_DETECTABLE_FIELDS,
];

/**
 * Columnas cuyo contenido nunca se envía como muestras a un proveedor externo (D-01):
 * precio, cantidad/stock, moneda, farmacia, código, contacto o persona. Solo se envía el encabezado.
 */
const HEADER_ONLY_KEYWORDS = /\b(?:precio|pvp|costo|importe|monto|valor|tarifa|subtotal|total|descuento|stock|cantidad|cant|existencia|existencias|saldo|inventario|unidades|blister|tira|fraccion|suelt[ao]s?|moneda|divisa|currency|farmacia|sucursal|sede|local|codigo|cod|sku|ruc|dni|persona|cliente|paciente|usuario|vendedor|responsable|trabajador|contacto|telefono|celular|movil|whatsapp|correo|email|mail|direccion|domicilio)\b/i;

const PII_PATTERN = /(?:[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\+?\d[\d\s()-]{7,}\d\b|\b\d{8}\b|\b(?:10|20)\d{9}\b)/u;
const NUMERIC_OR_PRICE_PATTERN = /^\s*(?:(?:s\/\.?|pen|usd|\$|€)\s*)?-?\d[\d.,\s]*(?:\s*(?:pen|usd|s\/\.?|sol(?:es)?))?\s*$/i;

function isSensitiveColumn(header: string, nonEmptyValues: readonly string[]): boolean {
  const normalized = normalizeLabel(header);
  if (HEADER_ONLY_KEYWORDS.test(normalized) || HEADER_ONLY_KEYWORDS.test(header)) return true;
  if (nonEmptyValues.length > 0) {
    const numericShare = nonEmptyValues.filter(v => NUMERIC_OR_PRICE_PATTERN.test(v)).length / nonEmptyValues.length;
    if (numericShare >= 0.7) return true;
  }
  return false;
}

function sanitizeSample(raw: string): string | null {
  const cleaned = raw.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (!cleaned) return null;
  if (PII_PATTERN.test(cleaned)) return null;
  return cleaned.length > MAX_SAMPLE_LENGTH ? cleaned.slice(0, MAX_SAMPLE_LENGTH) : cleaned;
}

/**
 * Construye el payload mínimo y seguro para el consejero opcional de columnas (Spec 034a / D-01):
 * - Encabezados + hasta 5 muestras <= 40 chars por columna de texto seguro.
 * - Solo encabezado (0 muestras) en columnas de precio, cantidad, moneda, farmacia, código, contacto o persona.
 * - Nunca correos, teléfonos, DNI/RUC ni caracteres de control.
 */
export function buildSafeColumnAdvisorInput(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  unresolvedFields: readonly AnyDetectableField[],
): SafeColumnAdvisorInput {
  const sampleRows = rows.slice(0, 100);
  const columns: SafeColumnSummary[] = headers.map((rawHeader, colIndex) => {
    const header = rawHeader.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, 80);
    const values = sampleRows.map(row => String(row[colIndex] ?? '').trim()).filter(Boolean);
    if (isSensitiveColumn(header, values)) {
      return { header, samples: [] };
    }
    const samples: string[] = [];
    const seen = new Set<string>();
    for (const val of values) {
      const safe = sanitizeSample(val);
      if (!safe) continue;
      const key = safe.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      samples.push(safe);
      if (samples.length >= MAX_SAMPLES_PER_COLUMN) break;
    }
    return { header, samples };
  });
  return { columns, unresolvedFields };
}

/**
 * Valida la sugerencia devuelta por un proveedor externo contra los encabezados reales del archivo:
 * - Descarta respuestas no-objeto, claves desconocidas o columnas que no existan literalmente en el archivo.
 * - No sobrescribe campos ya resueltos por el detector determinista.
 * - Impide asignar la misma columna a dos campos incompatibles (salvo `nombre` y `principioActivo`).
 * - Devuelve `null` si no hay ninguna asignación válida aprovechable.
 */
export function validateColumnAdvisorSuggestion(
  raw: unknown,
  actualHeaders: readonly string[],
  currentMapping: Partial<Record<AnyDetectableField, string>>,
  unresolvedFields: readonly AnyDetectableField[],
): Partial<Record<AnyDetectableField, string>> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const headerSet = new Set(actualHeaders);
  const allowedTargets = new Set<AnyDetectableField>(
    unresolvedFields.length > 0 ? unresolvedFields : REQUIRED_DETECTABLE_FIELDS
  );
  const usedColumns = new Set<string>(Object.values(currentMapping).filter((v): v is string => Boolean(v)));
  const validated: Partial<Record<AnyDetectableField, string>> = {};

  for (const [key, value] of Object.entries(record)) {
    if (!ALL_ALLOWED_FIELDS.includes(key as AnyDetectableField)) return null;
    const field = key as AnyDetectableField;
    if (value === null || value === undefined || value === '') continue;
    if (typeof value !== 'string' || !headerSet.has(value)) return null;
    if (!allowedTargets.has(field) || currentMapping[field] !== undefined) continue;
    const allowSharedWithName =
      (field === 'nombre' && (currentMapping.principioActivo === value || validated.principioActivo === value)) ||
      (field === 'principioActivo' && (currentMapping.nombre === value || validated.nombre === value));
    if (usedColumns.has(value) && !allowSharedWithName) return null;
    validated[field] = value;
    usedColumns.add(value);
  }

  return Object.keys(validated).length > 0 ? validated : null;
}
