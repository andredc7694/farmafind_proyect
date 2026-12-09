import type { PublicOffer } from '../../busqueda/contracts/public-search.js';
import { normalizeSearchText } from '../../busqueda/contracts/public-search-text.js';
import { sameStrength } from './assistant-language.js';
import type { AssistantCard, AssistantChoice, ConversationCitation } from './conversation-contract.js';
import { DOSAGE_FORM_LABEL, dosageForm, formsIn, isDosageForm, type DosageForm } from './dosage-form.js';

/** F06.2: agrupa ofertas públicas por principio activo + concentración + forma (FR-007) y arma tarjetas (FR-005). */
export interface OfferGroup {
  readonly key: string;
  readonly principio: string;
  readonly concentracion: string;
  readonly strength: string | null;
  readonly form: DosageForm | null;
  readonly offers: readonly PublicOffer[];
}

const STRENGTH = /\b(\d+(?:\.\d+)?) (mg|g|mcg|ug|ml|ui|%)(?=\s|$)/;
export const strengthOf = (concentracion: string): string | null => {
  const match = STRENGTH.exec(normalizeSearchText(concentracion));
  return match ? `${match[1]} ${match[2]}` : null;
};
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase('es-PE') + text.slice(1);
export const soles = (cents: number) => `S/ ${(cents / 100).toFixed(2)}`;

/** F02.2 FR-009: forma del catálogo primero; si está vacía, deducción de la presentación (F06.2 D-04). */
export function offerDosageForm(offer: PublicOffer): DosageForm | null {
  const catalogForm = offer.medicamento.formaFarmaceutica?.trim().toLowerCase() ?? '';
  if (catalogForm && isDosageForm(catalogForm)) return catalogForm;
  return dosageForm(offer.medicamento.presentacion);
}

export function filterVariant(offers: readonly PublicOffer[], strength: string | null, form: DosageForm | null): PublicOffer[] {
  return offers.filter(offer => {
    if (strength && !sameStrength(offer.medicamento.concentracion, strength)) return false;
    if (!form) return true;
    const resolved = offerDosageForm(offer);
    return resolved ? resolved === form : formsIn(offer.medicamento.presentacion).includes(form);
  });
}

export function groupOffers(offers: readonly PublicOffer[]): OfferGroup[] {
  const groups = new Map<string, { principio: string; concentracion: string; form: DosageForm | null; offers: PublicOffer[] }>();
  for (const offer of offers) {
    const form = offerDosageForm(offer);
    const key = `${normalizeSearchText(offer.medicamento.principioActivo)}|${normalizeSearchText(offer.medicamento.concentracion)}|${form ?? '?'}`;
    const group = groups.get(key) ?? { principio: offer.medicamento.principioActivo, concentracion: offer.medicamento.concentracion, form, offers: [] };
    group.offers.push(offer);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, group]) => ({ key, ...group, strength: strengthOf(group.concentracion) }));
}

export function combineOfferGroups(groups: readonly OfferGroup[], askStrength: string | null = null): OfferGroup {
  const first = groups[0];
  return {
    key: `${normalizeSearchText(first.principio)}|${normalizeSearchText(askStrength ?? first.concentracion)}|all`,
    principio: first.principio,
    concentracion: askStrength ?? first.concentracion,
    strength: askStrength ?? first.strength,
    form: null,
    offers: groups.flatMap(g => g.offers),
  };
}

export type ResolvedOfferGroups =
  | { readonly kind: 'single'; readonly group: OfferGroup }
  | { readonly kind: 'ask'; readonly groups: readonly OfferGroup[]; readonly includeAllButton: boolean; readonly allStrength: string | null };

/**
 * F02.2 / F06.2: resuelve grupos mixtos (ofertas antiguas sin forma + nuevas con forma).
 * - Misma concentración con sin forma + UNA sola forma real → se muestran juntas ordenadas por precio.
 * - Misma concentración con sin forma + DOS o más formas reales → pregunta solo entre formas reales + «Ver todas».
 * - Varias concentraciones → nunca emite un botón separado para «sin forma» cuando esa concentración tiene formas reales.
 */
