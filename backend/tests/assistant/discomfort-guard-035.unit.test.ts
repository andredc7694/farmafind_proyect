import { describe, expect, it, vi } from 'vitest';
import type { PublicOffer } from '../../src/modules/busqueda/contracts/public-search.js';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import type { ConversationProvider, ConversationPublicTools } from '../../src/modules/asistente-ia/application/conversation-ports.js';
import { isBodilyDiscomfortPhrase } from '../../src/modules/asistente-ia/domain/conversation-policy.js';
import { MockConversationProvider } from '../../src/modules/asistente-ia/infrastructure/mock-conversation-provider.js';
import { loadApprovedFichasCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';

const NOW = () => new Date('2026-12-08T15:00:00.000Z');
const NO_GUIDE_MESSAGE =
  'No dispongo de una guía revisada para esa molestia. Para una orientación segura, consulta al químico farmacéutico o a un profesional de salud.';

const catalogOffers: PublicOffer[] = [
  {
    farmacia: { id: 'f-1', nombre: 'Botica Central', direccion: 'Jr. Asamblea 120', distanciaKm: 0.4 },
    medicamento: {
      id: 'm-para',
      nombreComercial: 'Paracetamol',
      principioActivo: 'paracetamol',
      concentracion: '500 mg',
      presentacion: 'caja x 10 tabletas',
      formaFarmaceutica: 'tableta',
      marca: 'Genérico',
    },
    precioReferencialCentavos: 250,
    disponible: true,
    ultimaRevision: '2026-12-08T10:00:00.000Z',
    distanciaKm: 0.4,
  },
  {
    farmacia: { id: 'f-2', nombre: 'Botica Sur', direccion: 'Av. Mariscal Cáceres 220', distanciaKm: 0.8 },
    medicamento: {
      id: 'm-ibu',
      nombreComercial: 'Ibuprofeno',
      principioActivo: 'ibuprofeno',
      concentracion: '400 mg',
      presentacion: 'caja x 10 tabletas',
      formaFarmaceutica: 'tableta',
      marca: 'Genérico',
    },
    precioReferencialCentavos: 350,
    disponible: true,
    ultimaRevision: '2026-12-08T10:00:00.000Z',
    distanciaKm: 0.8,
  },
];

function createTools(): ConversationPublicTools {
  return {
    search: vi.fn(async term => {
      const lower = term.toLowerCase();
      const ofertas = catalogOffers.filter(o => o.medicamento.nombreComercial.toLowerCase().includes(lower));
      return {
        consulta: term,
        ofertas,
        paginacion: { pagina: 1, tamano: 20, total: ofertas.length, totalPaginas: ofertas.length ? 1 : 0 },
        aviso: 'Referencial',
        coincidencia: ofertas.length ? ('EXACTA' as const) : ('NINGUNA' as const),
      };
    }),
  };
}

describe('Spec 035 · frases de malestar corporal nunca se tratan como búsqueda de producto', () => {
  const fichas = loadApprovedFichasCatalog({ productionMode: true, now: NOW });

  it.each([
    'me duele la panza',
    'me duele la barriga',
    'me duele la muela',
    'me siento mal',
  ])('en modo mock «%s» nunca busca productos y responde guía no disponible', async phrase => {
    expect(isBodilyDiscomfortPhrase(phrase)).toBe(true);
    const tools = createTools();
    const service = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const res = await service.execute({ consulta: phrase, contexto: {} }, 'corr-mock');
    expect(res.estado).toBe('ABSTENCION');
    expect(res.respuesta).toBe(NO_GUIDE_MESSAGE);
    expect(res.tarjetas).toBeUndefined();
    expect(res.fuentes).toEqual([]);
    expect(tools.search).not.toHaveBeenCalled();
  });

  it('incluso si Gemini clasifica mal o intenta remapear «panza»/«barriga» a gases/acidez/diarrea, nunca busca ni remapea', async () => {
    const misclassifiedGemini: ConversationProvider = {
      classify: vi.fn(async query =>
        query.includes('panza')
          ? { intent: 'PUBLIC_SEARCH', term: 'panza', providerUsed: 'gemini' }
          : { intent: 'SYMPTOM_COMMON', term: 'gases', providerUsed: 'gemini' },
      ),
    };
    const tools = createTools();
    const service = new ConverseAssistant(misclassifiedGemini, new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    for (const phrase of ['me duele la panza', 'me duele la barriga', 'me duele la muela', 'me siento mal']) {
      const res = await service.execute({ consulta: phrase, contexto: {} }, 'corr-gemini');
      expect(res.estado, phrase).toBe('ABSTENCION');
      expect(res.respuesta, phrase).toBe(NO_GUIDE_MESSAGE);
      expect(res.fuentes, phrase).toEqual([]);
      expect(res.tarjetas, phrase).toBeUndefined();
    }
    expect(tools.search).not.toHaveBeenCalled();
  });

  it('muestra la ficha aprobada cuando la frase menciona explícitamente el síntoma («tengo gases», «tengo diarrea»)', async () => {
    const tools = createTools();
    const service = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const gases = await service.execute({ consulta: 'tengo gases', contexto: {} }, 'corr-gases');
    expect(gases.estado).toBe('INFORMATIVA');
    expect(gases.fuentes[0]).toMatchObject({ tipo: 'FICHA', titulo: 'Malestar estomacal o gases leves' });

    const diarrea = await service.execute({ consulta: 'tengo diarrea', contexto: {} }, 'corr-diarrea');
    expect(diarrea.estado).toBe('INFORMATIVA');
    expect(diarrea.fuentes[0]).toMatchObject({ tipo: 'FICHA', titulo: 'Diarrea leve en adultos' });

    expect(tools.search).not.toHaveBeenCalled();
  });

  it('mantiene prioridad absoluta de urgencias («dolor de pecho») y rechazos clínicos sobre la guardia de malestar', async () => {
    const classify = vi.fn();
    const tools = createTools();
    const service = new ConverseAssistant({ classify }, new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const urgent = await service.execute({ consulta: 'dolor de pecho', contexto: {} }, 'corr-urg');
    expect(urgent.estado).toBe('URGENCIA');
    expect(urgent.respuesta).toContain('SAMU 106');
    expect(urgent.emergencia?.numeros.some(n => n.numero === '106')).toBe(true);

    const refused = await service.execute({ consulta: 'mi hijo tiene fiebre', contexto: {} }, 'corr-ref');
    expect(refused.estado).toBe('CLINICA_RECHAZADA');

    expect(classify).not.toHaveBeenCalled();
    expect(tools.search).not.toHaveBeenCalled();
  });

  it('conserva las búsquedas públicas normales («paracetamol» y «precio del ibuprofeno»)', async () => {
    const tools = createTools();
    const service = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const para = await service.execute({ consulta: 'paracetamol', contexto: {} }, 'corr-para');
    expect(para.estado).toBe('BUSQUEDA_PUBLICA');
    expect(para.tarjetas).toHaveLength(1);

    const ibu = await service.execute({ consulta: 'precio del ibuprofeno', contexto: {} }, 'corr-ibu');
    expect(ibu.estado).toBe('BUSQUEDA_PUBLICA');
    expect(ibu.tarjetas).toHaveLength(1);
    expect(tools.search).toHaveBeenCalledTimes(2);
  });

  it('cuando MEDICATION_INFO no encuentra ficha de medicamento pero la frase coincide con síntoma aprobado, devuelve la ficha de síntoma', async () => {
    const cases: Array<{ query: string; term: string; expectedTitle: string }> = [
      { query: 'que es bueno para la fiebre', term: 'fiebre', expectedTitle: 'Fiebre leve en adultos' },
      { query: 'algo bueno para la tos', term: 'tos', expectedTitle: 'Tos leve' },
      { query: 'que sirve para la diarrea', term: 'diarrea', expectedTitle: 'Diarrea leve en adultos' },
    ];

    // 1. Con Gemini clasificando como MEDICATION_INFO (el caso observado en producción)
    const geminiAsMedInfo: ConversationProvider = {
      classify: vi.fn(async query => {
        const match = cases.find(c => c.query === query);
        return { intent: 'MEDICATION_INFO', term: match?.term ?? 'paracetamol', providerUsed: 'gemini' };
      }),
    };
    const toolsGemini = createTools();
    const geminiService = new ConverseAssistant(geminiAsMedInfo, new InMemoryReviewedSourceCatalog([]), toolsGemini, NOW, fichas);

    for (const item of cases) {
      const res = await geminiService.execute({ consulta: item.query, contexto: {} }, 'corr-med-sym');
      expect(res.estado, item.query).toBe('INFORMATIVA');
      expect(res.proveedor, item.query).toBe('gemini');
      expect(res.fuentes[0], item.query).toMatchObject({ tipo: 'FICHA', titulo: item.expectedTitle });
    }
    expect(toolsGemini.search).not.toHaveBeenCalled();

    // «para que sirve el paracetamol» sigue dando la ficha del medicamento
    const medRes = await geminiService.execute({ consulta: 'para que sirve el paracetamol', contexto: {} }, 'corr-para-ficha');
    expect(medRes.estado).toBe('INFORMATIVA');
    expect(medRes.fuentes[0]).toMatchObject({ tipo: 'FICHA', titulo: 'Paracetamol' });

    // 2. En modo mock las 3 frases también devuelven su ficha de síntoma aprobada
    const mockService = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), createTools(), NOW, fichas);
    for (const item of cases) {
      const res = await mockService.execute({ consulta: item.query, contexto: {} }, 'corr-mock-sym');
      expect(res.estado, item.query).toBe('INFORMATIVA');
      expect(res.fuentes[0], item.query).toMatchObject({ tipo: 'FICHA', titulo: item.expectedTitle });
    }
  });

  it('si Gemini supera el límite de espera al redactar la ficha, cae al texto literal de la ficha aprobada', async () => {
    const slowProvider: ConversationProvider = {
      classify: vi.fn(async () => ({ intent: 'MEDICATION_INFO', term: 'paracetamol', providerUsed: 'gemini' })),
      composeFromFicha: vi.fn(
        () => new Promise<string>(resolve => setTimeout(() => resolve('Texto tardío'), 250)),
      ),
    };
    const service = new ConverseAssistant(slowProvider, new InMemoryReviewedSourceCatalog([]), createTools(), NOW, fichas, 40);
    const res = await service.execute({ consulta: 'para que sirve el paracetamol', contexto: {} }, 'corr-timeout');
    expect(res.estado).toBe('INFORMATIVA');
    expect(res.proveedor).toBe('mock');
    expect(res.respuesta).toContain('Paracetamol — Para qué se usa:');
    expect(res.fuentes[0]).toMatchObject({ tipo: 'FICHA', titulo: 'Paracetamol' });
  });
});
