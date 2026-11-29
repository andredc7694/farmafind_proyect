import { normalizeDosageFormInput } from '../contracts/dosage-form.js';
import type {
  BatchReviewView, CatalogProposalsPort, CatalogReviewAccessState, DecisionAction, DecisionSummary,
  PharmacyProposalsPage, PharmacyProposalsQuery, ReviewerProposalsPage, ReviewerProposalsQuery,
  SubmitProposalItem, SubmitProposalsResult,
} from './catalog-proposals-ports.js';

export class CatalogProposalInputError extends Error {}
export class CatalogProposalForbiddenError extends Error {
  constructor(message: string, readonly access: CatalogReviewAccessState = 'SIN_PERMISO') { super(message); }
}
export class CatalogProposalConflictError extends Error {}
export class CatalogProposalNotVisibleError extends Error {}

function normalizeOptionalText(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!cleaned || /^[-—–]+$/.test(cleaned) || /^(?:n\/?a|ningun[ao])$/i.test(cleaned)) return '';
  return cleaned;
}

/**
 * Normaliza los items antes de enviarlos a f02.submit_catalog_proposals.
 * D-13 A: «Vial» / «Viales» se normaliza a «inyectable» aquí (sin cambiar ningún SQL).
 * Si la forma no se reconoce, se deja pasar tal cual para que el SQL la excluya fila por fila con FORMA_NO_VALIDA (T025).
 */
export function prepareProposalPayload(items: readonly SubmitProposalItem[]): readonly Record<string, unknown>[] {
  return items.map(item => {
    const rawForm = item.formaFarmaceutica ?? '';
    const parsedForm = normalizeDosageFormInput(rawForm);
    const forma = parsedForm === null ? String(rawForm).trim() : parsedForm;
    const laboratorio = normalizeOptionalText(item.laboratorio);
    const marca = normalizeOptionalText(item.marca);
    const codigo = normalizeOptionalText(item.codigo);
    let aviso = item.aviso ?? '';
    if (!aviso && parsedForm !== null) {
      if (!laboratorio) aviso = 'SIN_LABORATORIO';
      else if (!forma) aviso = 'SIN_FORMA';
    }
    return {
      fila: item.fila ?? undefined,
      codigo: codigo || undefined,
      nombre: item.nombre ?? '',
      principio_activo: item.principioActivo ?? '',
      concentracion: item.concentracion ?? '',
      presentacion: item.presentacion ?? '',
      forma,
      clasificacion: item.clasificacion ?? '',
      laboratorio,
      marca,
      aviso: aviso || undefined,
      sugerido: item.sugerido || undefined,
    };
  });
}

export class ManageCatalogProposals {
  constructor(private readonly port: CatalogProposalsPort) {}

  async submit(secret: string, pharmacyId: string, importId: string | null,
    items: readonly SubmitProposalItem[]): Promise<SubmitProposalsResult> {
    if (!Array.isArray(items) || items.length < 1 || items.length > 1000) {
      throw new CatalogProposalInputError('El lote debe tener entre 1 y 1000 propuestas.');
    }
    return this.port.submit(secret, pharmacyId, importId, prepareProposalPayload(items));
  }

  listForPharmacy(secret: string, pharmacyId: string, query: PharmacyProposalsQuery): Promise<PharmacyProposalsPage> {
    return this.port.listForPharmacy(secret, pharmacyId, query);
  }

  reviewAccess(secret: string): Promise<CatalogReviewAccessState> {
    return this.port.reviewAccess(secret);
  }

  listForReviewer(secret: string, query: ReviewerProposalsQuery): Promise<ReviewerProposalsPage> {
    return this.port.listForReviewer(secret, query);
  }

  startReview(secret: string, proposalIds: readonly string[]): Promise<BatchReviewView> {
    if (!Array.isArray(proposalIds) || proposalIds.length < 1 || proposalIds.length > 1000) {
      throw new CatalogProposalInputError('La selección debe tener entre 1 y 1000 propuestas.');
    }
    return this.port.startReview(secret, proposalIds);
  }

  markSample(secret: string, reviewId: string, proposalId: string, outcome: 'CORRECTA' | 'INCORRECTA'): Promise<void> {
    return this.port.markSample(secret, reviewId, proposalId, outcome);
  }

  decide(secret: string, input: {
    readonly proposalIds: readonly string[];
    readonly action: DecisionAction;
    readonly reason: string | null;
    readonly medicationId: string | null;
    readonly reviewId: string | null;
  }): Promise<DecisionSummary> {
    if (!Array.isArray(input.proposalIds) || input.proposalIds.length < 1 || input.proposalIds.length > 1000) {
      throw new CatalogProposalInputError('Debes indicar entre 1 y 1000 propuestas.');
    }
    if (input.action === 'RECHAZAR') {
      const trimmed = (input.reason ?? '').trim();
      if (trimmed.length < 8 || trimmed.length > 500) {
        throw new CatalogProposalInputError('El motivo de rechazo debe tener entre 8 y 500 caracteres.');
      }
    }
    return this.port.decide(secret, input);
  }
}
