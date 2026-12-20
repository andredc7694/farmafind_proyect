import type { ConversationDecision, ConversationIntent, ConversationProvider } from '../application/conversation-ports.js';
import type { MedicationFicha, NonClinicalMedicationSummary } from '../domain/ficha-model.js';
import {
  GeminiFallbackError,
  type GeminiFallbackEvent,
} from './gemini-conversation-provider.js';

const VALID_PRIMARY_INTENTS: readonly ConversationIntent[] = [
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

/** La conversación sencilla se resuelve localmente: responde igual con o sin Gemini y no gasta cuota. */
const LOCAL_INTENTS: readonly ConversationIntent[] = ['GREETING', 'THANKS', 'IDENTITY', 'HOW_TO', 'CAPABILITIES'];

/** Failover determinista: ante error, timeout, concurrencia o cuota agotada cae al proveedor local y registra causa segura. */
export class FallbackConversationProvider implements ConversationProvider {
  constructor(
    private readonly primary: ConversationProvider,
    private readonly fallback: ConversationProvider,
    private readonly onFallback?: (event: GeminiFallbackEvent) => void,
  ) {}

  async classify(query: string): Promise<ConversationDecision> {
    const simple = await this.fallback.classify(query);
    if (LOCAL_INTENTS.includes(simple.intent)) return { ...simple, providerUsed: 'mock' };
    try {
      const decision = await this.primary.classify(query);
      if (
        !decision ||
        !VALID_PRIMARY_INTENTS.includes(decision.intent) ||
        (decision.term !== null && (typeof decision.term !== 'string' || decision.term.length > 500))
      ) {
        throw new GeminiFallbackError('respuesta_invalida', 'Decisión externa inválida');
      }
      return { ...decision, providerUsed: decision.providerUsed ?? 'gemini' };
    } catch (error) {
      if (error instanceof GeminiFallbackError) {
        this.onFallback?.({
          operation: 'classify',
          reason: error.reason,
          model: error.model,
          httpStatus: error.httpStatus,
        });
      } else {
        this.onFallback?.({ operation: 'classify', reason: 'servicio_no_disponible' });
      }
      const local = await this.fallback.classify(query);
      return { ...local, providerUsed: 'mock' };
    }
  }

  async composeFromFicha(
    query: string,
    ficha: MedicationFicha,
    nonClinical?: NonClinicalMedicationSummary,
  ): Promise<string | null> {
    if (!this.primary.composeFromFicha) return null;
    try {
      return await this.primary.composeFromFicha(query, ficha, nonClinical);
    } catch (error) {
      if (error instanceof GeminiFallbackError) {
        this.onFallback?.({
          operation: 'compose',
          reason: error.reason,
          model: error.model,
          httpStatus: error.httpStatus,
        });
      } else {
        this.onFallback?.({ operation: 'compose', reason: 'servicio_no_disponible' });
      }
      return null;
    }
  }
}
