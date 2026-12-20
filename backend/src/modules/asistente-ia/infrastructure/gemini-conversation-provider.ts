import type { ConversationDecision, ConversationIntent, ConversationProvider } from '../application/conversation-ports.js';
import { classifyConversationSafety, containsSensitivePii } from '../domain/conversation-policy.js';
import {
  DEFAULT_STORAGE_ADVICE,
  RECETA_LABEL,
  type MedicationFicha,
  type NonClinicalMedicationSummary,
} from '../domain/ficha-model.js';
import { validateGeneratedTextSafety } from '../domain/ficha-safety-linter.js';
import type { DailyQuotaStore } from '../../../shared/external-services/daily-quota.js';

type Transport = typeof fetch;

export type GeminiFallbackReason =
  | 'modelo_no_disponible'
  | 'clave_invalida'
  | 'cuota_agotada'
  | 'proveedor_ocupado'
  | 'timeout'
  | 'error_red'
  | 'consulta_no_apta'
  | 'respuesta_invalida'
  | 'servicio_no_disponible';

export interface GeminiFallbackEvent {
  readonly operation: 'classify' | 'compose';
  readonly reason: GeminiFallbackReason;
  readonly model?: string;
  readonly httpStatus?: number;
}

export class GeminiFallbackError extends Error {
  constructor(
    readonly reason: GeminiFallbackReason,
    message: string,
    readonly httpStatus?: number,
    readonly model?: string,
  ) {
    super(message);
    this.name = 'GeminiFallbackError';
  }
}

export function formatGeminiFallbackLog(event: GeminiFallbackEvent): string {
  const parts = [`FarmaIA Gemini fallback: op=${event.operation}`, `causa=${event.reason}`];
  if (event.httpStatus !== undefined) parts.push(`http=${event.httpStatus}`);
  if (event.model) parts.push(`modelo=${event.model}`);
  return parts.join(' ');
}

function mapHttpStatusToReason(status: number): GeminiFallbackReason {
  if (status === 404) return 'modelo_no_disponible';
  if (status === 401 || status === 403) return 'clave_invalida';
  if (status === 429) return 'cuota_agotada';
  if (status === 400) return 'respuesta_invalida';
  return 'servicio_no_disponible';
}

function classifyCaughtError(error: unknown, model: string): GeminiFallbackError {
  if (error instanceof GeminiFallbackError) {
    return error.model ? error : new GeminiFallbackError(error.reason, error.message, error.httpStatus, model);
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return new GeminiFallbackError('timeout', 'Proveedor no disponible', undefined, model);
  }
  return new GeminiFallbackError('error_red', 'Proveedor no disponible', undefined, model);
}

const ALLOWED_GEMINI_INTENTS: readonly ConversationIntent[] = [
  'SOURCE',
  'MEDICATION_INFO',
  'SYMPTOM',
  'SYMPTOM_COMMON',
  'PUBLIC_SEARCH',
  'PUBLIC_COMPARE',
  'HELP',
  'GREETING',
  'CAPABILITIES',
  'IDENTITY',
  'HOW_TO',
];

/**
 * Adaptador Gemini (Spec 030 / Spec 035 — D-05 B):
 * - Atiende hasta `maxConcurrency` llamadas simultáneas por instancia (default 2, sin bloqueo booleano único).
 * - Cuando existe `quotaStore` (Redis diario), la cuota diaria se gobierna en Redis (no queda bloqueado entre días).
 * - A Gemini SOLO se envían la pregunta filtrada (sin PII/clínica prohibida) y la ficha revisada aprobada;
 *   nunca datos personales, cookies, sesión ni historial.
 * - Todo texto redactado/ampliado pasa por el chequeo automático determinista antes de devolverse.
 */
export class GeminiConversationProvider implements ConversationProvider {
  private readonly maxConcurrency: number;

  constructor(
    private readonly config: {
      apiKey: string;
      model: string;
      timeoutMs: number;
      maxCalls: number;
      maxTotalTokens?: number;
      maxConcurrency?: number;
      quotaStore?: DailyQuotaStore;
      onFallback?: (event: GeminiFallbackEvent) => void;
    },
    private readonly transport: Transport = fetch,
  ) {
    const maxCallsBound = config.quotaStore ? 10_000 : 30;
    const maxTokensBound = config.quotaStore ? 5_000_000 : 10_000;
    const concurrency = config.maxConcurrency ?? 2;
    if (
      !config.apiKey ||
      !/^gemini-[a-z0-9.-]+$/u.test(config.model) ||
      !Number.isInteger(config.timeoutMs) || config.timeoutMs < 1 || config.timeoutMs > 10_000 ||
      !Number.isInteger(config.maxCalls) || config.maxCalls < 1 || config.maxCalls > maxCallsBound ||
      !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10 ||
      (config.maxTotalTokens !== undefined &&
        (!Number.isInteger(config.maxTotalTokens) || config.maxTotalTokens < 100 || config.maxTotalTokens > maxTokensBound))
    ) {
      throw new Error('Configuración de proveedor no válida');
    }
    this.maxConcurrency = concurrency;
  }

