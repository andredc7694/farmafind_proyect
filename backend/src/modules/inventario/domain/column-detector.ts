import { formsIn } from '../../medicamentos/contracts/dosage-form.js';

/**
 * Detector determinista de columnas de inventario (F02.1 + F02.2 + Spec 034a). Sin IA ni servicios externos.
 * - Solo son obligatorios `nombre`, `precioReferencial` y `cantidadFisica`; todo lo demás es opcional.
 * - Si falta columna de nombre, `Principio activo` sirve como nombre.
 * - Para stock gana cualquier columna de Stock sobre `Unidades por envase`.
 * - `Precio envase (PEN)` se reconoce como precio; `Moneda` se interpreta como moneda y no como dato del producto.
 * - Un empate real no se resuelve en silencio: el campo queda «ambiguo».
 */
export const REQUIRED_DETECTABLE_FIELDS = ['nombre', 'precioReferencial', 'cantidadFisica'] as const;
export type RequiredDetectableField = (typeof REQUIRED_DETECTABLE_FIELDS)[number];

export const DETECTABLE_FIELDS = ['nombre', 'concentracion', 'presentacion', 'clasificacion', 'precioReferencial', 'cantidadFisica'] as const;
export type DetectableField = (typeof DETECTABLE_FIELDS)[number];

export const OPTIONAL_DETECTABLE_FIELDS = [
  'codigo', 'laboratorio', 'marca', 'formaFarmaceutica', 'principioActivo', 'unidadesPorEnvase', 'moneda',
  'unidadesPorFraccion', 'precioFraccion', 'precioUnidad', 'unidadesSueltas',
] as const;
export type OptionalDetectableField = (typeof OPTIONAL_DETECTABLE_FIELDS)[number];

export type AnyDetectableField = DetectableField | OptionalDetectableField;

/** [nombre normalizado, peso]. «categoria terapeutica» NO es la clasificación (condición de venta). */
const synonyms: Readonly<Record<AnyDetectableField, readonly (readonly [string, number])[]>> = {
  nombre: [['nombre', 1], ['medicamento', 1], ['producto', 1], ['nombre generico', 1], ['nombre producto', 1],
    ['nombre comercial', 0.8], ['descripcion', 0.7], ['articulo', 0.7]],
  concentracion: [['concentracion', 1], ['potencia', 0.7]],
  presentacion: [['presentacion', 1], ['forma farmaceutica', 0.85], ['forma', 0.7], ['envase', 0.7], ['empaque', 0.7]],
  clasificacion: [['condicion venta', 1], ['clasificacion', 1], ['tipo venta', 0.9]],
  precioReferencial: [['precio', 1], ['precio referencial', 1], ['precio regular', 1], ['precio venta', 1],
    ['precio envase', 1], ['precio caja', 0.95], ['precio frasco', 0.95], ['precio tubo', 0.95], ['precio publico', 1],
    ['pvp', 1], ['precio unitario', 0.85], ['precio efectivo', 0.75], ['valor venta', 0.7]],
  cantidadFisica: [['stock', 1], ['stock disponible', 1], ['stock simulado', 1], ['stock actual', 1], ['stock fisico', 1],
    ['stock envases', 1], ['stock cajas', 1], ['stock unidades', 0.9], ['cantidad', 1], ['cantidad fisica', 1],
    ['existencia', 1], ['existencias', 1], ['saldo', 0.75], ['inventario', 0.7], ['unidades', 0.55]],
  codigo: [['codigo', 1], ['cod', 0.9], ['sku', 0.9], ['codigo producto', 1], ['codigo interno', 0.9], ['codigo medicamento', 0.95]],
  laboratorio: [['laboratorio', 1], ['lab', 0.85], ['fabricante', 0.9]],
  marca: [['marca', 1], ['nombre comercial', 1], ['marca comercial', 1]],
  formaFarmaceutica: [['forma farmaceutica', 1], ['forma', 0.9]],
  principioActivo: [['principio activo', 1], ['dci', 0.9], ['nombre generico', 0.95], ['principio', 0.8]],
  unidadesPorEnvase: [['unidades envase', 1], ['unidades caja', 0.95], ['unidades empaque', 0.95],
    ['cant envase', 0.9], ['contenido envase', 0.85]],
  moneda: [['moneda', 1], ['divisa', 0.95], ['currency', 0.95], ['tipo moneda', 1]],
  unidadesPorFraccion: [['unidades fraccion', 1], ['unidades blister', 1], ['unidades tira', 1],
    ['cant blister', 0.95], ['cant fraccion', 0.95], ['cant tira', 0.95], ['tamano blister', 0.9]],
  precioFraccion: [['precio fraccion', 1], ['precio blister', 1], ['precio tira', 1],
    ['precio x blister', 1], ['precio x fraccion', 1], ['precio x tira', 1], ['pvp blister', 0.95], ['blister', 0.75]],
  precioUnidad: [['precio unidad', 1], ['precio x unidad', 1], ['precio tableta', 1], ['precio capsula', 1],
    ['precio ampolla', 1], ['precio sobre', 1], ['precio parche', 1], ['precio supositorio', 1], ['precio ovulo', 1],
    ['tableta suelta', 1], ['capsula suelta', 1], ['unidad suelta', 0.95], ['precio suelto', 0.95],
    ['precio suelta', 0.95], ['precio unitario', 0.92]],
  unidadesSueltas: [['unidades sueltas stock', 1], ['unidades sueltas', 1], ['sueltas stock', 1],
    ['stock sueltas', 1], ['stock suelto', 1], ['tabletas sueltas', 0.95], ['capsulas sueltas', 0.95],
    ['stock unidades sueltas', 1], ['saldo suelto', 0.85]],
};

