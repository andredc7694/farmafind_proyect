import { describe, expect, it, vi } from 'vitest';
import { GeminiConversationProvider } from '../../src/modules/asistente-ia/infrastructure/gemini-conversation-provider.js';
import { selectConversationProvider } from '../../src/modules/asistente-ia/infrastructure/select-conversation-provider.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { RedisDailyQuotaStore, type RedisLikeClient } from '../../src/shared/external-services/daily-quota.js';
import { TEST_PARACETAMOL_FICHA } from './fixtures/fichas-sinteticas-035.js';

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

function geminiJson(intent: string, term: string | null, tokens = 80) {
  return new Response(
    JSON.stringify({
      usageMetadata: { totalTokenCount: tokens },
      candidates: [{ content: { parts: [{ text: JSON.stringify({ intent, term }) }] } }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function geminiText(text: string, tokens = 120) {
  return new Response(
    JSON.stringify({
      usageMetadata: { totalTokenCount: tokens },
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Spec 035 · concurrencia Gemini (tope 2/instancia, D-05 B), cuotas Redis, privacidad y post-chequeo', () => {
  it('atiende hasta 2 llamadas simultáneas por instancia y la 3.ª cae limpiamente a fallback sin romper las 2 en vuelo', async () => {
    const pending: Array<{ body: string; resolve: (res: Response) => void }> = [];
    const transport = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>(resolve => {
      pending.push({ body: String(init?.body ?? ''), resolve });
    }));
    const cfg = loadExternalServicesConfig({
      FARMAFIND_AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'TEST_ONLY_KEY',
      FARMAFIND_AI_DAILY_CALL_LIMIT: '50',
      FARMAFIND_AI_DAILY_TOKEN_LIMIT: '50000',
    });
    expect(cfg.ai.maxConcurrency).toBe(2);

    const { provider } = selectConversationProvider(cfg.ai, new RedisDailyQuotaStore(createSharedRedis()), transport as unknown as typeof fetch);

    const req1 = provider.classify('¿Para qué sirve el paracetamol?');
    const req2 = provider.classify('¿Qué advertencias tiene la amoxicilina?');
    // Esperar a que ambas entren en vuelo tras consultar quotaStore
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(pending).toHaveLength(2);

    // 3.ª llamada concurrente supera el tope de 2 -> cae limpiamente a mock sin lanzar error ni abortar req1/req2
    const req3 = await provider.classify('¿Para qué sirve el ibuprofeno?');
    expect(req3.intent).toBe('MEDICATION_INFO');
    expect(req3.providerUsed).toBe('mock');
    expect(pending).toHaveLength(2);

    for (const item of pending) {
      item.resolve(
        item.body.includes('paracetamol')
          ? geminiJson('MEDICATION_INFO', 'paracetamol')
          : geminiJson('MEDICATION_INFO', 'amoxicilina'),
      );
    }

    const [res1, res2] = await Promise.all([req1, req2]);
    expect(res1).toMatchObject({ intent: 'MEDICATION_INFO', term: 'paracetamol', providerUsed: 'gemini' });
    expect(res2).toMatchObject({ intent: 'MEDICATION_INFO', term: 'amoxicilina', providerUsed: 'gemini' });
  });

  it('cuando existe RedisDailyQuotaStore el contador local no bloquea al cambiar de día UTC', async () => {
    let currentDay = new Date('2026-12-08T12:00:00.000Z');
    const store = new RedisDailyQuotaStore(createSharedRedis(), { now: () => currentDay });
    const transport = vi.fn(async () => geminiJson('MEDICATION_INFO', 'paracetamol', 50));
    const provider = new GeminiConversationProvider(
      { apiKey: 'TEST_ONLY_KEY', model: 'gemini-2.5-flash-lite', timeoutMs: 2_000, maxCalls: 1, maxTotalTokens: 1_000, maxConcurrency: 2, quotaStore: store },
      transport as unknown as typeof fetch,
    );

    await provider.classify('¿Para qué sirve el paracetamol?');
    await expect(provider.classify('¿Para qué sirve la amoxicilina?')).rejects.toThrow();

    // Al día siguiente UTC, Redis reinicia la cuota y la misma instancia vuelve a atender sin reiniciar proceso
    currentDay = new Date('2026-12-09T01:00:00.000Z');
    const nextDay = await provider.classify('¿Para qué sirve el paracetamol?');
    expect(nextDay.intent).toBe('MEDICATION_INFO');
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('envía a Gemini solo la pregunta filtrada y la ficha aprobada (0 PII, 0 sesión, 0 historial) y bloquea alucinaciones en texto ampliado', async () => {
    const cleanReply =
      'El paracetamol se utiliza habitualmente para aliviar fiebre leve y dolores comunes. Confirma en farmacia la condición de venta libre. Conserva el medicamento en un lugar fresco y seco, fuera del alcance de los niños, y revisa la fecha de vencimiento.';
    const transport = vi.fn()
      .mockResolvedValueOnce(geminiText(cleanReply))
      .mockResolvedValueOnce(geminiText('Toma 500 mg cada 8 horas y combínalo con ibuprofeno para curarte rápido.'));

    const provider = new GeminiConversationProvider(
      { apiKey: 'TEST_ONLY_KEY', model: 'gemini-2.5-flash-lite', timeoutMs: 2_000, maxCalls: 10, maxTotalTokens: 10_000, maxConcurrency: 2 },
      transport as unknown as typeof fetch,
    );

    const ok = await provider.composeFromFicha('¿Para qué sirve el paracetamol?', TEST_PARACETAMOL_FICHA);
    expect(ok).toBe(cleanReply);
    expect(transport).toHaveBeenCalledTimes(1);

    const rawBody = String((transport.mock.calls[0]?.[1] as RequestInit)?.body ?? '');
    expect(rawBody).toContain('Paracetamol');
    expect(rawBody).not.toMatch(/cookie|session|historial|@example|dni/i);

    // Si Gemini inyecta dosis o combinación en el texto ampliado, el chequeo automático lo descarta (-> null -> fallback literal)
    const blocked = await provider.composeFromFicha('¿Para qué sirve el paracetamol?', TEST_PARACETAMOL_FICHA);
    expect(blocked).toBeNull();
  });
});
