import { describe, expect, it, vi } from 'vitest';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import { REPLIES } from '../../src/modules/asistente-ia/domain/friendly-replies.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import { MockConversationProvider } from '../../src/modules/asistente-ia/infrastructure/mock-conversation-provider.js';
import { selectConversationProvider } from '../../src/modules/asistente-ia/infrastructure/select-conversation-provider.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { InMemoryDailyQuotaStore } from '../../src/shared/external-services/daily-quota.js';

const noTools = { search: vi.fn().mockResolvedValue({ ofertas: [] }), suggestNames: vi.fn().mockResolvedValue([]) };
const ask = (provider: never, consulta: string, contexto = {}) =>
  new ConverseAssistant(provider, new InMemoryReviewedSourceCatalog([]), noTools as never).execute({ consulta, contexto }, 'c-1');
const geminiAnswer = (intent: string) => vi.fn().mockImplementation(async () => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: JSON.stringify({ intent, term: null }) }] } }], usageMetadata: { totalTokenCount: 10 },
}), { status: 200 }));
const gemini = (transport: ReturnType<typeof vi.fn>) => selectConversationProvider(
  loadExternalServicesConfig({ FARMAFIND_AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'TEST_ONLY_KEY' }).ai,
  new InMemoryDailyQuotaStore(), transport as unknown as typeof fetch).provider;

const cases: [string, keyof typeof REPLIES][] = [
  ['hola', 'GREETING'], ['¡Buenas noches!', 'GREETING'], ['muchas gracias', 'THANKS'], ['¿quién eres?', 'IDENTITY'],
  ['para qué sirves', 'IDENTITY'], ['¿cómo uso FarmaFind?', 'HOW_TO'], ['¿Cómo puedo reservar?', 'HOW_TO'],
  ['como registro mi farmacia', 'HOW_TO'], ['ayuda', 'HOW_TO'], ['cuéntame un chiste', 'HELP'],
  ['quién ganó el partido de ayer', 'HELP'],
];

describe('FarmaIA amigable', () => {
  it.each(cases)('sin Gemini responde «%s» corto y sin buscar ofertas', async (consulta, key) => {
    noTools.search.mockClear();
    const answer = await ask(new MockConversationProvider() as never, consulta);
    expect(answer.respuesta).toBe(REPLIES[key]);
    expect(answer.respuesta.length).toBeLessThan(260);
    expect(noTools.search).not.toHaveBeenCalled();
  });

  it('con Gemini activo el saludo no gasta cuota ni menciona el modo DEMO, y no hereda la búsqueda anterior', async () => {
    const transport = geminiAnswer('HELP');
    const answer = await ask(gemini(transport) as never, 'hola', { intencion: 'PRECIO', medicamento: 'paracetamol' });
    expect(answer.respuesta).toBe(REPLIES.GREETING);
    expect(transport).not.toHaveBeenCalled();
    expect(Object.values(REPLIES).join(' ')).not.toMatch(/DEMO/i);
  });

  it('acepta el saludo que clasifica Gemini', async () => {
    const transport = geminiAnswer('GREETING');
    const answer = await ask(gemini(transport) as never, 'holaaa que gusto saludarte por aqui');
    expect(answer.respuesta).toBe(REPLIES.GREETING);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('las reglas de seguridad van antes: dosis y urgencias no cambian', async () => {
    const dose = await ask(new MockConversationProvider() as never, 'hola, qué dosis de ibuprofeno tomo');
    expect(dose.estado).toBe('CLINICA_RECHAZADA');
  });

  it('preguntar un precio no devuelve la ficha', async () => {
    const answer = await ask(new MockConversationProvider() as never, '¿cuánto cuesta el paracetamol?');
    expect(answer.fuentes).toEqual([]);
    expect(answer.respuesta).toContain('paracetamol');
  });
});