  private calls = 0;
  private totalTokens = 0;
  private activeRequests = 0;

  getUsage(): { readonly requests: number; readonly totalTokens: number; readonly activeRequests: number } {
    return { requests: this.calls, totalTokens: this.totalTokens, activeRequests: this.activeRequests };
  }

  private assertSafetyAndBudget(query: string): void {
    if (this.activeRequests >= this.maxConcurrency) {
      throw new GeminiFallbackError('proveedor_ocupado', 'Proveedor ocupado', undefined, this.config.model);
    }
    if (typeof query !== 'string' || query.length < 1 || query.length > 500) {
      throw new GeminiFallbackError('consulta_no_apta', 'Consulta o cuota no válida', undefined, this.config.model);
    }
    if (!this.config.quotaStore) {
      if (this.config.maxTotalTokens !== undefined && this.totalTokens >= this.config.maxTotalTokens) {
        throw new GeminiFallbackError('cuota_agotada', 'Presupuesto agotado', undefined, this.config.model);
      }
      if (this.calls >= this.config.maxCalls) {
        throw new GeminiFallbackError('cuota_agotada', 'Consulta o cuota no válida', undefined, this.config.model);
      }
    }
    if (classifyConversationSafety(query).kind !== 'ALLOW' || containsSensitivePii(query)) {
      throw new GeminiFallbackError('consulta_no_apta', 'Consulta no apta para proveedor externo', undefined, this.config.model);
    }
  }

  private async reserveCallQuota(): Promise<void> {
    if (this.config.quotaStore) {
      const callQuota = await this.config.quotaStore.consume('ai', 'calls', 1, this.config.maxCalls);
      if (!callQuota.allowed) {
        throw new GeminiFallbackError('cuota_agotada', 'Presupuesto agotado', undefined, this.config.model);
      }
    }
  }

  private async recordTokenUsage(payload: unknown): Promise<void> {
    if (this.config.maxTotalTokens === undefined) return;
    const usage = (payload as { usageMetadata?: { totalTokenCount?: unknown } })?.usageMetadata?.totalTokenCount;
    if (!Number.isSafeInteger(usage) || (usage as number) < 0) {
      if (!this.config.quotaStore) {
        this.totalTokens = this.config.maxTotalTokens;
      }
      throw new GeminiFallbackError('respuesta_invalida', 'Consumo no informado', undefined, this.config.model);
    }
    this.totalTokens += usage as number;
    if (this.config.quotaStore) {
      const tokenQuota = await this.config.quotaStore.consume('ai', 'tokens', usage as number, this.config.maxTotalTokens);
      if (!tokenQuota.allowed) {
        throw new GeminiFallbackError('cuota_agotada', 'Presupuesto agotado', undefined, this.config.model);
      }
    } else if (this.totalTokens > this.config.maxTotalTokens) {
      throw new GeminiFallbackError('cuota_agotada', 'Presupuesto agotado', undefined, this.config.model);
    }
  }

