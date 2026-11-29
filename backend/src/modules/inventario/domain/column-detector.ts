import { formsIn } from '../../medicamentos/contracts/dosage-form.js';

/**
 * Detector determinista de columnas de inventario (enmienda F02.1 + F02.2 T009). Sin IA ni servicios externos.
 * Puntúa cada columna combinando (a) el nombre normalizado, con tolerancia a pequeñas diferencias, y (b) su contenido.
 * Un empate real no se resuelve en silencio: el campo queda «ambiguo» y se pregunta solo por él.
 */
export const DETECTABLE_FIELDS = ['nombre', 'concentracion', 'presentacion', 'clasificacion', 'precioReferencial', 'cantidadFisica'] as const;
export type DetectableField = (typeof DETECTABLE_FIELDS)[number];

export const OPTIONAL_DETECTABLE_FIELDS = ['codigo', 'laboratorio', 'marca', 'formaFarmaceutica', 'principioActivo'] as const;
export type OptionalDetectableField = (typeof OPTIONAL_DETECTABLE_FIELDS)[number];

export type AnyDetectableField = DetectableField | OptionalDetectableField;

/** [nombre normalizado, peso]. «categoria terapeutica» NO es la clasificación (condición de venta). */
const synonyms: Readonly<Record<AnyDetectableField, readonly (readonly [string, number])[]>> = {
  nombre: [['nombre', 1], ['medicamento', 1], ['producto', 1], ['nombre generico', 1], ['nombre producto', 1],
    ['nombre comercial', 0.8], ['descripcion', 0.7], ['articulo', 0.7]],
  concentracion: [['concentracion', 1], ['potencia', 0.7]],
  presentacion: [['presentacion', 1], ['forma farmaceutica', 0.85], ['forma', 0.7], ['envase', 0.7], ['empaque', 0.7]],
  clasificacion: [['condicion venta', 1], ['clasificacion', 1], ['tipo venta', 0.9]],
  precioReferencial: [['precio', 1], ['precio unitario', 1], ['precio referencial', 1], ['precio regular', 1], ['precio venta', 1],
    ['pvp', 1], ['precio efectivo', 0.75], ['valor venta', 0.7]],
  cantidadFisica: [['cantidad', 1], ['cantidad fisica', 1], ['stock', 1], ['stock disponible', 1], ['stock unidades', 1],
    ['existencia', 1], ['existencias', 1], ['saldo', 0.75], ['inventario', 0.7], ['unidades', 0.7]],
  codigo: [['codigo', 1], ['cod', 0.9], ['sku', 0.9], ['codigo producto', 1], ['codigo interno', 0.9], ['codigo medicamento', 0.95]],
  laboratorio: [['laboratorio', 1], ['lab', 0.85], ['fabricante', 0.9]],
  marca: [['marca', 1], ['nombre comercial', 1], ['marca comercial', 1]],
  formaFarmaceutica: [['forma farmaceutica', 1], ['forma', 0.9]],
  principioActivo: [['principio activo', 1], ['dci', 0.9], ['nombre generico', 0.95], ['principio', 0.8]],
};

export function normalizeLabel(value: string): string {
  return value.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[_\-.()/]+/g, ' ')
    .replace(/\b(de|del|el|la|en|sol|soles|s)\b/g, ' ').replace(/\s+/g, ' ').trim();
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
  price: /^(s\/\.?\s*)?\d{1,12}([.,]\d{1,2})?$/i,
  integer: /^\d{1,9}$/,
  concentration: /^\d+([.,]\d+)?\s*(mg|g|mcg|µg|ug|ml|ui|%|meq)(\s*\/\s*(\d+([.,]\d+)?\s*)?(ml|g|mg|dosis|puff|gota|h))?(\s*\+\s*\d+([.,]\d+)?\s*(mg|g|mcg|ml|ui|%))*$/i,
  presentation: /\b(caja|frasco|tubo|bl[ií]ster|sobre|ampollas?|bolsa|inhalador|tabletas?|c[aá]psulas?|jarabe|crema|gotas|suspensi[oó]n|ung[uü]ento|inyectable|supositorios?|parche)\b|\bx\s*\d+/i,
  classification: /venta\s+(con|sin|bajo)\s+receta|venta\s+libre|receta|\botc\b|controlad/i,
  composite: /\d+([.,]\d+)?\s*(mg|g|mcg|ml|ui|%)\b/i,
  code: /^[A-Za-z0-9][A-Za-z0-9._-]{1,40}$/,
};

function share(values: readonly string[], test: (value: string) => boolean): number {
  return values.length === 0 ? 0 : values.filter(test).length / values.length;
}

function contentScore(values: readonly string[], field: AnyDetectableField): number {
  if (values.length === 0) return 0;
  switch (field) {
    case 'precioReferencial': {
      const base = share(values, v => patterns.price.test(v));
      return values.some(v => /^s\/|[.,]\d/i.test(v)) ? base : base * 0.5;
    }
    case 'cantidadFisica': return share(values, v => patterns.integer.test(v));
    case 'concentracion': return share(values, v => patterns.concentration.test(v));
    case 'presentacion': return share(values, v => patterns.presentation.test(v) && !patterns.concentration.test(v));
    case 'clasificacion': return share(values, v => patterns.classification.test(v));
    case 'nombre': {
      const text = share(values, v => /\p{L}{3,}/u.test(v) && !patterns.classification.test(v) && !patterns.composite.test(v) &&
        !patterns.presentation.test(v) && v.length <= 160);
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
      const text = share(values, v => /\p{L}{2,}/u.test(v) && !patterns.classification.test(v) && !patterns.composite.test(v) && v.length <= 120);
      return text;
    }
    case 'marca': {
      return share(values, v => /\p{L}{2,}/u.test(v) && !patterns.classification.test(v) && !patterns.composite.test(v) && v.length <= 120);
    }
    case 'principioActivo': {
      return share(values, v => /\p{L}{3,}/u.test(v) && !patterns.classification.test(v) && !patterns.composite.test(v) && v.length <= 160);
    }
  }
}

