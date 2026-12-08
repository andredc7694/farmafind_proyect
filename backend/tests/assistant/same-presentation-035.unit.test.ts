import { describe, expect, it } from 'vitest';
import type { PublicOffer } from '../../src/modules/busqueda/contracts/public-search.js';
import {
  findSamePresentationCheaperOffers,
  SAME_PRESENTATION_LABEL,
  SAME_PRESENTATION_NOTICE,
} from '../../src/modules/asistente-ia/domain/same-presentation.js';

type OfferWithEstado = PublicOffer & {
  medicamento: PublicOffer['medicamento'] & { estado?: string };
};

function makeOffer(overrides: {
  id: string;
  nombre: string;
  principioActivo: string;
  concentracion: string;
  presentacion: string;
  formaFarmaceutica?: string;
  precioCentavos: number;
  farmaciaNombre: string;
  estado?: string;
}): OfferWithEstado {
  return {
    farmacia: {
      id: `farm-${overrides.id}`,
      nombre: overrides.farmaciaNombre,
      direccion: 'Jr. Asamblea 120, Ayacucho',
      distanciaKm: 0.5,
    },
    medicamento: {
      id: `med-${overrides.id}`,
      nombreComercial: overrides.nombre,
      principioActivo: overrides.principioActivo,
      concentracion: overrides.concentracion,
      presentacion: overrides.presentacion,
      ...(overrides.formaFarmaceutica ? { formaFarmaceutica: overrides.formaFarmaceutica } : {}),
      ...(overrides.estado ? { estado: overrides.estado } : {}),
    },
    precioReferencialCentavos: overrides.precioCentavos,
    disponible: true,
    ultimaRevision: '2026-12-08T10:00:00.000Z',
    distanciaKm: 0.5,
  };
}

describe('Spec 035 · comparación de precios de misma presentación (información general NO clínica)', () => {
  it('muestra la misma presentación más barata ordenada por precios reales desde la BD, sin recomendar cambio', () => {
    const offers: OfferWithEstado[] = [
      makeOffer({ id: '1', nombre: 'Panadol', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'caja x 10 tabletas', formaFarmaceutica: 'tableta', precioCentavos: 650, farmaciaNombre: 'Botica Sol' }),
      makeOffer({ id: '2', nombre: 'Paracetamol Genérico', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'blister x 10 tabletas', formaFarmaceutica: 'tableta', precioCentavos: 180, farmaciaNombre: 'Botica Huamanga' }),
      makeOffer({ id: '3', nombre: 'Paracetamol Lab', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'caja x 10 tabletas', formaFarmaceutica: 'tableta', precioCentavos: 240, farmaciaNombre: 'Farmacia Central' }),
    ];

    const result = findSamePresentationCheaperOffers(offers, {
      principioActivo: 'paracetamol',
      concentracion: '500 mg',
      forma: 'tableta',
    });

    expect(result).not.toBeNull();
    expect(result!.offers.map(o => o.precioReferencialCentavos)).toEqual([180, 240, 650]);
    expect(result!.offers[0].farmacia.nombre).toBe('Botica Huamanga');
    expect(result!.label).toBe(SAME_PRESENTATION_LABEL);
    expect(result!.notice).toContain('no es una recomendación de cambiar de medicamento');
    expect(result!.notice).toBe(SAME_PRESENTATION_NOTICE);
  });

  it('excluye productos sin principio activo («Por completar») y productos desactivados (INACTIVO)', () => {
    const offers: OfferWithEstado[] = [
      makeOffer({ id: 'por-completar', nombre: 'Paracetamol sin PA', principioActivo: '', concentracion: '500 mg', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', precioCentavos: 50, farmaciaNombre: 'Botica Barata' }),
      makeOffer({ id: 'desactivado', nombre: 'Paracetamol Inactivo', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', precioCentavos: 80, farmaciaNombre: 'Botica Inactiva', estado: 'INACTIVO' }),
      makeOffer({ id: 'valido', nombre: 'Paracetamol Activo', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', precioCentavos: 220, farmaciaNombre: 'Botica Activa', estado: 'ACTIVO' }),
    ];

    const result = findSamePresentationCheaperOffers(offers, {
      principioActivo: 'paracetamol',
      concentracion: '500 mg',
      forma: 'tableta',
    });

    expect(result).not.toBeNull();
    expect(result!.offers).toHaveLength(1);
    expect(result!.offers[0].medicamento.id).toBe('med-valido');
    expect(result!.offers[0].precioReferencialCentavos).toBe(220);
  });

  it('excluye productos con concentración distinta o forma farmacéutica distinta o desconocida', () => {
    const offers: OfferWithEstado[] = [
      makeOffer({ id: '1g', nombre: 'Paracetamol 1 g', principioActivo: 'paracetamol', concentracion: '1 g', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', precioCentavos: 110, farmaciaNombre: 'Botica A' }),
      makeOffer({ id: 'jarabe', nombre: 'Paracetamol Jarabe', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'frasco jarabe', formaFarmaceutica: 'jarabe', precioCentavos: 120, farmaciaNombre: 'Botica B' }),
      makeOffer({ id: 'forma-desconocida', nombre: 'Paracetamol Envase', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'envase x 10', precioCentavos: 130, farmaciaNombre: 'Botica C' }),
      makeOffer({ id: 'exacto', nombre: 'Paracetamol 500 mg', principioActivo: 'paracetamol', concentracion: '500 mg', presentacion: 'tableta x 10', formaFarmaceutica: 'tableta', precioCentavos: 190, farmaciaNombre: 'Botica D' }),
    ];

    const result = findSamePresentationCheaperOffers(offers, {
      principioActivo: 'paracetamol',
      concentracion: '500 mg',
      forma: 'tableta',
    });

    expect(result).not.toBeNull();
    expect(result!.offers).toHaveLength(1);
    expect(result!.offers[0].medicamento.id).toBe('med-exacto');
  });
});
