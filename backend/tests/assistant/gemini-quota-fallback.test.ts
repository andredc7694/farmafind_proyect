import { describe, expect, it, vi } from 'vitest';
import { selectConversationProvider } from '../../src/modules/asistente-ia/infrastructure/select-conversation-provider.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { InMemoryDailyQuotaStore, RedisDailyQuotaStore, type RedisLikeClient } from '../../src/shared/external-services/daily-quota.js';

function createSharedRedis(): RedisLikeClient {
  const counts = new Map<string, number>();
  return {
    isOpen: true,
    async incrBy(key, amount) {
      const next = (counts.get(key) ?? 0) + amount;
      counts.set(key, next);
      return next;
    },
    async expireAt() { return 1; },
    async set() { return 'OK'; },
    async get() { return null; },
  };
}

function geminiOk(intent: string, term: string | null, tokens = 120) {
  return new Response(
    JSON.stringify({
      usageMetadata: { totalTokenCount: tokens },
      candidates: [{ content: { parts: [{ text: JSON.stringify({ intent, term }) }] } }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('Spec 030 — Gemini con cuota diaria compartida, regla F06.1 y respaldo simulado (T010-T012)', () => {
  it('en modo mock por defecto no realiza llamadas externas (US$0)', async () => {
    const transport = vi.fn();
    const cfg = loadExternalServicesConfig({});
    const { provider, mode } = selectConversationProvider(cfg.ai, new InMemoryDailyQuotaStore(), transport as unknown as typeof fetch);
    expect(mode).toBe('mock');
    const decision = await provider.classify('¿Dónde hay paracetamol?');
    expect(transport).not.toHaveBeenCalled();
    expect(decision.intent).toBe('PUBLIC_SEARCH');
  });

  it('comparte cuota diaria entre 2 instancias, bloquea consultas médicas/PII antes de Gemini y cae a mock al agotar tope', async () => {
    const sharedRedis = createSharedRedis();
    const transport = vi.fn().mockImplementation(async () => geminiOk('PUBLIC_SEARCH', 'paracetamol', 150));
    const cfg = loadExternalServicesConfig({
      FARMAFIND_AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'fake-gemini-key-for-unit-test',
      GEMINI_MODEL: 'gemini-2.5-flash-lite',
      FARMAFIND_AI_DAILY_CALL_LIMIT: '2',
      FARMAFIND_AI_DAILY_TOKEN_LIMIT: '1000',
      FARMAFIND_AI_TIMEOUT_MS: '3000',
    });

    const a = selectConversationProvider(cfg.ai, new RedisDailyQuotaStore(sharedRedis), transport as unknown as typeof fetch);
    const b = selectConversationProvider(cfg.ai, new RedisDailyQuotaStore(sharedRedis), transport as unknown as typeof fetch);
    expect(a.mode).toBe('gemini');

    // Consultas con datos personales (capa gratuita) o síntomas/dosis (regla F06.1) NUNCA salen a Gemini
    await a.provider.classify('Mi correo es juan@example.com, busco ibuprofeno');
    await a.provider.classify('Tengo fiebre alta y dolor, ¿qué dosis debo tomar?');
    expect(transport).not.toHaveBeenCalled();

    // Llamada 1 (instancia A) y llamada 2 (instancia B) pasan a Gemini
    expect((await a.provider.classify('¿Dónde hay paracetamol 500 mg?')).term).toBe('paracetamol');
    expect((await b.provider.classify('¿Precio de paracetamol 500 mg?')).term).toBe('paracetamol');
    expect(transport).toHaveBeenCalledTimes(2);

    // Llamada 3 (instancia A) supera el tope diario compartido (= 2) -> cae automáticamente a mock sin llamar a Gemini
    const fallbackDecision = await a.provider.classify('¿Dónde hay ibuprofeno?');
    expect(transport).toHaveBeenCalledTimes(2);
    expect(fallbackDecision.intent).toBe('PUBLIC_SEARCH');
  });

  it('cae automáticamente a MockConversationProvider si Gemini responde 429 o vence timeout', async () => {
    const transport = vi.fn().mockResolvedValue(new Response('rate limit', { status: 429 }));
    const cfg = loadExternalServicesConfig({
      FARMAFIND_AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'fake-gemini-key-for-unit-test',
    });
    const { provider } = selectConversationProvider(cfg.ai, new InMemoryDailyQuotaStore(), transport as unknown as typeof fetch);
    const decision = await provider.classify('¿Dónde hay amoxicilina?');
    expect(decision.intent).toBe('PUBLIC_SEARCH');
  });
});
