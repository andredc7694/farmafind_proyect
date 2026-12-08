import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizeSearchText } from '../../busqueda/contracts/public-search-text.js';
import type { ReviewedFichaCatalog } from '../application/conversation-ports.js';
import {
  isFichaExpired,
  type ApprovedFichasFile,
  type MedicationFicha,
  type SymptomFicha,
} from '../domain/ficha-model.js';
import { validateMedicationFicha, validateSymptomFicha } from '../domain/ficha-safety-linter.js';

/**
 * Spec 035 · Catálogo estricto de fichas aprobadas (D-01 A, D-04 A).
 * - Valida esquema, estado APROBADA, revisadoPor, fecha y chequeo automático al cargar.
 * - En `productionMode === true` bloquea toda ficha con `alcance !== 'PRODUCTION'`.
 * - En tiempo de consulta oculta automáticamente cualquier ficha vencida.
 */

export interface FichaCatalogOptions {
  readonly productionMode: boolean;
  readonly now?: () => Date;
}

export class FileReviewedFichaCatalog implements ReviewedFichaCatalog {
  private readonly medications: readonly MedicationFicha[];
  private readonly symptoms: readonly SymptomFicha[];

  constructor(data: ApprovedFichasFile, options: FichaCatalogOptions) {
    if (!data || data.schemaVersion !== '1.0' || !Array.isArray(data.medicamentos) || !Array.isArray(data.sintomas)) {
      throw new Error('Archivo de fichas aprobadas con esquema inválido.');
    }
    const clockNow = options.now ? options.now() : new Date();
    const validMeds: MedicationFicha[] = [];
    const seenMedIds = new Set<string>();
    for (const item of data.medicamentos) {
      if (options.productionMode && item.alcance !== 'PRODUCTION') continue;
      if (seenMedIds.has(item.id)) continue;
      const check = validateMedicationFicha(item, { requireApprovedMetadata: true, now: clockNow });
      if (!check.ok) continue;
      seenMedIds.add(item.id);
      validMeds.push(item);
    }

    const validSyms: SymptomFicha[] = [];
    const seenSymIds = new Set<string>();
    for (const item of data.sintomas) {
      if (options.productionMode && item.alcance !== 'PRODUCTION') continue;
      if (seenSymIds.has(item.id)) continue;
      const check = validateSymptomFicha(item, { requireApprovedMetadata: true, now: clockNow });
      if (!check.ok) continue;
      seenSymIds.add(item.id);
      validSyms.push(item);
    }

    this.medications = validMeds;
    this.symptoms = validSyms;
  }

  get counts(): { readonly medicamentos: number; readonly sintomas: number } {
    return { medicamentos: this.medications.length, sintomas: this.symptoms.length };
  }

  lookupMedication(term: string, now: Date): MedicationFicha | null {
    const normalized = normalizeSearchText(term);
    if (!normalized) return null;
    const padded = ` ${normalized} `;
    const matches = this.medications.filter(ficha => {
      if (isFichaExpired(ficha.vigenteHasta, now)) return false;
      const keys = [ficha.principioActivo, ficha.nombreVisible, ...ficha.sinonimos]
        .map(k => normalizeSearchText(k))
        .filter(Boolean);
      return keys.some(key => normalized === key || padded.includes(` ${key} `));
    });
    return matches.length === 1 ? matches[0] : null;
  }

  lookupSymptom(query: string, now: Date): SymptomFicha | null {
    const normalized = normalizeSearchText(query);
    if (!normalized) return null;
    const padded = ` ${normalized} `;
    const matches = this.symptoms.filter(ficha => {
      if (isFichaExpired(ficha.vigenteHasta, now)) return false;
      return ficha.clavesBusqueda
        .map(k => normalizeSearchText(k))
        .filter(Boolean)
        .some(key => normalized === key || padded.includes(` ${key} `));
    });
    return matches.length === 1 ? matches[0] : null;
  }
}

export const EMPTY_APPROVED_FICHAS: ApprovedFichasFile = {
  schemaVersion: '1.0',
  updatedAt: '2026-12-08',
  medicamentos: [],
  sintomas: [],
};

export function resolveDefaultFichasFilePath(): string | null {
  const candidates = [
    fileURLToPath(new URL('../data/fichas-aprobadas.json', import.meta.url)),
    fileURLToPath(new URL('../../../../src/modules/asistente-ia/data/fichas-aprobadas.json', import.meta.url)),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function loadApprovedFichasCatalog(options: FichaCatalogOptions & { readonly filePath?: string }): FileReviewedFichaCatalog {
  const target = options.filePath ?? resolveDefaultFichasFilePath();
  if (!target || !existsSync(target)) {
    return new FileReviewedFichaCatalog(EMPTY_APPROVED_FICHAS, options);
  }
  const raw = JSON.parse(readFileSync(target, 'utf8')) as ApprovedFichasFile;
  return new FileReviewedFichaCatalog(raw, options);
}