export interface ColumnDetection {
  readonly mapping: Partial<Record<AnyDetectableField, string>>;
  readonly ambiguous: readonly AnyDetectableField[];
  readonly missing: readonly DetectableField[];
  /** Cuántos campos obligatorios se reconocieron por el nombre del encabezado (desempata filas de encabezado). */
  readonly headerMatches: number;
}

export function detectColumns(headers: readonly string[], rows: readonly (readonly string[])[] = []): ColumnDetection {
  const sample = rows.slice(0, 300);
  const columns = headers.map((_, index) => sample.map(row => (row[index] ?? '').trim()).filter(v => v && v !== '—' && v !== '-' && v !== '–'));
  const filled = headers.map((_, index) => sample.length === 0 ? 1 : columns[index].length / sample.length);
  const score = (field: AnyDetectableField, index: number, optional = false): number => {
    const byName = headerScore(headers[index], field);
    if (sample.length === 0) return byName;
    const byContent = contentScore(columns[index], field) * (0.5 + 0.5 * filled[index]);
    const typed = field === 'precioReferencial' || field === 'cantidadFisica' || field === 'concentracion' || field === 'clasificacion';
    if (byName > 0) {
      // En campos con formato propio, un contenido que contradice al nombre descarta la columna (p. ej. «disponible: Sí/No»).
      if (typed && columns[index].length > 0 && contentScore(columns[index], field) < 0.3 && byName < 1) return 0;
      if (optional && columns[index].length === 0) return byName * 0.6;
      return 0.6 * byName + 0.4 * byContent;
    }
    // Las columnas opcionales (código, laboratorio, marca, forma, principio activo) se reconocen por encabezado,
    // o solo por contenido inequívoco para forma farmacéutica cuando no hay empate.
    if (optional) {
      if (field === 'formaFarmaceutica' && columns[index].length > 0 && contentScore(columns[index], field) >= 0.85) {
        return 0.5 * byContent;
      }
      return 0;
    }
    // Sin nombre reconocible, solo el contenido: se exige que sea muy claro.
    const required = field === 'nombre' ? 0.7 : 0.8;
    return byContent >= required ? 0.5 * byContent : 0;
  };

  const mapping: Partial<Record<AnyDetectableField, string>> = {};
  const ambiguous: AnyDetectableField[] = [];
  const used = new Set<number>();

  // 1) Campos obligatorios
  const requiredTable = new Map(DETECTABLE_FIELDS.map(field => [field, headers.map((_, index) => score(field, index, false))]));
  const requiredOrder = [...DETECTABLE_FIELDS].sort((a, b) => Math.max(0, ...requiredTable.get(b)!) - Math.max(0, ...requiredTable.get(a)!));
  for (const field of requiredOrder) {
    const ranked = requiredTable.get(field)!.map((value, index) => ({ value, index }))
      .filter(item => item.value > 0 && !used.has(item.index)).sort((a, b) => b.value - a.value);
    if (ranked.length === 0) continue;
    const margin = headerScore(headers[ranked[0].index], field) > 0 ? 0.02 : 0.05;
    if (ranked.length > 1 && ranked[0].value - ranked[1].value < margin) { ambiguous.push(field); continue; }
    mapping[field] = headers[ranked[0].index];
    used.add(ranked[0].index);
  }

  // 2) Campos opcionales F02.2 (código, laboratorio, marca, forma farmacéutica, principio activo)
  const optionalTable = new Map(OPTIONAL_DETECTABLE_FIELDS.map(field => [field, headers.map((_, index) => score(field, index, true))]));
  const optionalOrder = [...OPTIONAL_DETECTABLE_FIELDS].sort((a, b) => Math.max(0, ...optionalTable.get(b)!) - Math.max(0, ...optionalTable.get(a)!));
  for (const field of optionalOrder) {
    const ranked = optionalTable.get(field)!.map((value, index) => ({ value, index }))
      .filter(item => item.value > 0 && !used.has(item.index)).sort((a, b) => b.value - a.value);
    if (ranked.length === 0) continue;
    const margin = headerScore(headers[ranked[0].index], field) > 0 ? 0.02 : 0.05;
    if (ranked.length > 1 && ranked[0].value - ranked[1].value < margin) { ambiguous.push(field); continue; }
    mapping[field] = headers[ranked[0].index];
    used.add(ranked[0].index);
  }

  // Si no hubo columna separada de principio activo, pero «nombre» es explícitamente «nombre_generico» o «principio_activo», se reutiliza.
  if (!mapping.principioActivo && !ambiguous.includes('principioActivo') && mapping.nombre) {
    const label = normalizeLabel(mapping.nombre);
    if (label === 'nombre generico' || label === 'principio activo' || label === 'dci') {
      mapping.principioActivo = mapping.nombre;
    }
  }

  return {
    mapping,
    ambiguous,
    missing: DETECTABLE_FIELDS.filter(field => mapping[field] === undefined && !ambiguous.includes(field)),
    headerMatches: DETECTABLE_FIELDS.filter(field => mapping[field] !== undefined && headerScore(mapping[field]!, field) > 0).length,
  };
}
