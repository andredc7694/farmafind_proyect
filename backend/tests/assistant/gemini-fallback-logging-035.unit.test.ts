import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import {
  formatGeminiFallbackLog,
  type GeminiFallbackEvent,
} from '../../src/modules/asistente-ia/infrastructure/gemini-conversation-provider.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import { MockConversationProvider } from '../../src/modules/asistente-ia/infrastructure/mock-conversation-provider.js';
import { loadApprovedFichasCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js';
import { selectConversationProvider } from '../../src/modules/asistente-ia/infrastructure/select-conversation-provider.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { InMemoryDailyQuotaStore } from '../../src/shared/external-services/daily-quota.js';
import { TEST_PARACETAMOL_FICHA } from './fixtures/fichas-sinteticas-035.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('Spec 035 · modelo por defecto, log seguro de fallback Gemini y frases en modo mock', () => {
  it('usa gemini-3.5-flash-lite como modelo por defecto en config.ts, .env.example y deploy/.env.production.example', () => {
    const cfg = loadExternalServicesConfig({});
    expect(cfg.ai.model).toBe('gemini-3.5-flash-lite');
    expect(cfg.importAi.model).toBe('gemini-3.5-flash-lite');

    const envExample = readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
    const prodEnvExample = readFileSync(path.join(REPO_ROOT, 'deploy/.env.production.example'), 'utf8');
    expect(envExample).toMatch(/^GEMINI_MODEL=gemini-3\.5-flash-lite\b/m);
    expect(prodEnvExample).toMatch(/^GEMINI_MODEL=gemini-3\.5-flash-lite\s*$/m);
  });

  it('registra en log cada error de Gemini con causa codificada, sin secretos ni texto de consulta', async () => {
    const secretKey = 'TEST_FAKE_KEY_NEVER_LOG_9999';
    const userQuery = 'que es bueno para la fiebre en casa';

    const cases: Array<{
      name: string;
      transport: ReturnType<typeof vi.fn>;
      expectedReason: GeminiFallbackEvent['reason'];
      expectedStatus?: number;
      dailyCalls?: string;
    }> = [
      {
        name: 'HTTP 404 modelo no disponible',
        transport: vi.fn().mockResolvedValue(new Response('{"error":{"code":404}}', { status: 404 })),
        expectedReason: 'modelo_no_disponible',
        expectedStatus: 404,
      },
      {
        name: 'HTTP 401 clave inválida',
        transport: vi.fn().mockResolvedValue(new Response('{"error":{"code":401}}', { status: 401 })),
        expectedReason: 'clave_invalida',
        expectedStatus: 401,
      },
      {
        name: 'HTTP 403 clave sin permiso',
        transport: vi.fn().mockResolvedValue(new Response('{"error":{"code":403}}', { status: 403 })),
        expectedReason: 'clave_invalida',
        expectedStatus: 403,
      },
      {
        name: 'HTTP 429 cuota agotada',
        transport: vi.fn().mockResolvedValue(new Response('{"error":{"code":429}}', { status: 429 })),
        expectedReason: 'cuota_agotada',
        expectedStatus: 429,
      },
      {
        name: 'Timeout vencido',
        transport: vi.fn().mockRejectedValue(Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' })),
        expectedReason: 'timeout',
      },
    ];

    for (const testCase of cases) {
      const events: GeminiFallbackEvent[] = [];
      const cfg = loadExternalServicesConfig({
        FARMAFIND_AI_PROVIDER: 'gemini',
        GEMINI_API_KEY: secretKey,
        FARMAFIND_AI_DAILY_CALL_LIMIT: testCase.dailyCalls ?? '50',
      });
      const { provider } = selectConversationProvider(
        cfg.ai,
        new InMemoryDailyQuotaStore(),
        testCase.transport as unknown as typeof fetch,
        event => events.push(event),
      );

      const decision = await provider.classify(userQuery);
      expect(decision.providerUsed, testCase.name).toBe('mock');
      expect(events, testCase.name).toHaveLength(1);
      expect(events[0], testCase.name).toMatchObject({
        operation: 'classify',
        reason: testCase.expectedReason,
        model: 'gemini-3.5-flash-lite',
        ...(testCase.expectedStatus !== undefined ? { httpStatus: testCase.expectedStatus } : {}),
      });

      const line = formatGeminiFallbackLog(events[0]);
      expect(line).toContain(`causa=${testCase.expectedReason}`);
      expect(line).not.toContain(secretKey);
      expect(line).not.toContain(userQuery);
      expect(line).not.toContain('fiebre');
    }
  });

  it('registra causa cuota_agotada al superar el límite diario en cuota compartida y también registra fallos en composeFromFicha', async () => {
    const events: GeminiFallbackEvent[] = [];
    const quota = new InMemoryDailyQuotaStore();
    await quota.consume('ai', 'calls', 1, 1);

    const transport = vi.fn().mockResolvedValue(new Response('{}', { status: 404 }));
    const cfg = loadExternalServicesConfig({
      FARMAFIND_AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'TEST_FAKE_KEY_8888',
      FARMAFIND_AI_DAILY_CALL_LIMIT: '1',
    });
    const { provider } = selectConversationProvider(
      cfg.ai,
      quota,
      transport as unknown as typeof fetch,
      event => events.push(event),
    );

    const decision = await provider.classify('¿Para qué sirve el paracetamol?');
    expect(decision.providerUsed).toBe('mock');
    expect(events[0]).toMatchObject({ operation: 'classify', reason: 'cuota_agotada', model: 'gemini-3.5-flash-lite' });

    const composeEvents: GeminiFallbackEvent[] = [];
    const { provider: provider404 } = selectConversationProvider(
      loadExternalServicesConfig({ FARMAFIND_AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'TEST_FAKE_KEY_7777' }).ai,
      new InMemoryDailyQuotaStore(),
      transport as unknown as typeof fetch,
      event => composeEvents.push(event),
    );
    const composed = await provider404.composeFromFicha?.('¿Para qué sirve el paracetamol?', TEST_PARACETAMOL_FICHA);
    expect(composed).toBeNull();
    expect(composeEvents).toHaveLength(1);
    expect(composeEvents[0]).toMatchObject({
      operation: 'compose',
      reason: 'modelo_no_disponible',
      httpStatus: 404,
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('en modo mock reconoce frases coloquiales de síntomas comunes y responde con la ficha aprobada', async () => {
    const mock = new MockConversationProvider();
    for (const phrase of [
      'qué es bueno para la fiebre',
      'que es bueno para la fiebre',
      'algo bueno para la tos',
      'algo pa la tos',
      'qué hay para el dolor de cabeza',
    ]) {
      const decision = await mock.classify(phrase);
      expect(decision.intent, phrase).toBe('SYMPTOM_COMMON');
    }

    expect((await mock.classify('¿Para qué sirve el paracetamol?')).intent).toBe('MEDICATION_INFO');

    const catalog = loadApprovedFichasCatalog({ productionMode: true });
    const assistant = new ConverseAssistant(
      mock,
      new InMemoryReviewedSourceCatalog([]),
      {
        search: async consulta => ({
          consulta,
          ofertas: [],
          paginacion: { pagina: 1, tamano: 20, total: 0, totalPaginas: 0 },
          aviso: 'Referencial',
          coincidencia: 'NINGUNA',
        }),
      },
      () => new Date('2026-12-08T12:00:00Z'),
      catalog,
    );

    const fever = await assistant.execute({ consulta: 'qué es bueno para la fiebre', contexto: {} }, 'corr-fiebre');
    expect(fever.estado).toBe('INFORMATIVA');
    expect(fever.fuentes[0]).toMatchObject({ tipo: 'FICHA', titulo: 'Fiebre leve en adultos' });

    const cough = await assistant.execute({ consulta: 'algo bueno para la tos', contexto: {} }, 'corr-tos');
    expect(cough.estado).toBe('INFORMATIVA');
    expect(cough.fuentes[0]).toMatchObject({ tipo: 'FICHA', titulo: 'Tos leve' });
  });
});
