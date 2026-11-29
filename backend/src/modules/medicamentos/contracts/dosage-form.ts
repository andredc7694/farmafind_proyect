/**
 * F02.2 / F06.2 · Lista cerrada y deducción de forma farmacéutica compartida entre catálogo, importación y asistente.
 * D-01 A, D-06 A, D-13 A: «vial» / «viales» cuenta como «inyectable» en la normalización de aplicación (sin cambiar SQL).
 */
export const DOSAGE_FORMS = ['tableta', 'capsula', 'jarabe', 'suspension', 'solucion', 'gotas', 'crema', 'gel', 'unguento',
  'inyectable', 'supositorio', 'ovulo', 'sobre', 'parche', 'spray', 'inhalador'] as const;
export type DosageForm = typeof DOSAGE_FORMS[number];

export const DOSAGE_FORM_LABEL: Readonly<Record<DosageForm, string>> = Object.freeze({
  tableta: 'tableta', capsula: 'cápsula', jarabe: 'jarabe', suspension: 'suspensión', solucion: 'solución', gotas: 'gotas',
  crema: 'crema', gel: 'gel', unguento: 'ungüento', inyectable: 'inyectable', supositorio: 'supositorio', ovulo: 'óvulo',
  sobre: 'sobre', parche: 'parche', spray: 'spray', inhalador: 'inhalador',
});

const PATTERNS: ReadonlyArray<readonly [DosageForm, RegExp]> = [
  ['tableta', /\b(?:tabletas?|tab|comprimidos?|grageas?)\b/],
  ['capsula', /\bcapsulas?\b/],
  ['jarabe', /\bjarabes?\b/],
  ['suspension', /\bsuspension(?:es)?\b/],
  ['solucion', /\bsolucion(?:es)?\b/],
  ['gotas', /\bgotas?\b/],
  ['crema', /\bcremas?\b/],
  ['gel', /\bgel(?:es)?\b/],
  ['unguento', /\b(?:unguentos?|pomadas?)\b/],
  ['inyectable', /\b(?:inyectables?|ampollas?|vial(?:es)?)\b/],
  ['supositorio', /\bsupositorios?\b/],
  ['ovulo', /\bovulos?\b/],
  ['sobre', /\b(?:sobres?|polvo)\b/],
  ['parche', /\bparches?\b/],
  ['spray', /\b(?:spray|aerosol)\b/],
  ['inhalador', /\binhalador(?:es)?\b/],
];

function foldFormText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Formas nombradas en un texto (columna de forma, presentación publicada o frase de la persona). */
export function formsIn(text: string): DosageForm[] {
  const normalized = foldFormText(text);
  if (!normalized) return [];
  return PATTERNS.filter(([, pattern]) => pattern.test(normalized)).map(([form]) => form);
}

/** Forma de un texto (presentación, columna o nombre + presentación): exactamente una forma conocida, o null. */
export function dosageForm(text: string): DosageForm | null {
  const found = formsIn(text);
  return found.length === 1 ? found[0] : null;
}

/** Normaliza un valor de forma (p. ej. columna explícita o propuesta): vacío = '', conocido = DosageForm, inválido = null. */
export function normalizeDosageFormInput(raw: string | null | undefined): DosageForm | '' | null {
  const trimmed = String(raw ?? '').normalize('NFKC').trim();
  if (!trimmed || /^[-—–]+$/.test(trimmed) || /^(?:n\/?a|ningun[ao]|sin forma)$/i.test(trimmed)) return '';
  const folded = foldFormText(trimmed);
  if (isDosageForm(folded)) return folded;
  return dosageForm(trimmed);
}

export function isDosageForm(value: unknown): value is DosageForm {
  return typeof value === 'string' && (DOSAGE_FORMS as readonly string[]).includes(value);
}

/** Palabras de forma o envase (normalizadas) que no forman parte del nombre del medicamento. */
export const FORM_WORD = /^(?:tabletas?|tab|comprimidos?|grageas?|capsulas?|jarabes?|suspension(?:es)?|solucion(?:es)?|gotas?|cremas?|gel(?:es)?|unguentos?|pomadas?|inyectables?|ampollas?|vial(?:es)?|supositorios?|ovulos?|sobres?|polvo|parches?|spray|aerosol|inhalador(?:es)?|cajas?|frascos?|blister|unidad(?:es)?)$/;
