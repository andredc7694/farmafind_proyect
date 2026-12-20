import type { PublicSearchResponse } from '../../busqueda/contracts/public-search.js';
import type { MedicationFicha, NonClinicalMedicationSummary, SymptomFicha } from '../domain/ficha-model.js';
import type { PublicOpeningDay } from '../domain/opening-now.js';

export interface ReviewedSource {
  readonly authority: string;
  readonly jurisdiction: string;
  readonly reference: string;
  readonly title: string;
  readonly version: string;
  readonly reviewedAt: string;
  readonly validUntil: string;
  readonly reusePermission: string;
  readonly professionalReviewer: string;
  readonly approvedForTest: boolean;
  readonly productName: string;
  readonly educationalStatement: string;
  readonly educationalWarning?: string;
  readonly categoryKey?: string;
}

export interface ReviewedSourceCatalog {
  lookup(term: string, now: Date): ReviewedSource | null;
}

export interface ReviewedFichaCatalog {
  readonly counts?: { readonly medicamentos: number; readonly sintomas: number };
  lookupMedication(term: string, now: Date): MedicationFicha | null;
  lookupSymptom(query: string, now: Date): SymptomFicha | null;
}

export type ConversationIntent = 'SOURCE' | 'MEDICATION_INFO' | 'SYMPTOM' | 'SYMPTOM_COMMON'
  | 'PUBLIC_SEARCH' | 'PUBLIC_COMPARE' | 'HELP' | 'GREETING' | 'CAPABILITIES' | 'NEARBY' | 'ASK_TERM'
  | 'THANKS' | 'IDENTITY' | 'HOW_TO';

export interface ConversationDecision {
  readonly intent: ConversationIntent;
  readonly term: string | null;
  readonly providerUsed?: 'mock' | 'gemini';
}

export interface ConversationProvider {
  classify(query: string): Promise<ConversationDecision>;
  composeFromFicha?(
    query: string,
    ficha: MedicationFicha,
    nonClinical?: NonClinicalMedicationSummary,
  ): Promise<string | null>;
}

export interface GeoPoint { readonly latitude: number; readonly longitude: number }
export interface AssistantSearchOptions { readonly order: 'relevancia' | 'precio_asc' | 'cercania'; readonly point?: GeoPoint | null }
/** Farmacia pública activa con ubicación verificada (F07), sin datos privados. */
export interface NearbyPublicPharmacy {
  readonly id: string; readonly nombre: string; readonly direccion: string; readonly distanciaKm: number | null;
}

/**
 * F06.2 · FR-013: herramientas de SOLO LECTURA sobre datos públicos (ofertas publicadas F03/F03.2, farmacias activas
 * F07 y horario público F07.1). Las de lugar y horario existen solo cuando F07 está activo.
 */
export interface ConversationPublicTools {
  search(term: string, options: AssistantSearchOptions): Promise<PublicSearchResponse>;
  /** Nombres públicos que empiezan como el texto dado (para «¿Quisiste decir…?»). */
  suggestNames(prefix: string): Promise<readonly string[]>;
  pharmaciesNear?(point: GeoPoint, radiusKm: number): Promise<readonly NearbyPublicPharmacy[]>;
  openingHours?(pharmacyIds: readonly string[]): Promise<Readonly<Record<string, readonly PublicOpeningDay[]>>>;
}
