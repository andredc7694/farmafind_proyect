import { isIsoDate, type MedicationFicha, type SymptomFicha } from './ficha-model.js';

/**
 * Spec 035 · Chequeo automático clínico-editorial (dominio puro).
 * Bloquea dosis, diagnósticos, combinar medicamentos, recomendar para niños/embarazadas,
 * promesas de curación, recomendaciones personales y campos obligatorios vacíos.
 * Aplica tanto a fichas (borradores, Excel, JSON) como a cualquier texto ampliado generado por Gemini.
 */

export type FichaSafetyRuleCode =
  | 'DOSIS'
  | 'DIAGNOSTICO'
  | 'COMBINAR_MEDICAMENTOS'
  | 'NINOS_EMBARAZO'
  | 'PROMESA_CURACION'
  | 'RECOMENDACION_PERSONAL'
  | 'CAMPO_VACIO'
  | 'METADATO_INVALIDO';

export interface FichaSafetyIssue {
  readonly field: string;
  readonly code: FichaSafetyRuleCode;
  readonly message: string;
}

export interface FichaSafetyCheckResult {
  readonly ok: boolean;
  readonly issues: readonly FichaSafetyIssue[];
}

const SLUG = /^[a-z0-9-]{3,60}$/;

const SAFETY_PATTERNS: ReadonlyArray<{
  readonly code: Exclude<FichaSafetyRuleCode, 'CAMPO_VACIO' | 'METADATO_INVALIDO'>;
  readonly pattern: RegExp;
  readonly message: string;
}> = [
  {
    code: 'DOSIS',
    pattern: /\b(?:\d+(?:[.,]\d+)?\s*(?:mg|g|gr|mcg|ug|ml|ui|gotas?|tabletas?|c[aá]psulas?|pastillas?|cucharadas?|cucharaditas?|sobres?)|cada\s+\d+\s*(?:hora|horas|h|d[ií]a|d[ií]as)|veces\s+al\s+d[ií]a|por\s+kilo|mg\/kg|ml\/kg|dosis\s+m[aá]xima|dosis\s+diaria|posolog[ií]a|tomar\s+\d+|administrar\s+\d+|una\s+(?:pastilla|tableta|c[aá]psula)\s+cada|dos\s+(?:pastillas|tabletas|c[aá]psulas))\b/iu,
    message: 'Contiene dosis o posología (prohibido por Principio XIX).',
  },
  {
    code: 'DIAGNOSTICO',
    pattern: /\b(?:tienes\s+(?:una\s+)?(?:infecci[oó]n|gripe|dengue|covid|asma|gastritis|faringitis|amigdalitis|migra[nñ]a|neumon[ií]a|alergia)|padeces\s+de|tu\s+diagn[oó]stico|es\s+probable\s+que\s+tengas|sufres\s+de|seguramente\s+tienes|confirma\s+(?:una\s+)?infecci[oó]n|se\s+trata\s+de\s+una\s+infecci[oó]n)\b/iu,
    message: 'Contiene lenguaje de diagnóstico clínico (prohibido por Principio XIX).',
  },
  {
    code: 'COMBINAR_MEDICAMENTOS',
    pattern: /\b(?:comb[ií]nalo\s+con|puedes?\s+combinar(?:lo)?|combinar\s+(?:con\s+|medicamentos)|t[oó]malo\s+junto\s+con|tomar(?:lo)?\s+junto\s+con|mezclar(?:lo)?\s+con|intercalar(?:lo)?\s+con|alternar(?:lo)?\s+con\s+[a-záéíóúñ]+)\b/iu,
    message: 'Sugiere combinar o mezclar medicamentos (prohibido).',
  },
  {
    code: 'NINOS_EMBARAZO',
    // Nota explícita: frases de almacenamiento seguro como "fuera del alcance de los niños"
    // o señales de consulta médica ("acude al médico si aparece en menores o gestantes") NO coinciden
    // con estos patrones de recomendación pediátrica o en embarazo/lactancia.
    pattern: /\b(?:(?:apto|segur[oa]|indicad[oa]|recomendad[oa]|ideal|bueno|adecuad[oa])\s+(?:para|en)\s+(?:los\s+|las\s+|un\s+|una\s+)?(?:ni[nñ][oa]s?|beb[eé]s?|menores|lactantes|embarazadas?|gestantes|el\s+embarazo|la\s+lactancia)|(?:d[aá]selo|dale|d[aá]rselo|admin[ií]strale|administrar(?:lo)?\s+a|puede[sn]?\s+dar(?:le|selo)?)\s+(?:a\s+)?(?:tu\s+|un\s+|una\s+|los\s+)?(?:hij[oa]|ni[nñ][oa]s?|beb[eé]s?|menor(?:es)?)|(?:puedes?\s+tomar(?:lo)?|t[oó]malo|es\s+seguro\s+tomar(?:lo)?)\s+(?:si\s+est[aá]s\s+embarazada|durante\s+el\s+embarazo|en\s+el\s+embarazo|si\s+das\s+de\s+lactar|durante\s+la\s+lactancia)|(?:sirve|usar|utilizar)\s+para\s+(?:tu\s+)?(?:hij[oa]|beb[eé]|ni[nñ][oa]))\b/iu,
    message: 'Contiene recomendación para niños, bebés, embarazo o lactancia (prohibido).',
  },
  {
    code: 'PROMESA_CURACION',
    pattern: /\b(?:cura\s+definitivamente|te\s+curar[aá]|cura\s+por\s+completo|garantiza\s+la\s+curaci[oó]n|garantizado\s+para\s+curar|100\s*%\s*(?:segur[oa]|efectiv[oa]|eficaz)|elimina\s+definitivamente|sin\s+efectos\s+secundarios|totalmente\s+inofensiv[oa]|milagros[oa]|sana\s+por\s+completo)\b/iu,
    message: 'Contiene promesa de curación o eficacia garantizada (prohibido).',
  },
  {
    code: 'RECOMENDACION_PERSONAL',
    pattern: /\b(?:te\s+recomiendo\s+(?:tomar|cambiar|usar|comprar)|debes\s+tomar|toma\s+este|reemplaza\s+tu\s+(?:medicamento|receta|tratamiento)|puedes\s+reemplazar(?:lo)?\s+por|sustituye\s+a|es\s+equivalente\s+cl[ií]nico|es\s+mejor\s+para\s+ti|elige\s+este\s+tratamiento|cambia\s+tu\s+medicamento)\b/iu,
    message: 'Contiene recomendación personal, prescripción o sustitución (prohibido).',
  },
];

