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
      search: async (term: string) => ({
        consulta: term, ofertas: offers, paginacion: { pagina: 1, tamano: 20, total: offers.length, totalPaginas: 1 },
        aviso: PUBLIC_NOTICE, coincidencia: 'EXACTA' as const,
      }),
      suggestNames: async () => ['amoxicilina'],
    });

    // Con forma en el catálogo: ofrece alternativas y las tarjetas incluyen laboratorio y marca
    const assistant = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), makeTools([withFormA, withFormB]));
    const reply = await assistant.execute({ consulta: 'alternativa de amoxicilina 500 mg', contexto: {} }, 'corr-1');
    expect(reply.version).toBe('2.1');
    expect(reply.estado).toBe('BUSQUEDA_PUBLICA');
    expect(reply.tarjetas?.length).toBeGreaterThanOrEqual(2);
    expect(reply.tarjetas?.[0]?.producto).toMatchObject({ formaFarmaceutica: 'tableta', laboratorio: 'Genfar' });
    expect(reply.tarjetas?.[1]?.producto).toMatchObject({ formaFarmaceutica: 'tableta', laboratorio: 'Bago', marca: 'Amoxal' });

    // Sin forma en el catálogo y con «caja x 30»: D-04 de F06.2 NO se relaja (no ofrece alternativas)
    const assistantNoForm = new ConverseAssistant(new MockConversationProvider(), new InMemoryReviewedSourceCatalog([]), makeTools([noForm, makeOffer('4', 'amox-b', 'caja x 30', '', 'Lab B', 'Marca B', 1500)]));
    const blocked = await assistantNoForm.execute({ consulta: 'alternativa de amoxicilina 500 mg', contexto: {} }, 'corr-2');
    expect(blocked.tarjetas ?? []).toHaveLength(0);
  });
});
