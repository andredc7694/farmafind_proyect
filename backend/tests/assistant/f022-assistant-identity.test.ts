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

  const makeCatalogAssistant = (offers: PublicOffer[]) => new ConverseAssistant(
    new MockConversationProvider(),
    new InMemoryReviewedSourceCatalog([]),
    {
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
      suggestNames: async () => ['amoxicilina', 'paracetamol'],
    },
  );

  it('a) sin forma + tableta con concentración elegida: muestra precios juntos ordenados por precio sin preguntar', async () => {
    const legacy = makeOffer('leg', 'amoxicilina', 'caja x 10', '', '', '', 990);
    const tab = makeOffer('tab', 'amoxicilina', 'caja x 10', 'tableta', 'Genfar', '', 1250);
    const res = await makeCatalogAssistant([tab, legacy]).execute({ consulta: 'amoxicilina 500 mg', contexto: {} }, 'corr-a');
    expect(res.estado).toBe('BUSQUEDA_PUBLICA');
    expect(res.tarjetas?.map(t => t.precioCentavos)).toEqual([990, 1250]);
    expect(res.tarjetas?.[1]?.producto?.formaFarmaceutica).toBe('tableta');
    expect(res.tarjetas?.[0]?.producto?.formaFarmaceutica).toBeUndefined();
  });

  it('b) tableta + jarabe: sigue preguntando la forma', async () => {
    const tab = makeOffer('tab', 'amoxicilina', 'caja x 10', 'tableta', 'Genfar', '', 1250);
    const jar = makeOffer('jar', 'amoxicilina', 'frasco 60 ml', 'jarabe', 'Bago', '', 1800);
    const res = await makeCatalogAssistant([tab, jar]).execute({ consulta: 'amoxicilina 500 mg', contexto: {} }, 'corr-b');
    expect(res.estado).toBe('ACLARACION');
    expect(res.opciones?.map(o => o.texto)).toEqual(['Amoxicilina 500 mg · tableta', 'Amoxicilina 500 mg · jarabe']);
  });

  it('c) sin forma + tableta + jarabe: pregunta solo entre tableta y jarabe y añade «Ver todas» (sin botón de sin forma)', async () => {
    const legacy = makeOffer('leg', 'amoxicilina', 'caja x 10', '', '', '', 950);
    const tab = makeOffer('tab', 'amoxicilina', 'caja x 10', 'tableta', 'Genfar', '', 1250);
    const jar = makeOffer('jar', 'amoxicilina', 'frasco 60 ml', 'jarabe', 'Bago', '', 1800);
    const bot = makeCatalogAssistant([jar, tab, legacy]);
    const res = await bot.execute({ consulta: 'amoxicilina 500 mg', contexto: {} }, 'corr-c1');
    expect(res.estado).toBe('ACLARACION');
    expect(res.opciones?.map(o => o.texto)).toEqual([
      'Amoxicilina 500 mg · jarabe',
      'Amoxicilina 500 mg · tableta',
      'Ver todas',
    ]);
    // «Ver todas» muestra todas las ofertas de 500 mg ordenadas por precio
    const allBtn = res.opciones!.find(o => o.texto === 'Ver todas')!;
    const allRes = await bot.execute({ consulta: allBtn.consulta, contexto: res.contexto }, 'corr-c2');
    expect(allRes.estado).toBe('BUSQUEDA_PUBLICA');
    expect(allRes.tarjetas?.map(t => t.precioCentavos)).toEqual([950, 1250, 1800]);
  });

  it('d) seguro contra bucles: ningún clic en botones de aclaración ni reenvío idéntico repite la misma pregunta', async () => {
    const legacy500 = makeOffer('l5', 'amoxicilina', 'caja x 10', '', '', '', 950);
    const tab500 = makeOffer('t5', 'amoxicilina', 'caja x 10', 'tableta', 'Genfar', '', 1250);
    const jar500 = makeOffer('j5', 'amoxicilina', 'frasco 60 ml', 'jarabe', 'Bago', '', 1800);
    const tab1g: PublicOffer = { ...makeOffer('t1g', 'amoxicilina', 'caja x 10', 'tableta', 'Genfar', '', 2100),
      medicamento: { ...makeOffer('t1g', 'amoxicilina', 'caja x 10', 'tableta', 'Genfar', '', 2100).medicamento, concentracion: '1 g' } };

    for (const scenario of [
      { offers: [legacy500, tab500, tab1g], start: 'amoxicilina' },
      { offers: [legacy500, tab500, jar500], start: 'amoxicilina 500 mg' },
      { offers: [tab500, jar500], start: 'amoxicilina 500 mg' },
    ]) {
      const bot = makeCatalogAssistant(scenario.offers);
      const first = await bot.execute({ consulta: scenario.start, contexto: {} }, 'corr-d0');
      expect(first.estado).toBe('ACLARACION');
      expect(first.contexto.ultimaAclaracion).toMatch(/^[0-9a-f]{16}$/);

      // Reenviar exactamente la misma pregunta con el contexto del turno anterior NO repite la aclaración
      const repeated = await bot.execute({ consulta: scenario.start, contexto: first.contexto }, 'corr-d-rep');
      expect(repeated.estado).toBe('BUSQUEDA_PUBLICA');
      expect(repeated.tarjetas?.length).toBeGreaterThan(0);

      // Hacer clic en cada botón de la aclaración nunca repite la misma pregunta y opciones
      for (const option of first.opciones ?? []) {
        const next = await bot.execute({ consulta: option.consulta, contexto: first.contexto }, `corr-d-${option.texto}`);
        const sameClarification = next.estado === 'ACLARACION'
          && next.respuesta === first.respuesta
          && JSON.stringify(next.opciones) === JSON.stringify(first.opciones);
        expect(sameClarification).toBe(false);
        expect(next.estado).toBe('BUSQUEDA_PUBLICA');
      }
    }
  });
});