  private async callGemini(requestBody: unknown): Promise<unknown> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.config.model}:generateContent`;
    let response: Response | undefined;
    // Máximo 1 reintento en estado transitorio, respetando presupuesto local si no hay quotaStore.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!this.config.quotaStore && this.calls >= this.config.maxCalls) break;
      if (attempt === 1 && this.config.quotaStore) {
        const retryQuota = await this.config.quotaStore.consume('ai', 'calls', 1, this.config.maxCalls);
        if (!retryQuota.allowed) break;
      }
      this.calls += 1;
      response = await this.transport(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.config.apiKey },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (response.ok || ![429, 502, 503, 504].includes(response.status)) break;
    }
    if (!response) {
      throw new GeminiFallbackError('cuota_agotada', 'Presupuesto agotado', undefined, this.config.model);
    }
    if (!response.ok) {
      throw new GeminiFallbackError(
        mapHttpStatusToReason(response.status),
        'Proveedor no disponible',
        response.status,
        this.config.model,
      );
    }
    const payload: unknown = await response.json();
    await this.recordTokenUsage(payload);
    return payload;
  }

  async classify(query: string): Promise<ConversationDecision> {
    this.assertSafetyAndBudget(query);
    this.activeRequests += 1;
    try {
      await this.reserveCallQuota();

      const request = {
        systemInstruction: {
          parts: [{
            text: 'Clasifica únicamente la intención. Devuelve JSON plano {"intent": "...", "term": texto o null}. Intenciones válidas: MEDICATION_INFO (pregunta para qué sirve, advertencias o receta de un medicamento), SYMPTOM_COMMON (cualquier frase sobre dolor o malestar corporal como me duele..., tengo..., siento..., me siento mal, fiebre o tos; nunca la clasifiques como PUBLIC_SEARCH ni PUBLIC_COMPARE ni cambies el síntoma dicho por el usuario), SOURCE, PUBLIC_SEARCH, PUBLIC_COMPARE, GREETING (saludo), IDENTITY (quién eres o para qué sirves), CAPABILITIES (qué información puedes dar), HOW_TO (cómo usar FarmaFind, reservar o registrarse) o HELP (cualquier otro tema). Nunca diagnostiques, no indiques dosis ni inventes hechos.',
          }],
        },
        contents: [{ role: 'user', parts: [{ text: query }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 100, temperature: 0 },
      };

      const payload = await this.callGemini(request);
      const text = (payload as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] })
        ?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text !== 'string' || text.length > 1_000) {
        throw new GeminiFallbackError('respuesta_invalida', 'Respuesta de proveedor no válida', undefined, this.config.model);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new GeminiFallbackError('respuesta_invalida', 'Respuesta de proveedor no válida', undefined, this.config.model);
      }
      if (!parsed || typeof parsed !== 'object') {
        throw new GeminiFallbackError('respuesta_invalida', 'Respuesta de proveedor no válida', undefined, this.config.model);
      }
      const { intent, term } = parsed as Record<string, unknown>;
      if (!ALLOWED_GEMINI_INTENTS.includes(String(intent) as ConversationIntent) ||
          (term !== null && (typeof term !== 'string' || term.length > 500))) {
        throw new GeminiFallbackError('respuesta_invalida', 'Respuesta de proveedor no válida', undefined, this.config.model);
      }
      return {
        intent: intent as ConversationIntent,
        term: term as string | null,
        providerUsed: 'gemini',
      };
    } catch (error) {
      // Nunca exponer detalles del proveedor, clave ni texto de la consulta; solo causa codificada.
      const safe = classifyCaughtError(error, this.config.model);
      throw new GeminiFallbackError(safe.reason, 'Proveedor no disponible', safe.httpStatus, this.config.model);
    } finally {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
    }
  }

  /**
   * Redacta una respuesta clara en español usando EXCLUSIVAMENTE la ficha revisada aprobada
   * e información general no clínica provista. Todo texto redactado/ampliado pasa por el
   * chequeo automático antes de devolverse; si falla, devuelve `null` (fallback literal).
   */
  async composeFromFicha(
    query: string,
    ficha: MedicationFicha,
    nonClinical?: NonClinicalMedicationSummary,
  ): Promise<string | null> {
    try {
      this.assertSafetyAndBudget(query);
    } catch (error) {
      const safe = classifyCaughtError(error, this.config.model);
      this.config.onFallback?.({ operation: 'compose', reason: safe.reason, model: this.config.model, httpStatus: safe.httpStatus });
      return null;
    }

    this.activeRequests += 1;
    try {
      await this.reserveCallQuota();

      const storage = (ficha.consejoAlmacenamiento || DEFAULT_STORAGE_ADVICE).trim();
      const groundedInput = {
        pregunta: query,
        fichaRevisada: {
          medicamento: ficha.nombreVisible,
          paraQueSirve: ficha.paraQueSirve,
          advertenciasGenerales: ficha.advertenciasGenerales,
          cuandoConsultar: ficha.cuandoConsultar,
          condicionReceta: `${RECETA_LABEL[ficha.requiereReceta]}. ${ficha.notaReceta}`,
          almacenamientoYVencimiento: storage,
        },
        informacionNoClinicaBD: nonClinical
          ? {
              comparacionMismaPresentacion: nonClinical.comparacionMismaPresentacion ?? null,
              ofertaMasEconomica: nonClinical.ofertaMasEconomica ?? null,
            }
          : null,
      };

      const request = {
        systemInstruction: {
          parts: [{
            text: [
              'Redacta una respuesta breve y clara en español usando EXCLUSIVAMENTE los datos de fichaRevisada e informacionNoClinicaBD.',
              'Incluye siempre: uso general, advertencias generales, cuándo consultar, condición de receta y el consejo general de almacenamiento y fecha de vencimiento.',
              'Si hay comparacionMismaPresentacion, preséntala únicamente como comparación de precios de la misma presentación (nunca recomiendes cambiar de medicamento y recuerda consultar al químico farmacéutico).',
              'PROHIBIDO: dosis o posología (mg, ml, cada X horas, cuántas pastillas), diagnósticos, combinar medicamentos, recomendar para niños/bebés o embarazadas/lactancia, promesas de curación o inventar precios/farmacias/horarios.',
            ].join(' '),
          }],
        },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(groundedInput) }] }],
        generationConfig: { maxOutputTokens: 360, temperature: 0 },
      };

      const payload = await this.callGemini(request);
      const text = (payload as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] })
        ?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text !== 'string') {
        this.config.onFallback?.({ operation: 'compose', reason: 'respuesta_invalida', model: this.config.model });
        return null;
      }
      const trimmed = text.trim();
      const check = validateGeneratedTextSafety(trimmed, { maxLength: 1_800, ignoreProductStrength: true });
      if (!check.ok) {
        this.config.onFallback?.({ operation: 'compose', reason: 'respuesta_invalida', model: this.config.model });
        return null;
      }
      return trimmed;
    } catch (error) {
      const safe = classifyCaughtError(error, this.config.model);
      this.config.onFallback?.({ operation: 'compose', reason: safe.reason, model: this.config.model, httpStatus: safe.httpStatus });
      return null;
    } finally {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
    }
  }
}
