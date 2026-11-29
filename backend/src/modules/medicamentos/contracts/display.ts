import { DOSAGE_FORM_LABEL, isDosageForm } from './dosage-form.js';

/**
 * F02.2 · D-14 A: laboratorio y marca se guardan en minúsculas en el catálogo y se muestran
 * con mayúscula inicial en cada palabra («Sierra Farma», «Laboratorio Bago», «Mk»).
 */
export function formatDisplayTitle(value: string | null | undefined): string {
  const text = String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!text) return '';
  return text.split(' ').map(word => {
    const chars = [...word];
    if (chars.length === 0) return '';
    return chars[0].toLocaleUpperCase('es-PE') + chars.slice(1).join('').toLocaleLowerCase('es-PE');
  }).join(' ');
}

export function formatDosageFormLabel(value: string | null | undefined): string {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return '';
  return isDosageForm(raw) ? DOSAGE_FORM_LABEL[raw] : raw;
}
