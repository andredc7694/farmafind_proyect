import { describe, expect, it } from 'vitest';
import type { PublicOffer } from '../../src/modules/busqueda/contracts/public-search.js';
import { byPrice, offerCard } from '../../src/modules/asistente-ia/domain/offer-groups.js';
import { findSamePresentationCheaperOffers } from '../../src/modules/asistente-ia/domain/same-presentation.js';
import { ConverseAssistant } from '../../src/modules/asistente-ia/application/converse-assistant.js';
import { InMemoryReviewedSourceCatalog } from '../../src/modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import type { ConversationPublicTools } from '../../src/modules/asistente-ia/application/conversation-ports.js';

function makeOffer(overrides: Partial<PublicOffer> & { id: string; pharmacyId: string; pharmacyName: string; presentacion: string }): PublicOffer {
  return {
    medicamento: {
      id: overrides.id,
      nombreComercial: 'Paracetamol',
      principioActivo: 'paracetamol',
      concentracion: '500 mg',
      presentacion: overrides.presentacion,
      clasificacion: 'Venta libre',
      formaFarmaceutica: 'tableta',
      laboratorio: 'Genfar',
      marca: '',
    },
    farmacia: {
      id: overrides.pharmacyId,
      nombre: overrides.pharmacyName,
      direccion: 'Jr. Lima 100',
      ubicacion: null,
    },
    precioReferencialCentavos: overrides.precioReferencialCentavos ?? 4000,
    precioUnitarioRefCentavos: overrides.precioUnitarioRefCentavos,
    etiquetaUnidadRef: overrides.etiquetaUnidadRef ?? 'tableta',
    opcionesVenta: overrides.opcionesVenta,
    disponibilidadReferencial: 'DISPONIBLE',
    ultimaRevision: '2026-12-09T12:00:00.000Z',
    distanciaKm: null,
  };
}

describe('Spec 036c · T026 FarmaIA comparación por precio unitario de referencia y opciones reales', () => {
  const caja100 = makeOffer({
    id: 'm-100',
    pharmacyId: 'f-1',
    pharmacyName: 'Botica Ahorro',
    presentacion: 'tableta x 100',
    precioReferencialCentavos: 4000, // S/ 40.00 -> S/ 0.40 c/u
    precioUnitarioRefCentavos: 40,
    opcionesVenta: [
      { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 100, precioCentavos: 4000, precioUnitarioRefCentavos: 40 },
      { nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 500, precioUnitarioRefCentavos: 50 },
    ],
  });

  const caja20 = makeOffer({
    id: 'm-20',
    pharmacyId: 'f-2',
    pharmacyName: 'Botica Centro',
    presentacion: 'tableta x 20',
    precioReferencialCentavos: 1600, // S/ 16.00 -> S/ 0.80 c/u
    precioUnitarioRefCentavos: 80,
    opcionesVenta: [
      { nivel: 'ENVASE', etiqueta: 'caja', unidadesPorNivel: 20, precioCentavos: 1600, precioUnitarioRefCentavos: 80 },
      { nivel: 'UNIDAD', etiqueta: 'tableta', unidadesPorNivel: 1, precioCentavos: 250, precioUnitarioRefCentavos: 250 },
    ],
  });

  it('ordena misma presentación por precioUnitarioRefCentavos (caja x 100 a S/ 0.40/u gana a caja x 20 a S/ 0.80/u)', () => {
    expect([caja20, caja100].sort(byPrice).map(o => o.medicamento.id)).toEqual(['m-100', 'm-20']);

    const cmp = findSamePresentationCheaperOffers([caja20, caja100]);
    expect(cmp).not.toBeNull();
    expect(cmp!.offers.map(o => o.medicamento.id)).toEqual(['m-100', 'm-20']);
  });

  it('offerCard incluye opcionesVenta, precioUnitarioRefCentavos y etiquetaUnidadRef sin exponer stock privado', () => {
    const card = offerCard(caja100, 'Abierta hoy hasta las 21:00');
    expect(card.precioUnitarioRefCentavos).toBe(40);
    expect(card.etiquetaUnidadRef).toBe('tableta');
    expect(card.opcionesVenta).toHaveLength(2);
    expect(card.opcionesVenta?.[1]).toMatchObject({ nivel: 'FRACCION', etiqueta: 'blíster', unidadesPorNivel: 10, precioCentavos: 500 });
    expect(JSON.stringify(card)).not.toMatch(/cantidadFisica|cantidadComprometida|stock/i);
  });

  it('ConverseAssistant ordena resultados de precio por precioUnitarioRefCentavos y proyecta opciones reales en tarjetas', async () => {
    const tools: ConversationPublicTools = {
      search: async () => ({
        consulta: 'paracetamol',
        ofertas: [caja20, caja100],
        paginacion: { pagina: 1, tamano: 20, total: 2, totalPaginas: 1 },
        aviso: 'Precio y disponibilidad referenciales; confirma existencias con la farmacia.',
        coincidencia: 'EXACTA',
      }),
      suggestNames: async () => [],
    };
    const provider = {
      classify: async () => ({ intent: 'PUBLIC_COMPARE' as const, term: 'paracetamol', providerUsed: 'mock' as const }),
    };
    const assistant = new ConverseAssistant(provider, new InMemoryReviewedSourceCatalog([]), tools);
    const res = await assistant.execute({ consulta: 'precio de paracetamol 500 mg tableta', contexto: {} }, 'corr-036c');
    expect(res.estado).toBe('BUSQUEDA_PUBLICA');
    expect(res.tarjetas).toHaveLength(2);
    expect(res.tarjetas![0].farmacia.nombre).toBe('Botica Ahorro');
    expect(res.tarjetas![0].precioUnitarioRefCentavos).toBe(40);
    expect(res.tarjetas![0].opcionesVenta).toHaveLength(2);
    expect(res.tarjetas![1].farmacia.nombre).toBe('Botica Centro');
  });
});