export function resolveOfferGroups(groups: readonly OfferGroup[], askStrength: string | null): ResolvedOfferGroups {
  if (groups.length <= 1) return { kind: 'single', group: groups[0] };
  const byStrength = new Map<string, OfferGroup[]>();
  for (const group of groups) {
    const k = group.strength ?? normalizeSearchText(group.concentracion);
    const list = byStrength.get(k) ?? [];
    list.push(group);
    byStrength.set(k, list);
  }
  if (byStrength.size === 1) {
    const real = groups.filter(g => g.form !== null);
    const unknown = groups.filter(g => g.form === null);
    const distinctRealForms = new Set(real.map(g => g.form)).size;
    if (distinctRealForms <= 1) {
      return { kind: 'single', group: combineOfferGroups(groups, askStrength) };
    }
    if (unknown.length > 0 && distinctRealForms >= 2) {
      return { kind: 'ask', groups: real, includeAllButton: true, allStrength: askStrength ?? groups[0].strength };
    }
    return { kind: 'ask', groups: real, includeAllButton: false, allStrength: null };
  }
  const flattened: OfferGroup[] = [];
  for (const bucket of byStrength.values()) {
    const real = bucket.filter(g => g.form !== null);
    const unknown = bucket.filter(g => g.form === null);
    const distinctRealForms = new Set(real.map(g => g.form)).size;
    if (unknown.length > 0 && distinctRealForms <= 1) {
      flattened.push(combineOfferGroups(bucket));
    } else if (unknown.length > 0 && distinctRealForms >= 2) {
      flattened.push(...real);
    } else {
      flattened.push(...bucket);
    }
  }
  return { kind: 'ask', groups: flattened, includeAllButton: false, allStrength: null };
}

/** Botones de «¿Cuál buscas?»: hasta 5, sin repetir la misma consulta. */
export function variantChoices(term: string, groups: readonly OfferGroup[], suffix = ''): AssistantChoice[] {
  const seen = new Set<string>(); const choices: AssistantChoice[] = [];
  for (const group of groups) {
    const consulta = [term, group.strength ?? '', group.form ?? '', suffix].filter(Boolean).join(' ');
    if (seen.has(consulta)) continue;
    seen.add(consulta);
    choices.push({ texto: `${capital(group.principio)} ${group.concentracion}${group.form ? ` · ${DOSAGE_FORM_LABEL[group.form]}` : ''}`, consulta });
    if (choices.length === 5) break;
  }
  return choices;
}

export const reservationUrl = (offer: PublicOffer) =>
  `/reservations?pharmacyId=${encodeURIComponent(offer.farmacia.id)}&medicationId=${encodeURIComponent(offer.medicamento.id)}`;

export function offerCard(offer: PublicOffer, horarioHoy: string | null, etiqueta?: string): AssistantCard {
  const { formaFarmaceutica, laboratorio, marca } = offer.medicamento;
  return {
    ...(etiqueta ? { etiqueta } : {}),
    farmacia: { id: offer.farmacia.id, nombre: offer.farmacia.nombre, direccion: offer.farmacia.direccion },
    producto: {
      id: offer.medicamento.id, nombre: offer.medicamento.nombreComercial,
      concentracion: offer.medicamento.concentracion, presentacion: offer.medicamento.presentacion,
      ...(formaFarmaceutica ? { formaFarmaceutica } : {}),
      ...(laboratorio ? { laboratorio } : {}),
      ...(marca ? { marca } : {}),
    },
    precioCentavos: offer.precioReferencialCentavos,
    ...(offer.precioUnitarioRefCentavos !== undefined ? { precioUnitarioRefCentavos: offer.precioUnitarioRefCentavos } : {}),
    ...(offer.etiquetaUnidadRef !== undefined ? { etiquetaUnidadRef: offer.etiquetaUnidadRef } : {}),
    ...(offer.opcionesVenta && offer.opcionesVenta.length > 0 ? { opcionesVenta: offer.opcionesVenta } : {}),
    distanciaKm: offer.distanciaKm, horarioHoy, reservarUrl: reservationUrl(offer),
  };
}

export function offerSources(offers: readonly PublicOffer[]): ConversationCitation[] {
  return offers.slice(0, 20).map(offer => ({ tipo: 'OFERTA_PUBLICA', titulo: offer.medicamento.nombreComercial,
    referencia: `farmafind://oferta/${offer.medicamento.id}/${offer.farmacia.id}`, revisadoEl: offer.ultimaRevision }));
}

export const effectiveUnitPrice = (offer: PublicOffer): number =>
  offer.precioUnitarioRefCentavos ?? offer.precioReferencialCentavos;

export const byPrice = (a: PublicOffer, b: PublicOffer) =>
  effectiveUnitPrice(a) - effectiveUnitPrice(b) || a.precioReferencialCentavos - b.precioReferencialCentavos;
export const byDistance = (a: PublicOffer, b: PublicOffer) =>
  (a.distanciaKm ?? Number.POSITIVE_INFINITY) - (b.distanciaKm ?? Number.POSITIVE_INFINITY) || byPrice(a, b);
