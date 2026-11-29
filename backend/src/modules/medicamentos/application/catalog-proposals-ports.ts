export type CatalogReviewAccessState = 'SIN_PERMISO' | 'FALTA_SEGUNDO_FACTOR' | 'LISTO';
export type ProposalState = 'PROPUESTA' | 'APROBADA' | 'RECHAZADA' | 'YA_EXISTE';
export type ProposalWarning = 'SIN_LABORATORIO' | 'SIN_FORMA' | 'POSIBLE_DUPLICADO';
export type SampleOutcome = 'PENDIENTE' | 'CORRECTA' | 'INCORRECTA';
export type DecisionAction = 'APROBAR' | 'RECHAZAR' | 'VINCULAR';

export interface SubmitProposalItem {
  readonly fila?: number | null;
  readonly codigo?: string | null;
  readonly nombre: string;
  readonly principioActivo: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly formaFarmaceutica?: string | null;
  readonly clasificacion: string;
  readonly laboratorio?: string | null;
  readonly marca?: string | null;
  readonly aviso?: string | null;
  readonly sugerido?: string | null;
}

export interface ExcludedProposalDetail {
  readonly posicion: number;
  readonly fila: number | null;
  readonly motivo: string;
}

export interface SubmitProposalsResult {
  readonly loteId: string;
  readonly propuestas: number;
  readonly vinculadas: number;
  readonly omitidas: number;
  readonly excluidas: number;
  readonly detalle: readonly ExcludedProposalDetail[];
}

export interface ProposalItemView {
  readonly id: string;
  readonly loteId: string;
  readonly farmaciaId: string;
  readonly farmaciaNombre?: string;
  readonly numeroFila: number | null;
  readonly codigoArchivo: string | null;
  readonly nombre: string;
  readonly principioActivo: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly formaFarmaceutica: string;
  readonly clasificacion: string;
  readonly laboratorio: string;
  readonly marca: string;
  readonly aviso: ProposalWarning | null;
  readonly medicamentoSugeridoId: string | null;
  readonly estado: ProposalState;
  readonly automatica: boolean;
  readonly medicamentoId: string | null;
  readonly motivo: string | null;
  readonly createdAt: string;
  readonly decididoAt: string | null;
}

export interface PharmacyProposalsQuery {
  readonly estado?: ProposalState;
  readonly loteId?: string;
  readonly q?: string;
  readonly pagina: number;
  readonly tamano: number;
}

export interface PharmacyProposalsPage {
  readonly propuestas: readonly ProposalItemView[];
  readonly paginacion: { readonly pagina: number; readonly tamano: number; readonly total: number; readonly totalPaginas: number };
  readonly conteos: {
    readonly total: number;
    readonly propuestas: number;
    readonly aprobadas: number;
    readonly rechazadas: number;
    readonly yaExisten: number;
    readonly automaticas: number;
  };
}

export interface ReviewerProposalsQuery {
  readonly farmaciaId?: string;
  readonly laboratorio?: string;
  readonly forma?: string;
  readonly aviso?: string;
  readonly q?: string;
  readonly estado?: ProposalState;
  readonly pagina: number;
  readonly tamano: number;
}

export interface ReviewerProposalsPage {
  readonly propuestas: readonly ProposalItemView[];
  readonly paginacion: { readonly pagina: number; readonly tamano: number; readonly total: number; readonly totalPaginas: number };
  readonly conteos: {
    readonly pendientes: number;
    readonly decididasHoy: number;
    readonly quedan: number;
    readonly porFarmacia: readonly { readonly farmaciaId: string; readonly nombre: string; readonly pendientes: number }[];
    readonly laboratorios: readonly string[];
    readonly formas: readonly string[];
  };
  readonly seleccionablesIds: readonly string[];
}

export interface ReviewSampleItem extends ProposalItemView {
  readonly resultado: SampleOutcome;
  readonly marcadaAt: string | null;
}

export interface BatchReviewView {
  readonly revisionId: string;
  readonly total: number;
  readonly expiresAt: string;
  readonly muestra: readonly ReviewSampleItem[];
}

export interface DecisionSummary {
  readonly aprobadas: number;
  readonly rechazadas: number;
  readonly vinculadas: number;
  readonly automaticas: number;
}

export interface CatalogProposalsPort {
  submit(secret: string, pharmacyId: string, importId: string | null, items: readonly Record<string, unknown>[]):
    Promise<SubmitProposalsResult>;
  listForPharmacy(secret: string, pharmacyId: string, query: PharmacyProposalsQuery): Promise<PharmacyProposalsPage>;
  reviewAccess(secret: string): Promise<CatalogReviewAccessState>;
  listForReviewer(secret: string, query: ReviewerProposalsQuery): Promise<ReviewerProposalsPage>;
  startReview(secret: string, proposalIds: readonly string[]): Promise<BatchReviewView>;
  markSample(secret: string, reviewId: string, proposalId: string, outcome: 'CORRECTA' | 'INCORRECTA'): Promise<void>;
  decide(secret: string, input: {
    readonly proposalIds: readonly string[];
    readonly action: DecisionAction;
    readonly reason: string | null;
    readonly medicationId: string | null;
    readonly reviewId: string | null;
  }): Promise<DecisionSummary>;
}
