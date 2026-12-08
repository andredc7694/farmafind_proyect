import type { ImportAiServiceConfig } from '../../../shared/external-services/config.js';
import type { DailyQuotaStore } from '../../../shared/external-services/daily-quota.js';
import type { AnyDetectableField } from '../domain/column-detector.js';
import { validateColumnAdvisorSuggestion, type SafeColumnAdvisorInput } from '../domain/column-advisor.js';
import { NOOP_COLUMN_MAPPING_ADVISOR, type ColumnMappingAdvisorPort } from '../application/ports.js';

type Transport = typeof fetch;

/**
 * Adaptador opcional Gemini para mapeo de columnas ambiguas (Spec 034a / D-01):
 * - Puerto propio en `inventario`, totalmente separado del módulo `asistente-ia`.
 * - Reutiliza DailyQuotaStore en Redis con sub-límite propio (`import_ai`, 50 llamadas/día por defecto).
 * - Envía solo encabezados y hasta 5 muestras <= 40 chars (0 muestras en columnas sensibles/numéricas/PII).
 * - Valida la respuesta contra encabezados reales; cualquier fallo, timeout o cuota agotada devuelve `null` (fallback determinista).
 */
export class GeminiColumnMappingAdvisor implements ColumnMappingAdvisorPort {
  constructor(
    private readonly config: {
      readonly apiKey: string;
      readonly model: string;
      readonly timeoutMs: number;
      readonly dailyCallLimit: number;
      readonly dailyTokenLimit: number;
      readonly quotaStore: DailyQuotaStore;
    },
    private readonly transport: Transport = fetch,
  ) {
    if (!config.apiKey || !/^gemini-[a-z0-9.-]+$/u.test(config.model) ||
        !Number.isInteger(config.timeoutMs) || config.timeoutMs < 1 || config.timeoutMs > 10_000 ||
        !Number.isInteger(config.dailyCallLimit) || config.dailyCallLimit < 1 || config.dailyCallLimit > 10_000 ||
        !Number.isInteger(config.dailyTokenLimit) || config.dailyTokenLimit < 100 || config.dailyTokenLimit > 5_000_000) {
      throw new Error('Configuración de consejero de columnas no válida');
    }
  }

  async suggest(input: SafeColumnAdvisorInput): Promise<Partial<Record<AnyDetectableField, string>> | null> {
    if (input.columns.length === 0 || input.unresolvedFields.length === 0) return null;
    try {
      const callQuota = await this.config.quotaStore.consume('import_ai', 'calls', 1, this.config.dailyCallLimit);
      if (!callQuota.allowed) return null;

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.config.model}:generateContent`;
      const promptPayload = {
        camposPendientes: input.unresolvedFields,
        columnas: input.columns,
      };
      const body = {
        systemInstruction: {
          parts: [{
            text: 'Asigna únicamente los campos pendientes de inventario farmacéutico a nombres EXACTOS de columnas existentes. Devuelve solo JSON plano {campo: "Nombre exacto de columna"}. No inventes columnas ni valores. Omite cualquier campo incierto.',
          }],
        },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(promptPayload) }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 200, temperature: 0 },
      };

      const response = await this.transport(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.config.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (!response.ok) return null;

      const payload: unknown = await response.json();
      const usage = (payload as { usageMetadata?: { totalTokenCount?: unknown } })?.usageMetadata?.totalTokenCount;
      if (Number.isSafeInteger(usage) && (usage as number) > 0) {
        const tokenQuota = await this.config.quotaStore.consume('import_ai', 'tokens', usage as number, this.config.dailyTokenLimit);
        if (!tokenQuota.allowed) return null;
      }

      const text = (payload as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] })
        ?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text !== 'string' || text.length > 2_000) return null;
      const parsed: unknown = JSON.parse(text);
      const actualHeaders = input.columns.map(c => c.header);
      return validateColumnAdvisorSuggestion(parsed, actualHeaders, {}, input.unresolvedFields);
    } catch {
      // Nunca exponer claves ni errores internos; caer silenciosamente al detector determinista.
      return null;
    }
  }
}

export function selectColumnMappingAdvisor(
  config: ImportAiServiceConfig,
  quotaStore: DailyQuotaStore,
  transport: Transport = fetch,
): { readonly advisor: ColumnMappingAdvisorPort; readonly mode: 'mock' | 'gemini' } {
  if (config.provider !== 'gemini' || !config.apiKey) {
    return { advisor: NOOP_COLUMN_MAPPING_ADVISOR, mode: 'mock' };
  }
  return {
    advisor: new GeminiColumnMappingAdvisor({
      apiKey: config.apiKey,
      model: config.model,
      timeoutMs: config.timeoutMs,
      dailyCallLimit: config.dailyCallLimit,
      dailyTokenLimit: config.dailyTokenLimit,
      quotaStore,
    }, transport),
    mode: 'gemini',
  };
}
