/** Spec 037 (búsqueda v2): datos derivados de una oferta solo para mostrarla. No cambia precios ni la reserva. */
import { capitalizeLabel } from '../shared/fractional-format.js';
import { DOSAGE_FORM_LABELS } from '../inventory/catalog-proposals-client.js';

export const offerKey = offer => `${offer.medicamento.id}|${offer.farmacia.id}`;

export const foldText = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

export const saleOptionsOf = offer =>
  Array.isArray(offer.opcionesVenta) && offer.opcionesVenta.length > 0 ? offer.opcionesVenta : null;

export function optionUnitCents(option) {
  if (option.precioUnitarioRefCentavos != null && Number.isFinite(Number(option.precioUnitarioRefCentavos))) return Number(option.precioUnitarioRefCentavos);
  return Number(option.unidadesPorNivel) > 0 && Number.isFinite(Number(option.precioCentavos))
    ? Number(option.precioCentavos) / Number(option.unidadesPorNivel)
    : Infinity;
}

/** La forma elegida por la persona; si no eligió, la de menor precio por unidad. */
export function chosenOption(offer, level) {
  const options = saleOptionsOf(offer);
  if (!options) return null;
  return options.find(option => option.nivel === level)
    ?? options.reduce((a, b) => (optionUnitCents(b) < optionUnitCents(a) ? b : a), options[0]);
}

/** Precio por unidad (céntimos) de la forma elegida; `null` si no se puede saber. */
export function unitCentsOf(offer, level) {
  const chosen = chosenOption(offer, level);
  const cents = chosen ? optionUnitCents(chosen) : offer.precioUnitarioRefCentavos;
  return cents !== null && cents !== undefined && Number.isFinite(Number(cents)) ? Number(cents) : null;
}

/** «Caja x30», «Blíster x10», «Tableta». */
export function levelName(option) {
  const name = capitalizeLabel(option.etiqueta);
  const pack = Number(option.unidadesPorNivel ?? 1);
  return pack > 1 ? `${name} x${pack}` : name;
}

/** Soles con dos decimales, o hasta cuatro cuando el precio por unidad no es exacto. */
export function unitSoles(cents) {
  const soles = Number(cents) / 100;
  const rounded = Math.round(soles * 100) / 100;
  return `S/ ${Math.abs(soles - rounded) < 1e-6 ? soles.toFixed(2) : Number(soles.toFixed(4))}`;
}

/** Línea bajo el nombre. El principio activo solo aparece cuando difiere del nombre comercial. */
export function presentationLine(medication) {
  const form = medication.formaFarmaceutica ? (DOSAGE_FORM_LABELS[medication.formaFarmaceutica] ?? capitalizeLabel(medication.formaFarmaceutica)) : '';
  const name = foldText(medication.nombreComercial);
  const ingredient = foldText(medication.principioActivo) === name ? '' : medication.principioActivo;
  // «presentacion» suele repetir la forma o la caja (ya visibles); se muestra si aporta el contenido (120 ml, 30 g) o si no hay forma.
  const content = !form || /\d\s*(ml|l|g|mg)\b/i.test(medication.presentacion ?? '') ? medication.presentacion : '';
  const brand = foldText(medication.marca) === name ? '' : medication.marca;
  return [ingredient, medication.concentracion, form, content, brand, medication.laboratorio].filter(Boolean).join(' · ');
}
