import { suggestImportMapping } from '../domain/importacion.js';
import {
  DETECTABLE_FIELDS, REQUIRED_DETECTABLE_FIELDS, type AnyDetectableField, type RequiredDetectableField,
} from '../domain/column-detector.js';
import { buildSafeColumnAdvisorInput, validateColumnAdvisorSuggestion } from '../domain/column-advisor.js';
import { createHash } from 'node:crypto';
import {
  NOOP_COLUMN_MAPPING_ADVISOR, type ColumnMappingAdvisorPort,
  type ImportPreviewAuthorizer, type InventoryFileInspectorPort,
} from './ports.js';

/** Una hoja solo es de inventario si se reconocen al menos estos campos obligatorios/base (p. ej. «Léeme» se ignora). */
const minimumFields = 3;

/** Inspection is authorized but never opens an inventory transaction or persists file bytes. */
export class InspectImport {
  constructor(
    private readonly authorizer: ImportPreviewAuthorizer,
    private readonly files: InventoryFileInspectorPort,
    private readonly advisor: ColumnMappingAdvisorPort = NOOP_COLUMN_MAPPING_ADVISOR,
  ) {}

  async run(sessionSecret: string, pharmacyId: string, bytes: Buffer, filename: string) {
    await this.authorizer.authorize(sessionSecret, pharmacyId);
    const inspected = await this.files.inspect(bytes, filename);
    const candidates = [];
    for (const sheet of inspected.sheets) {
      let best;
      for (const headerRow of sheet.headerRows) {
        try {
          const parsed = await this.files.select(bytes, filename, inspected, { sheet: sheet.name, headerRow });
          const suggestion = suggestImportMapping(parsed.headers, parsed.rows);
          const matchedBase = DETECTABLE_FIELDS.filter(field => suggestion.mapping[field] !== undefined).length;
          const ambiguousRequired = suggestion.ambiguous.filter(field =>
            (REQUIRED_DETECTABLE_FIELDS as readonly string[]).includes(field));
          const unresolvedRequired: AnyDetectableField[] = [
            ...ambiguousRequired,
            ...suggestion.missing,
          ];
          const candidate = {
            sheet: sheet.name,
            headerRow,
            headers: parsed.headers,
            rows: parsed.rows,
            filas: parsed.rows.length,
            headerDigest: createHash('sha256').update(JSON.stringify(parsed.headers)).digest('hex'),
            mapping: { ...suggestion.mapping },
            ambiguous: [...suggestion.ambiguous],
            missing: [...suggestion.missing],
            headerMatches: suggestion.headerMatches,
            matchedFields: matchedBase,
            matchedRequiredPlusAmbiguous: matchedBase + ambiguousRequired.length,
            unresolvedRequired,
            origenDeteccion: 'DETERMINISTA' as 'DETERMINISTA' | 'GEMINI_ASISTIDO',
            preguntas: [
              ...suggestion.ambiguous.map(campo => ({ campo, motivo: 'AMBIGUO' as const })),
              ...suggestion.missing.map(campo => ({ campo, motivo: 'FALTA' as const })),
            ],
          };
          // Gana la fila con más encabezados reconocidos por nombre; a igualdad, más campos y la fila más arriba.
          if (!best || candidate.headerMatches > best.headerMatches ||
              (candidate.headerMatches === best.headerMatches && candidate.matchedFields > best.matchedFields)) {
            best = candidate;
          }
          if (candidate.headerMatches === 6) break;
        } catch { /* A heading without valid data is not a candidate. */ }
      }
      if (best) candidates.push(best);
    }

    // Ayuda opcional de Gemini (Spec 034a): SOLO si el detector determinista dejó campos obligatorios ambiguos o faltantes
    // en una hoja candidata plausible (con al menos 2 campos ya reconocidos o >= 3 columnas).
    for (const item of candidates) {
      if (item.unresolvedRequired.length === 0) continue;
      if (item.matchedFields < 1 && item.headers.length < 3) continue;
      const safeInput = buildSafeColumnAdvisorInput(item.headers, item.rows, item.unresolvedRequired);
      const rawSuggestion = await this.advisor.suggest(safeInput);
      const validated = validateColumnAdvisorSuggestion(rawSuggestion, item.headers, item.mapping, item.unresolvedRequired);
      if (!validated) continue;
      Object.assign(item.mapping, validated);
      item.ambiguous = item.ambiguous.filter(f => validated[f] === undefined);
      item.missing = REQUIRED_DETECTABLE_FIELDS.filter(
        (field: RequiredDetectableField) => item.mapping[field] === undefined && !item.ambiguous.includes(field)
      );
      item.matchedFields = DETECTABLE_FIELDS.filter(field => item.mapping[field] !== undefined).length;
      item.matchedRequiredPlusAmbiguous = item.matchedFields +
        item.ambiguous.filter(field => (REQUIRED_DETECTABLE_FIELDS as readonly string[]).includes(field)).length;
      item.origenDeteccion = 'GEMINI_ASISTIDO';
      item.preguntas = [
        ...item.ambiguous.map(campo => ({ campo, motivo: 'AMBIGUO' as const })),
        ...item.missing.map(campo => ({ campo, motivo: 'FALTA' as const })),
      ];
    }

    const useful = candidates.filter(item => item.matchedRequiredPlusAmbiguous >= minimumFields)
      .sort((a, b) => b.matchedFields - a.matchedFields || b.headerMatches - a.headerMatches)
      .map(({ matchedRequiredPlusAmbiguous: _ignore, rows: _rows, unresolvedRequired: _unresolved, ...rest }) => rest);
    const stockElsewhere = candidates.filter(item => item.mapping.cantidadFisica !== undefined)
      .map(item => ({ hoja: item.sheet, columna: item.mapping.cantidadFisica! }));
    return {
      huella: inspected.digest,
      hojas: inspected.sheets,
      candidatos: useful,
      hojasConStock: stockElsewhere,
      hojasIgnoradas: inspected.sheets.map(sheet => sheet.name).filter(name => !useful.some(item => item.sheet === name)),
    };
  }
}
