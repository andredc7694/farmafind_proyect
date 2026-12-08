import type { ConversationProvider } from '../application/conversation-ports.js';
import type { AiServiceConfig } from '../../../shared/external-services/config.js';
import type { DailyQuotaStore } from '../../../shared/external-services/daily-quota.js';
import { FallbackConversationProvider } from './fallback-conversation-provider.js';
import { GeminiConversationProvider } from './gemini-conversation-provider.js';
import { MockConversationProvider } from './mock-conversation-provider.js';

/**
 * Selector de proveedor conversacional (Spec 030 / Spec 035 — D-05 B):
 * - Apagado por defecto ('mock') o sin GEMINI_API_KEY -> MockConversationProvider (US$0).
 * - Encendido ('gemini') -> FallbackConversationProvider(GeminiConversationProvider, MockConversationProvider)
 *   con tope de concurrencia por instancia (default 2) y límites diarios compartidos en Redis (fail-closed).
 */
export function selectConversationProvider(
  config: AiServiceConfig,
  quotaStore: DailyQuotaStore,
  transport: typeof fetch = fetch,
): { readonly provider: ConversationProvider; readonly mode: 'mock' | 'gemini' } {
  const mock = new MockConversationProvider();
  if (config.provider !== 'gemini' || !config.apiKey) {
    return { provider: mock, mode: 'mock' };
  }
  const gemini = new GeminiConversationProvider(
    {
      apiKey: config.apiKey,
      model: config.model,
      timeoutMs: config.timeoutMs,
      maxCalls: config.dailyCallLimit,
      maxTotalTokens: config.dailyTokenLimit,
      maxConcurrency: config.maxConcurrency,
      quotaStore,
    },
    transport,
  );
  return { provider: new FallbackConversationProvider(gemini, mock), mode: 'gemini' };
}