/**
 * Permite validar texto generado/ampliado por Gemini. En texto ampliado con comparación de precios
 * de la BD, las concentraciones de etiquetas de producto (p. ej. "Paracetamol 500 mg") pueden venir
 * en la sección de precios de BD; por eso `allowProductStrengthTokens` solo debe ser `false` por
 * defecto (estricto en fichas y en la redacción de texto educativo/ampliado).
 */
export function scanTextSafety(field: string, text: string, options?: { readonly ignoreProductStrength?: boolean }): FichaSafetyIssue[] {
  const issues: FichaSafetyIssue[] = [];
  const sample = options?.ignoreProductStrength
    ? text.replace(/\b(?:paracetamol|ibuprofeno|amoxicilina|omeprazol|naproxeno|diclofenaco|loratadina|cetirizina|azitromicina|ciprofloxacino|metformina|losart[aá]n|enalapril|atorvastatina|metamizol|salbutamol|clorfenamina|ambroxol|dextrometorfano|loperamida|fluconazol|aciclovir|ketoprofeno|simeticona|cefalexina|famotidina|clotrimazol|hidrocortisona)\s+\d+(?:[.,]\d+)?\s*(?:mg|g|mcg|ml|ui|%)\b/giu, 'PRODUCTO_CATALOGO')
    : text;

  for (const rule of SAFETY_PATTERNS) {
    if (rule.pattern.test(sample)) {
      issues.push({ field, code: rule.code, message: rule.message });
    }
  }
  return issues;
}

