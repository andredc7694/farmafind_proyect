import { describe, expect, it } from 'vitest';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import { MockConversationProvider } from '../../src/modules/asistente-ia/infrastructure/mock-conversation-provider.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import { PUBLIC_NOTICE, type PublicOffer } from '../../src/modules/busqueda/contracts/public-search.js';
import { offerDosageForm } from '../../src/modules/asistente-ia/domain/offer-groups.js';

function makeOffer(id: string, nombre: string, presentacion: string, forma: string, lab: string, marca: string, precio: number): PublicOffer {
  return {
    medicamento: {
      id, nombreComercial: nombre, principioActivo: 'amoxicilina', concentracion: '500 mg',
      presentacion, clasificacion: 'venta con receta', formaFarmaceutica: forma, laboratorio: lab, marca,
    },
    farmacia: { id: `ph-${id}`, nombre: `Farmacia ${id}`, direccion: 'Jr. Ayacucho 10', ubicacion: null },
    precioReferencialCentavos: precio, disponibilidadReferencial: 'DISPONIBLE',
    ultimaRevision: '2026-11-29T00:00:00.000Z', distanciaKm: null,
  };
}

describe('F02.2 T019 / SC-005 · asistente usa forma del catálogo y muestra laboratorio y marca', () => {
  it('ofrece alternativas para «caja x 30» cuando el catálogo tiene la forma farmacéutica, y mantiene D-04 cuando está vacía', async () => {
    const withFormA = makeOffer('1', 'amoxicilina', 'caja x 30', 'tableta', 'Genfar', '', 1200);
    const withFormB = makeOffer('2', 'amoxal', 'caja x 30', 'tableta', 'Bago', 'Amoxal', 1900);
    const noForm = makeOffer('3', 'amoxicilina', 'caja x 30', '', 'Portugal', '', 1100);

    expect(offerDosageForm(withFormA)).toBe('tableta');
    expect(offerDosageForm(noForm)).toBeNull();

    const makeTools = (offers: PublicOffer[]) => ({
      search: async (term: string) => {
        const t = term.toLowerCase();
        const filtered = offers.filter(o =>
          o.medicamento.nombreComercial.toLowerCase().includes(t)
          || o.medicamento.principioActivo.toLowerCase().includes(t)
          || (o.medicamento.marca ?? '').toLowerCase().includes(t));
        return {
          consulta: term, ofertas: filtered, paginacion: { pagina: 1, tamano: 20, total: filtered.length, totalPaginas: 1 },
          aviso: PUBLIC_NOTICE, coincidencia: 'EXACTA' as const,
        };
      },
      suggestNames: async () => ['amoxicilina', 'Amoxal'],
    });

    // Con forma en el catálogo: pedir alternativa de Amoxal («caja x 30») ofrece Amoxicilina Genfar (más barata) con lab y forma
    const assistant = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), makeTools([withFormA, withFormB]));
    const reply = await assistant.execute({ consulta: 'alternativa mas barata de amoxal 500 mg', contexto: {} }, 'corr-1');
    expect(reply.version).toBe('2.1');
    expect(reply.estado).toBe('BUSQUEDA_PUBLICA');
    expect(reply.tarjetas).toHaveLength(1);
    expect(reply.tarjetas?.[0]?.producto).toMatchObject({ nombre: 'amoxicilina', formaFarmaceutica: 'tableta', laboratorio: 'Genfar' });

    // Sin forma en el catálogo y con «caja x 30»: D-04 de F06.2 NO se relaja (no ofrece alternativas)
    const noFormBrand = makeOffer('4', 'amoxal', 'caja x 30', '', 'Bago', 'Amoxal', 1900);
    const assistantNoForm = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), makeTools([noForm, noFormBrand]));
    const blocked = await assistantNoForm.execute({ consulta: 'alternativa mas barata de amoxal 500 mg', contexto: {} }, 'corr-2');
    expect(blocked.estado).toBe('ABSTENCION');
    expect(blocked.tarjetas ?? []).toHaveLength(0);
  });
});
