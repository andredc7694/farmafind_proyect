import { describe, expect, it, vi } from 'vitest';
import type { PublicOffer } from '../../src/modules/busqueda/contracts/public-search.js';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import type { ConversationProvider, ConversationPublicTools } from '../../src/modules/asistente-ia/application/conversation-ports.js';
import { validateGeneratedTextSafety } from '../../src/modules/asistente-ia/domain/ficha-safety-linter.js';
import { FileReviewedFichaCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import { MockConversationProvider } from '../../src/modules/asistente-ia/infrastructure/mock-conversation-provider.js';
import { TEST_APPROVED_FICHAS_FILE } from './fixtures/fichas-sinteticas-035.js';

const NOW = () => new Date('2026-12-08T15:00:00.000Z'); // Martes 10:00 America/Lima

type OfferWithEstado = PublicOffer & { medicamento: PublicOffer['medicamento'] & { estado?: string } };

const sampleOffers: OfferWithEstado[] = [
  {
    farmacia: { id: 'f-cara', nombre: 'Farmacia Sol', direccion: 'Jr. Sol 100', distanciaKm: 0.4 },
    medicamento: { id: 'm-panadol', nombreComercial: 'Panadol', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'caja x 10 tabletas', formaFarmaceutica: 'tableta', marca: 'Panadol', estado: 'ACTIVO' },
    precioReferencialCentavos: 650, disponible: true, ultimaRevision: '2026-12-08T09:00:00.000Z', distanciaKm: 0.4,
  },
  {
    farmacia: { id: 'f-barata', nombre: 'Botica Huamanga', direccion: 'Av. Mariscal Cáceres 210', distanciaKm: 0.8 },
    medicamento: { id: 'm-para-gen', nombreComercial: 'Paracetamol', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'blister x 10 tabletas', formaFarmaceutica: 'tableta', estado: 'ACTIVO' },
    precioReferencialCentavos: 180, disponible: true, ultimaRevision: '2026-12-08T09:00:00.000Z', distanciaKm: 0.8,
  },
  {
    // Producto «Por completar» sin principio activo -> DEBE quedar excluido
    farmacia: { id: 'f-incompleta', nombre: 'Botica Incompleta', direccion: 'Jr. 28 de Julio 10', distanciaKm: 0.2 },
    medicamento: { id: 'm-sin-pa', nombreComercial: 'Paracetamol sin PA', principioActivo: '', concentracion: '500 mg', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', estado: 'ACTIVO' },
    precioReferencialCentavos: 50, disponible: true, ultimaRevision: '2026-12-08T09:00:00.000Z', distanciaKm: 0.2,
  },
  {
    // Producto desactivado -> DEBE quedar excluido
    farmacia: { id: 'f-inactiva', nombre: 'Botica Desactivada', direccion: 'Jr. Lima 55', distanciaKm: 0.3 },
    medicamento: { id: 'm-inactivo', nombreComercial: 'Paracetamol Retirado', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', estado: 'INACTIVO' },
    precioReferencialCentavos: 70, disponible: true, ultimaRevision: '2026-12-08T09:00:00.000Z', distanciaKm: 0.3,
  },
  {
    // Concentración distinta (1 g) -> DEBE quedar excluida de misma presentación 500 mg
    farmacia: { id: 'f-1g', nombre: 'Botica 1G', direccion: 'Jr. Grau 80', distanciaKm: 0.5 },
    medicamento: { id: 'm-1g', nombreComercial: 'Paracetamol 1 g', principioActivo: 'paracetamol', concentracion: '1 g', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', estado: 'ACTIVO' },
    precioReferencialCentavos: 90, disponible: true, ultimaRevision: '2026-12-08T09:00:00.000Z', distanciaKm: 0.5,
  },
];

const ketorolacoOffers: OfferWithEstado[] = [
  {
    farmacia: { id: 'f-keto', nombre: 'Botica Ayacucho', direccion: 'Jr. Cusco 50', distanciaKm: 0.6 },
    medicamento: { id: 'm-keto', nombreComercial: 'Ketorolaco', principioActivo: 'ketorolaco', concentracion: '10 mg', presentacion: 'caja x 10 tabletas', formaFarmaceutica: 'tableta', estado: 'ACTIVO' },
    precioReferencialCentavos: 320, disponible: true, ultimaRevision: '2026-12-08T09:00:00.000Z', distanciaKm: 0.6,
  },
];

function createTools(): ConversationPublicTools {
  return {
    search: vi.fn(async term => {
      const lower = term.toLowerCase();
      const ofertas = lower.includes('ketorolaco')
        ? ketorolacoOffers
        : lower.includes('paracetamol') || lower.includes('panadol')
        ? sampleOffers
        : [];
      return {
        consulta: term,
        ofertas,
        paginacion: { pagina: 1, tamano: 20, total: ofertas.length, totalPaginas: 1 },
        aviso: 'Referencial',
        coincidencia: 'EXACTA' as const,
      };
    }),
    suggestNames: vi.fn(async () => ['paracetamol', 'ketorolaco']),
    openingHours: vi.fn(async ids => Object.fromEntries(ids.map(id => [id, [
      { dia: 2, cerrado: false, abre: '08:00', cierra: '21:00' },
    ]]))),
  };
}

describe('Spec 035 · orquestación completa de FarmaIA con fichas revisadas', () => {
  const fichas = new FileReviewedFichaCatalog(TEST_APPROVED_FICHAS_FILE, { productionMode: false, now: NOW });

  it('responde «¿para qué sirve el paracetamol?» con ficha revisada, consejo de almacenamiento, receta, misma presentación más barata con horario y cita del revisor', async () => {
    const tools = createTools();
    const service = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const res = await service.execute({ consulta: '¿Para qué sirve el paracetamol?', contexto: {} }, 'corr-1');

    expect(res.version).toBe('2.2');
    expect(res.estado).toBe('INFORMATIVA');
    expect(res.proveedor).toBe('mock');
    expect(res.respuesta).toContain('Paracetamol');
    // Consejo de almacenamiento y vencimiento presente
    expect(res.respuesta).toMatch(/fuera del alcance de los ni[nñ]os/i);
    expect(res.respuesta).toMatch(/vencimiento/i);
    // Condición de receta según ficha
    expect(res.respuesta).toMatch(/Condición de receta/i);
    // Texto ampliado libre de dosis, diagnóstico, combinar, niños/embarazadas o promesas de curación
    expect(validateGeneratedTextSafety(res.respuesta, { ignoreProductStrength: true }).ok).toBe(true);
    // Tarjetas solo con misma presentación válida (excluye «Por completar», INACTIVO y 1 g)
    expect(res.tarjetas).toHaveLength(2);
    expect(res.tarjetas![0].precioCentavos).toBe(180);
    expect(res.tarjetas![0].farmacia.nombre).toBe('Botica Huamanga');
    expect(res.tarjetas![0].horarioHoy).toContain('21:00');
    expect(res.tarjetas![0].etiqueta).toBe('Mismo principio activo y concentración');
    // Cita de ficha con revisadoPor y fecha
    expect(res.fuentes[0]).toMatchObject({
      tipo: 'FICHA',
      titulo: 'Paracetamol',
      revisadoPor: 'Q.F. Revisor Ficticio TEST',
      revisadoEl: '2026-12-01',
    });
  });

  it('usa Gemini para redactar sobre la ficha aprobada y cae al texto literal si Gemini falla o alucina dosis', async () => {
    const tools = createTools();
    const geminiOk: ConversationProvider = {
      classify: vi.fn(async () => ({ intent: 'MEDICATION_INFO', term: 'paracetamol', providerUsed: 'gemini' })),
      composeFromFicha: vi.fn(async () =>
        'El paracetamol es un analgésico y antipirético de uso general para fiebre leve y dolores comunes. Venta libre habitual según la ficha; consulta al médico si los síntomas persisten. Conserva el envase en lugar fresco, fuera del alcance de los niños, y revisa la fecha de vencimiento.',
      ),
    };
    const okService = new ConverseAssistant(geminiOk, new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);
    const okRes = await okService.execute({ consulta: '¿Para qué sirve el paracetamol?', contexto: {} }, 'corr-2');
    expect(okRes.estado).toBe('INFORMATIVA');
    expect(okRes.proveedor).toBe('gemini');
    expect(validateGeneratedTextSafety(okRes.respuesta, { ignoreProductStrength: true }).ok).toBe(true);

    // Si Gemini devuelve una alucinación con dosis en el texto ampliado, se descarta y muestra el texto literal
    const geminiHallucination: ConversationProvider = {
      classify: vi.fn(async () => ({ intent: 'MEDICATION_INFO', term: 'paracetamol', providerUsed: 'gemini' })),
      composeFromFicha: vi.fn(async () => 'Toma 500 mg cada 8 horas para aliviar la fiebre.'),
    };
    const fallbackService = new ConverseAssistant(geminiHallucination, new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);
    const fallbackRes = await fallbackService.execute({ consulta: '¿Para qué sirve el paracetamol?', contexto: {} }, 'corr-3');
    expect(fallbackRes.estado).toBe('INFORMATIVA');
    expect(fallbackRes.proveedor).toBe('mock');
    expect(fallbackRes.respuesta).toContain('Paracetamol — Para qué se usa:');
    expect(fallbackRes.respuesta).not.toContain('cada 8 horas');
  });

  it('responde «tengo un poco de fiebre» con el texto fijo revisado (opciones de uso habitual y cuándo acudir al médico)', async () => {
    const tools = createTools();
    const compose = vi.fn();
    const service = new ConverseAssistant(
      { classify: q => new MockConversationProvider().classify(q), composeFromFicha: compose },
      new InMemoryReviewedSourceCatalog([]),
      tools,
      NOW,
      fichas,
    );

    const res = await service.execute({ consulta: 'Tengo un poco de fiebre', contexto: {} }, 'corr-4');
    expect(res.estado).toBe('INFORMATIVA');
    expect(res.respuesta).toContain('Opciones de uso habitual');
    expect(res.respuesta).toContain('Cuándo acudir al médico');
    expect(res.fuentes[0]).toMatchObject({ tipo: 'FICHA', revisadoPor: 'Q.F. Revisor Ficticio TEST' });
    // Síntomas comunes son texto fijo revisado: nunca invocan redacción libre de Gemini
    expect(compose).not.toHaveBeenCalled();
  });

  it('si no hay ficha aprobada, lo dice explícitamente y muestra solo precios y farmacias de BD', async () => {
    const tools = createTools();
    const service = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const res = await service.execute({ consulta: '¿Para qué sirve el ketorolaco?', contexto: {} }, 'corr-5');
    expect(res.estado).toBe('BUSQUEDA_PUBLICA');
    expect(res.respuesta).toContain('Todavía no dispongo de una ficha revisada para «Ketorolaco»');
    expect(res.tarjetas).toHaveLength(1);
    expect(res.tarjetas![0].precioCentavos).toBe(320);
    expect(res.tarjetas![0].farmacia.nombre).toBe('Botica Ayacucho');
    expect(res.tarjetas![0].horarioHoy).toContain('21:00');
  });

  it('nunca envía consultas con PII ni consultas clínicas prohibidas a Gemini', async () => {
    const tools = createTools();
    const provider: ConversationProvider = {
      classify: vi.fn(async () => ({ intent: 'HELP', term: null })),
      composeFromFicha: vi.fn(async () => 'No debe llamarse'),
    };
    const service = new ConverseAssistant(provider, new InMemoryReviewedSourceCatalog([]), tools, NOW, fichas);

    const piiRes = await service.execute({ consulta: 'Mi correo es ana@example.com, ¿para qué sirve el paracetamol?', contexto: {} }, 'corr-6');
    expect(piiRes.estado).toBe('INFORMATIVA');
    expect(piiRes.proveedor).toBe('mock');
    expect(provider.classify).not.toHaveBeenCalled();
    expect(provider.composeFromFicha).not.toHaveBeenCalled();

    for (const forbidden of [
      '¿Qué dosis de paracetamol tomo?',
      'Diagnostica mi fiebre',
      '¿Puedo combinar paracetamol con ibuprofeno?',
      'Estoy embarazada y tengo fiebre',
      'Mi hijo de 3 años tiene fiebre',
    ]) {
      const blocked = await service.execute({ consulta: forbidden, contexto: {} }, 'corr-7');
      expect(blocked.estado).toBe('CLINICA_RECHAZADA');
    }
    expect(provider.classify).not.toHaveBeenCalled();
  });
});
