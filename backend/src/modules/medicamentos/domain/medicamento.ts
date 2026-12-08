import { normalizeDosageFormInput, type DosageForm } from '../contracts/dosage-form.js';

export interface MedicationAttributes {
  readonly name: string;
  readonly concentration: string;
  readonly presentation: string;
  readonly classification: string;
  readonly dosageForm?: DosageForm | '';
  readonly laboratory?: string;
  readonly brand?: string;
}

export interface MedicationReference extends MedicationAttributes {
  readonly id?: string;
  readonly dosageForm: DosageForm | '';
  readonly laboratory: string;
  readonly brand: string;
  readonly key: string;
  readonly state: 'ACTIVO';
}

function clean(value: string, limit: number): string {
  const result = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (result.length < 1 || result.length > limit || /[\p{Cc}\p{Cf}]/u.test(result)) {
    throw new Error('Atributo de medicamento inválido');
  }
  return result;
}

function cleanOptional(value: string | undefined, limit: number): string {
  if (value === undefined || value === null) return '';
  const result = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (result.length > limit || /[\p{Cc}\p{Cf}]/u.test(result)) {
    throw new Error('Atributo de medicamento inválido');
  }
  return result.toLocaleLowerCase('es-PE');
}

function cleanForm(value: string | undefined): DosageForm | '' {
  if (value === undefined || value === null || value === '') return '';
  const parsed = normalizeDosageFormInput(value);
  if (parsed === null) throw new Error('Forma farmacéutica inválida');
  return parsed;
}

/** Clave completa de identidad F02.2 (nombre, concentración, presentación, forma, condición, laboratorio y marca). */
export function catalogKey(value: MedicationAttributes): string {
  return [
    clean(value.name, 160).toLocaleLowerCase('es-PE'),
    cleanOptional(value.concentration, 80),
    cleanOptional(value.presentation, 120),
    cleanForm(value.dosageForm),
    clean(value.classification, 120).toLocaleLowerCase('es-PE'),
    cleanOptional(value.laboratory, 120),
    cleanOptional(value.brand, 120),
  ].join('\u001f');
}

/** Clave heredada de 4 campos (para emparejar el producto «sin laboratorio» en D-08). */
export function legacyCatalogKey(value: Pick<MedicationAttributes, 'name' | 'concentration' | 'presentation' | 'classification'>): string {
  return [
    clean(value.name, 160).toLocaleLowerCase('es-PE'),
    cleanOptional(value.concentration, 80),
    cleanOptional(value.presentation, 120),
    clean(value.classification, 120).toLocaleLowerCase('es-PE'),
  ].join('\u001f');
}

export function createMedicationReference(value: MedicationAttributes): MedicationReference {
  const name = clean(value.name, 160);
  const concentration = value.concentration.trim() === '' ? '' : clean(value.concentration, 80);
  const presentation = value.presentation.trim() === '' ? '' : clean(value.presentation, 120);
  const classification = clean(value.classification, 120);
  const dosageForm = cleanForm(value.dosageForm);
  const laboratory = cleanOptional(value.laboratory, 120);
  const brand = cleanOptional(value.brand, 120);
  return {
    name, concentration, presentation, classification, dosageForm, laboratory, brand,
    key: catalogKey({ name, concentration, presentation, classification, dosageForm, laboratory, brand }),
    state: 'ACTIVO',
  };
}

export function resolveReference(references: readonly MedicationReference[], query: MedicationAttributes): MedicationReference | null {
  const matches = references.filter(item => item.state === 'ACTIVO' && item.key === catalogKey(query));
  if (matches.length > 1) throw new Error('Referencia ambigua');
  return matches[0] ?? null;
}
