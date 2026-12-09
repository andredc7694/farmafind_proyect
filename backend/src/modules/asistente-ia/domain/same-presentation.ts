import type { PublicOffer } from '../../busqueda/contracts/public-search.js';
import { normalizeSearchText } from '../../busqueda/contracts/public-search-text.js';
import { DOSAGE_FORM_LABEL, type DosageForm } from './dosage-form.js';
import { byPrice, effectiveUnitPrice, offerDosageForm } from './offer-groups.js';

/**
 * Spec 035 · Información general NO clínica: comparación de precios de misma presentación.
 * - Exige producto ACTIVO (nunca INACTIVO).
 * - Exige principio activo presente (nunca «Por completar»).
 * - Exige igualdad exacta de principio activo, concentración y forma farmacéutica conocida.
 * - Presentado siempre como comparación de precios, nunca recomendación de cambiar de medicamento.
 */

export const SAME_PRESENTATION_LABEL = 'Mismo principio activo y concentración';
export const SAME_PRESENTATION_NOTICE =
  'Comparación referencial de precios de la misma presentación; no es una recomendación de cambiar de medicamento. Consulta al químico farmacéutico.';

export interface SamePresentationReference {
  readonly principioActivo: string;
  readonly concentracion: string;
  readonly forma: DosageForm;
}

export interface SamePresentationComparison {
  readonly reference: SamePresentationReference;
  readonly presentacionLabel: string;
  readonly offers: readonly PublicOffer[];
  readonly label: typeof SAME_PRESENTATION_LABEL;
  readonly notice: typeof SAME_PRESENTATION_NOTICE;
}

type OfferWithOptionalEstado = PublicOffer & {
  readonly medicamento: PublicOffer['medicamento'] & { readonly estado?: string };
};

export function isEligiblePublicOffer(offer: PublicOffer): boolean {
  const med = (offer as OfferWithOptionalEstado).medicamento;
  if (!med) return false;
  if (typeof med.estado === 'string' && med.estado.toUpperCase() !== 'ACTIVO') return false;
  if (normalizeSearchText(med.principioActivo ?? '') === '') return false;
  if (normalizeSearchText(med.concentracion ?? '') === '') return false;
  if (offerDosageForm(offer) === null) return false;
  if (!Number.isFinite(offer.precioReferencialCentavos) || offer.precioReferencialCentavos < 0) return false;
  return true;
}

export function findSamePresentationCheaperOffers(
  offers: readonly PublicOffer[],
  reference?: Partial<SamePresentationReference>,
): SamePresentationComparison | null {
  const eligible = offers.filter(isEligiblePublicOffer);
  if (eligible.length === 0) return null;

  let refPrincipio = reference?.principioActivo ? normalizeSearchText(reference.principioActivo) : '';
  let refConcentracion = reference?.concentracion ? normalizeSearchText(reference.concentracion) : '';
  let refForma: DosageForm | null = reference?.forma ?? null;

  if (!refPrincipio || !refConcentracion || !refForma) {
    // Escoge la presentación más representada (desempate por menor precio) entre las ofertas elegibles.
    const buckets = new Map<string, { ref: SamePresentationReference; items: PublicOffer[]; minPrice: number }>();
    for (const offer of eligible) {
      const principio = normalizeSearchText(offer.medicamento.principioActivo);
      const concentracion = normalizeSearchText(offer.medicamento.concentracion);
      const forma = offerDosageForm(offer)!;
      if (refPrincipio && principio !== refPrincipio) continue;
      if (refConcentracion && concentracion !== refConcentracion) continue;
      if (refForma && forma !== refForma) continue;
      const key = `${principio}|${concentracion}|${forma}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.items.push(offer);
        existing.minPrice = Math.min(existing.minPrice, effectiveUnitPrice(offer));
      } else {
        buckets.set(key, {
          ref: { principioActivo: principio, concentracion, forma },
          items: [offer],
          minPrice: effectiveUnitPrice(offer),
        });
      }
    }
    const ranked = [...buckets.values()].sort((a, b) => b.items.length - a.items.length || a.minPrice - b.minPrice);
    if (ranked.length === 0) return null;
    refPrincipio = ranked[0].ref.principioActivo;
    refConcentracion = ranked[0].ref.concentracion;
    refForma = ranked[0].ref.forma;
  }

  const matched = eligible
    .filter(
      offer =>
        normalizeSearchText(offer.medicamento.principioActivo) === refPrincipio &&
        normalizeSearchText(offer.medicamento.concentracion) === refConcentracion &&
        offerDosageForm(offer) === refForma,
    )
    .sort(byPrice);

  if (matched.length === 0) return null;

  const displayPrincipio = matched[0].medicamento.principioActivo;
  const displayConc = matched[0].medicamento.concentracion;
  const formLabel = DOSAGE_FORM_LABEL[refForma];

  return {
    reference: { principioActivo: refPrincipio, concentracion: refConcentracion, forma: refForma },
    presentacionLabel: `${displayPrincipio} ${displayConc} (${formLabel})`,
    offers: matched,
    label: SAME_PRESENTATION_LABEL,
    notice: SAME_PRESENTATION_NOTICE,
  };
}