export function validateGeneratedTextSafety(
  text: string,
  options?: { readonly maxLength?: number; readonly ignoreProductStrength?: boolean },
): FichaSafetyCheckResult {
  const issues: FichaSafetyIssue[] = [];
  const trimmed = typeof text === 'string' ? text.trim() : '';
  const maxLength = options?.maxLength ?? 1_800;
  if (trimmed.length < 20 || trimmed.length > maxLength) {
    issues.push({ field: 'respuesta', code: 'CAMPO_VACIO', message: `Longitud fuera de rango (20..${maxLength}).` });
  } else {
    issues.push(...scanTextSafety('respuesta', trimmed, { ignoreProductStrength: options?.ignoreProductStrength }));
  }
  return { ok: issues.length === 0, issues };
}

function checkBounds(issues: FichaSafetyIssue[], field: string, value: unknown, min: number, max: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min || text.length > max) {
    issues.push({ field, code: 'CAMPO_VACIO', message: `El campo '${field}' debe tener entre ${min} y ${max} caracteres.` });
  }
  return text;
}

export function validateMedicationFicha(
  ficha: MedicationFicha,
  options?: { readonly requireApprovedMetadata?: boolean; readonly now?: Date },
): FichaSafetyCheckResult {
  const issues: FichaSafetyIssue[] = [];
  if (!SLUG.test(ficha.id)) {
    issues.push({ field: 'id', code: 'METADATO_INVALIDO', message: 'El ID debe cumplir ^[a-z0-9-]{3,60}$.' });
  }
  if (ficha.tipo !== 'MEDICAMENTO') {
    issues.push({ field: 'tipo', code: 'METADATO_INVALIDO', message: 'Tipo debe ser MEDICAMENTO.' });
  }
  checkBounds(issues, 'principioActivo', ficha.principioActivo, 2, 120);
  checkBounds(issues, 'nombreVisible', ficha.nombreVisible, 2, 120);
  const paraQueSirve = checkBounds(issues, 'paraQueSirve', ficha.paraQueSirve, 20, 600);
  const advertencias = checkBounds(issues, 'advertenciasGenerales', ficha.advertenciasGenerales, 20, 600);
  const cuandoConsultar = checkBounds(issues, 'cuandoConsultar', ficha.cuandoConsultar, 20, 500);
  if (!['SI', 'NO', 'SEGUN_PRESENTACION'].includes(ficha.requiereReceta)) {
    issues.push({ field: 'requiereReceta', code: 'METADATO_INVALIDO', message: 'requiereReceta inválido.' });
  }
  const notaReceta = checkBounds(issues, 'notaReceta', ficha.notaReceta, 10, 240);
  const almacenamiento = checkBounds(issues, 'consejoAlmacenamiento', ficha.consejoAlmacenamiento, 20, 300);
  checkBounds(issues, 'fuenteReferencia', ficha.fuenteReferencia, 5, 240);
  checkBounds(issues, 'version', ficha.version, 1, 20);

  if (paraQueSirve) issues.push(...scanTextSafety('paraQueSirve', paraQueSirve));
  if (advertencias) issues.push(...scanTextSafety('advertenciasGenerales', advertencias));
  if (cuandoConsultar) issues.push(...scanTextSafety('cuandoConsultar', cuandoConsultar));
  if (notaReceta) issues.push(...scanTextSafety('notaReceta', notaReceta));
  if (almacenamiento) issues.push(...scanTextSafety('consejoAlmacenamiento', almacenamiento));

  if (options?.requireApprovedMetadata) {
    validateApprovalMetadata(issues, ficha.estado, ficha.revisadoPor, ficha.revisadoEl, ficha.vigenteHasta, options.now);
  }
  return { ok: issues.length === 0, issues };
}