export function normalizeLabel(value: string): string {
  return value.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[_\-.()/]+/g, ' ')
    .replace(/\b(de|del|el|la|en|por|sol|soles|s|pen)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function isPharmacyMetadataHeader(header: string): boolean {
  const label = normalizeLabel(header);
  return /^(?:farmacia|sucursal|sede|local|codigo farmacia|cod farmacia|id farmacia|nombre farmacia|ruc farmacia)$/.test(label);
}

function isPackUnitsHeader(header: string): boolean {
  const label = normalizeLabel(header);
  return /\bunidades?\b/.test(label) && /\b(?:envase|caja|empaque|blister|tira|fraccion|paquete|frasco|suelt[ao]s?)\b/.test(label);
}

function isLooseStockHeader(header: string): boolean {
  const label = normalizeLabel(header);
  return /\bsuelt[ao]s?\b/.test(label) && /\b(?:stock|unidades?|tabletas?|capsulas?|saldo)\b/.test(label);
}

function isFractionalPriceHeader(header: string): boolean {
  const label = normalizeLabel(header);
  return /\b(?:blister|tira|fraccion|tableta|capsula|ampolla|sobre|parche|supositorio|ovulo|suelt[ao]|unidad)\b/.test(label) &&
    (/\b(?:precio|pvp|suelt[ao])\b/.test(label) || label === 'blister');
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

/** Coincidencia exacta o casi exacta del nombre completo; nunca por contener una palabra suelta. */
function headerScore(header: string, field: AnyDetectableField): number {
  if (isPharmacyMetadataHeader(header)) return 0;
  if (field === 'cantidadFisica' && (isPackUnitsHeader(header) || isLooseStockHeader(header))) return 0;
  if (field === 'precioReferencial' && isFractionalPriceHeader(header)) return 0;
  const label = normalizeLabel(header);
  let best = 0;
  for (const [alias, weight] of synonyms[field]) {
    const target = normalizeLabel(alias);
    if (label === target) best = Math.max(best, weight);
    else if (target.length >= 6 && Math.abs(label.length - target.length) <= 2 &&
        distance(label, target) <= (target.length >= 12 ? 2 : 1)) best = Math.max(best, weight * 0.9);
  }
  return best;
}

const patterns = {
  price: /^\s*(?:(?:s\/\.?|pen|sol(?:es)?)\s*)?\d{1,12}(?:[.,]\d{1,6})?(?:\s*(?:pen|s\/\.?|sol(?:es)?))?\s*$/i,
  integer: /^\d{1,9}$/,
  concentration: /^\d+([.,]\d+)?\s*(mg|g|mcg|µg|ug|ml|ui|%|meq)(\s*\/\s*(\d+([.,]\d+)?\s*)?(ml|g|mg|dosis|puff|gota|h))?(\s*\+\s*\d+([.,]\d+)?\s*(mg|g|mcg|ml|ui|%))*$/i,
  presentation: /\b(caja|frasco|tubo|bl[ií]ster|sobre|ampollas?|bolsa|inhalador|tabletas?|c[aá]psulas?|jarabe|crema|gotas|suspensi[oó]n|ung[uü]ento|inyectable|supositorios?|parche)\b|\bx\s*\d+/i,
  classification: /venta\s+(con|sin|bajo)\s+receta|venta\s+libre|receta|\botc\b|controlad/i,
  composite: /\d+([.,]\d+)?\s*(mg|g|mcg|ml|ui|%)\b/i,
  code: /^[A-Za-z0-9][A-Za-z0-9._-]{1,40}$/,
  currency: /^(?:pen|s\/\.?|sol(?:es)?|usd|eur|\$|€)$/i,
};

function share(values: readonly string[], test: (value: string) => boolean): number {
  return values.length === 0 ? 0 : values.filter(test).length / values.length;
}

function contentScore(values: readonly string[], field: AnyDetectableField): number {
  if (values.length === 0) return 0;
  switch (field) {
    case 'precioReferencial':
    case 'precioFraccion':
    case 'precioUnidad': {
      const base = share(values, v => patterns.price.test(v));
      return values.some(v => /^(?:s\/|pen)|(?:pen|s\/)$|[.,]\d/i.test(v)) ? base : base * 0.5;
    }
    case 'cantidadFisica': return share(values, v => patterns.integer.test(v));
    case 'unidadesPorEnvase': return share(values, v => patterns.integer.test(v));
    case 'unidadesPorFraccion': return share(values, v => patterns.integer.test(v));
    case 'unidadesSueltas': return share(values, v => patterns.integer.test(v));
    case 'moneda': return share(values, v => patterns.currency.test(v));
    case 'concentracion': return share(values, v => patterns.concentration.test(v));
    case 'presentacion': return share(values, v => patterns.presentation.test(v) && !patterns.concentration.test(v));
    case 'clasificacion': return share(values, v => patterns.classification.test(v));
    case 'nombre': {
      const codeLike = /^[A-Za-z]{1,6}[-_.]?\d{2,}$/;
      const text = share(values, v => /\p{L}{3,}/u.test(v) && !codeLike.test(v) && !patterns.classification.test(v) &&
        !patterns.composite.test(v) && !patterns.presentation.test(v) && !patterns.currency.test(v) && v.length <= 160);
      // Un nombre varía mucho entre filas; un laboratorio o un tipo se repiten.
      const variety = new Set(values.map(v => v.toLowerCase())).size / values.length;
      return text * (0.4 + 0.6 * Math.min(1, variety * 4));
    }
    case 'formaFarmaceutica': return share(values, v => formsIn(v).length === 1);
    case 'codigo': {
      const uniqueShare = new Set(values.map(v => v.toLowerCase())).size / values.length;
      return share(values, v => patterns.code.test(v) && /\d/.test(v)) * (0.5 + 0.5 * uniqueShare);
    }
    case 'laboratorio': {
      return share(values, v => /\p{L}{2,}/u.test(v) && !patterns.classification.test(v) &&
        !patterns.composite.test(v) && !patterns.currency.test(v) && v.length <= 120);
    }
    case 'marca': {
      return share(values, v => /\p{L}{2,}/u.test(v) && !patterns.classification.test(v) &&
        !patterns.composite.test(v) && !patterns.currency.test(v) && v.length <= 120);
    }
    case 'principioActivo': {
      return share(values, v => /\p{L}{3,}/u.test(v) && !patterns.classification.test(v) &&
        !patterns.composite.test(v) && !patterns.currency.test(v) && v.length <= 160);
    }
  }
}

export interface ColumnDetection {
  readonly mapping: Partial<Record<AnyDetectableField, string>>;
  readonly ambiguous: readonly AnyDetectableField[];
  readonly missing: readonly RequiredDetectableField[];
  /** Cuántos campos base se reconocieron por el nombre del encabezado (desempata filas de encabezado). */
  readonly headerMatches: number;
}

export function detectColumns(headers: readonly string[], rows: readonly (readonly string[])[] = []): ColumnDetection {
  const sample = rows.slice(0, 300);
  const columns = headers.map((_, index) => sample.map(row => (row[index] ?? '').trim()).filter(v => v && v !== '—' && v !== '-' && v !== '–'));
  const filled = headers.map((_, index) => sample.length === 0 ? 1 : columns[index].length / sample.length);

  const score = (field: AnyDetectableField, index: number, optional = false): number => {
    if (isPharmacyMetadataHeader(headers[index])) return 0;
    const byName = headerScore(headers[index], field);
    if (sample.length === 0) return byName;
    const byContent = contentScore(columns[index], field) * (0.5 + 0.5 * filled[index]);
    const typed = field === 'precioReferencial' || field === 'cantidadFisica' ||
      field === 'concentracion' || field === 'clasificacion' ||
      field === 'unidadesPorEnvase' || field === 'moneda' ||
      field === 'unidadesPorFraccion' || field === 'precioFraccion' ||
      field === 'precioUnidad' || field === 'unidadesSueltas';
    if (byName > 0) {
      if (typed && columns[index].length > 0 && contentScore(columns[index], field) < 0.3 && byName < 1) return 0;
      if (optional && columns[index].length === 0) return byName * 0.6;
      return 0.6 * byName + 0.4 * byContent;
    }
    if (optional) {
      if (field === 'formaFarmaceutica' && columns[index].length > 0 && contentScore(columns[index], field) >= 0.85) {
        return 0.5 * byContent;
      }
      if (field === 'moneda' && columns[index].length > 0 && contentScore(columns[index], field) >= 0.9) {
        return 0.5 * byContent;
      }
      return 0;
    }
    // Sin nombre reconocible, solo el contenido: se exige que sea muy claro y que el encabezado no pertenezca a otro campo explícito.
    if (field === 'nombre' && (headerScore(headers[index], 'codigo') >= 0.85 || headerScore(headers[index], 'principioActivo') >= 0.85)) {
      return 0;
    }
    const required = field === 'nombre' ? 0.7 : 0.8;
    return byContent >= required ? 0.5 * byContent : 0;
  };

  const mapping: Partial<Record<AnyDetectableField, string>> = {};
  const ambiguous: AnyDetectableField[] = [];
  const used = new Set<number>();

  // 0) Reservar primero columnas explícitas de Moneda, Unidades por envase, Unidades por fracción,
  //    Unidades sueltas y Precio fracción para que no contaminen stock ni precio de envase.
  const preReserved = ['moneda', 'unidadesPorEnvase', 'unidadesPorFraccion', 'unidadesSueltas', 'precioFraccion'] as const;
  for (const reservedField of preReserved) {
    const ranked = headers.map((_, index) => ({ value: score(reservedField, index, true), index }))
      .filter(item => item.value > 0 && !used.has(item.index)).sort((a, b) => b.value - a.value);
    if (ranked.length === 0) continue;
    const margin = headerScore(headers[ranked[0].index], reservedField) > 0 ? 0.02 : 0.05;
    if (ranked.length > 1 && ranked[0].value - ranked[1].value < margin) continue;
    mapping[reservedField] = headers[ranked[0].index];
    used.add(ranked[0].index);
  }

  // 1) Campos base (nombre, precio envase, stock envases obligatorios; concentración, presentación, clasificación opcionales).
  //    Nota: si existe columna de precio de envase + «Precio unitario», «Precio envase» gana precioReferencial (peso 1 vs 0.85)
  //    y «Precio unitario» queda libre para asignarse a precioUnidad en el paso 2. Si solo hay «Precio unitario», entra como precioReferencial.
  const coreTable = new Map(DETECTABLE_FIELDS.map(field => [field, headers.map((_, index) => score(field, index, false))]));
  const coreOrder = [...DETECTABLE_FIELDS].sort((a, b) => Math.max(0, ...coreTable.get(b)!) - Math.max(0, ...coreTable.get(a)!));
  for (const field of coreOrder) {
    const ranked = coreTable.get(field)!.map((value, index) => ({ value, index }))
      .filter(item => {
        if (item.value <= 0 || used.has(item.index)) return false;
        if (field === 'presentacion' && headerScore(headers[item.index], 'formaFarmaceutica') >= 1 &&
            normalizeLabel(headers[item.index]) === 'forma farmaceutica') return false;
        return true;
      }).sort((a, b) => b.value - a.value);
    if (ranked.length === 0) continue;
    const margin = headerScore(headers[ranked[0].index], field) > 0 ? 0.02 : 0.05;
    if (ranked.length > 1 && ranked[0].value - ranked[1].value < margin) { ambiguous.push(field); continue; }
    mapping[field] = headers[ranked[0].index];
    used.add(ranked[0].index);
  }

  // 2) Campos opcionales restantes (código, laboratorio, marca, forma farmacéutica, principio activo, precioUnidad).
  const preReservedSet = new Set<string>(preReserved);
  const remainingOptional = OPTIONAL_DETECTABLE_FIELDS.filter(f => !preReservedSet.has(f));
  const optionalTable = new Map(remainingOptional.map(field => [field, headers.map((_, index) => score(field, index, true))]));
  const optionalOrder = [...remainingOptional].sort((a, b) => Math.max(0, ...optionalTable.get(b)!) - Math.max(0, ...optionalTable.get(a)!));
  for (const field of optionalOrder) {
    const ranked = optionalTable.get(field)!.map((value, index) => ({ value, index }))
      .filter(item => item.value > 0 && !used.has(item.index)).sort((a, b) => b.value - a.value);
    if (ranked.length === 0) continue;
    const margin = headerScore(headers[ranked[0].index], field) > 0 ? 0.02 : 0.05;
    if (ranked.length > 1 && ranked[0].value - ranked[1].value < margin) { ambiguous.push(field); continue; }
    mapping[field] = headers[ranked[0].index];
    used.add(ranked[0].index);
  }

  // 3a) Spec 034a: si no hay columna de «nombre», «Principio activo» sirve como nombre (y se conserva también como principio activo).
  if (!mapping.nombre && mapping.principioActivo) {
    const ambIdx = ambiguous.indexOf('nombre');
    if (ambIdx >= 0) ambiguous.splice(ambIdx, 1);
    mapping.nombre = mapping.principioActivo;
  }

  // 3b) Si no hubo columna separada de principio activo, pero «nombre» es explícitamente «nombre_generico» o «principio_activo», se reutiliza.
  if (!mapping.principioActivo && !ambiguous.includes('principioActivo') && mapping.nombre) {
    const label = normalizeLabel(mapping.nombre);
    if (label === 'nombre generico' || label === 'principio activo' || label === 'dci') {
      mapping.principioActivo = mapping.nombre;
    }
  }

  const headerMatched = (field: DetectableField): boolean => {
    const col = mapping[field];
    if (!col) return false;
    if (headerScore(col, field) > 0) return true;
    return field === 'nombre' && headerScore(col, 'principioActivo') > 0;
  };

  return {
    mapping,
    ambiguous,
    missing: REQUIRED_DETECTABLE_FIELDS.filter(field => mapping[field] === undefined && !ambiguous.includes(field)),
    headerMatches: DETECTABLE_FIELDS.filter(headerMatched).length,
  };
}