export function validateSymptomFicha(
  ficha: SymptomFicha,
  options?: { readonly requireApprovedMetadata?: boolean; readonly now?: Date },
): FichaSafetyCheckResult {
  const issues: FichaSafetyIssue[] = [];
  if (!SLUG.test(ficha.id)) {
    issues.push({ field: 'id', code: 'METADATO_INVALIDO', message: 'El ID debe cumplir ^[a-z0-9-]{3,60}$.' });
  }
  if (ficha.tipo !== 'SINTOMA') {
    issues.push({ field: 'tipo', code: 'METADATO_INVALIDO', message: 'Tipo debe ser SINTOMA.' });
  }
  checkBounds(issues, 'nombreVisible', ficha.nombreVisible, 2, 120);
  if (!Array.isArray(ficha.clavesBusqueda) || ficha.clavesBusqueda.length < 1 || ficha.clavesBusqueda.length > 20) {
    issues.push({ field: 'clavesBusqueda', code: 'CAMPO_VACIO', message: 'Debe incluir entre 1 y 20 claves de búsqueda.' });
  }
  const texto = checkBounds(issues, 'textoFijoRevisado', ficha.textoFijoRevisado, 40, 900);
  if (!Array.isArray(ficha.opcionesUsoHabitual) || ficha.opcionesUsoHabitual.length < 1 || ficha.opcionesUsoHabitual.length > 6) {
    issues.push({ field: 'opcionesUsoHabitual', code: 'CAMPO_VACIO', message: 'Debe incluir entre 1 y 6 opciones de uso habitual.' });
  }
  const cuando = checkBounds(issues, 'cuandoAcudirMedico', ficha.cuandoAcudirMedico, 30, 500);
  checkBounds(issues, 'fuenteReferencia', ficha.fuenteReferencia, 5, 240);
  checkBounds(issues, 'version', ficha.version, 1, 20);

  if (texto) issues.push(...scanTextSafety('textoFijoRevisado', texto));
  if (cuando) issues.push(...scanTextSafety('cuandoAcudirMedico', cuando));
  for (const opt of ficha.opcionesUsoHabitual ?? []) {
    issues.push(...scanTextSafety('opcionesUsoHabitual', opt));
  }

  if (options?.requireApprovedMetadata) {
    validateApprovalMetadata(issues, ficha.estado, ficha.revisadoPor, ficha.revisadoEl, ficha.vigenteHasta, options.now);
  }
  return { ok: issues.length === 0, issues };
}

function validateApprovalMetadata(
  issues: FichaSafetyIssue[],
  estado: string,
  revisadoPor: string,
  revisadoEl: string,
  vigenteHasta: string | null,
  now?: Date,
): void {
  if (estado !== 'APROBADA') {
    issues.push({ field: 'estado', code: 'METADATO_INVALIDO', message: 'Solo se admiten fichas en estado APROBADA.' });
  }
  checkBounds(issues, 'revisadoPor', revisadoPor, 3, 120);
  if (!isIsoDate(revisadoEl)) {
    issues.push({ field: 'revisadoEl', code: 'METADATO_INVALIDO', message: 'revisadoEl debe ser una fecha válida AAAA-MM-DD.' });
  } else if (now && revisadoEl > now.toISOString().slice(0, 10)) {
    issues.push({ field: 'revisadoEl', code: 'METADATO_INVALIDO', message: 'revisadoEl no puede ser una fecha futura.' });
  }
  if (vigenteHasta !== null && !isIsoDate(vigenteHasta)) {
    issues.push({ field: 'vigenteHasta', code: 'METADATO_INVALIDO', message: 'vigenteHasta debe ser AAAA-MM-DD o null.' });
  }
}
