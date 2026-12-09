import { describe, expect, it } from 'vitest';
import { DOSAGE_FORMS } from '../../src/modules/medicamentos/contracts/dosage-form.js';
import {
  DEFAULT_MIN_UNIT_PRICE_CENTS,
  deducePackUnits,
  evaluateFractionalSaleConfig,
  formatBaseStock,
  hasSellableStock,
  isUnitPricePublished,
  levelLabelsForForm,
  roundUnitRefCents,
  salePolicyForForm,
} from '../../src/modules/medicamentos/contracts/fractional-rules.js';

describe('Spec 036 · Reglas puras de venta fraccionada (T004/T005)', () => {
  it('cubre las 16 formas farmacéuticas cerradas y la forma vacía con las etiquetas exactas', () => {
    expect(DOSAGE_FORMS).toHaveLength(16);

    expect(levelLabelsForForm('tableta')).toEqual({ envase: 'caja', fraccion: 'blíster', unidad: 'tableta' });
    expect(levelLabelsForForm('capsula')).toEqual({ envase: 'caja', fraccion: 'blíster', unidad: 'cápsula' });
    expect(levelLabelsForForm('supositorio')).toEqual({ envase: 'caja', fraccion: 'tira', unidad: 'supositorio' });
    expect(levelLabelsForForm('ovulo')).toEqual({ envase: 'caja', fraccion: 'tira', unidad: 'óvulo' });
    expect(levelLabelsForForm('inyectable')).toEqual({ envase: 'caja', fraccion: null, unidad: 'ampolla' });
    expect(levelLabelsForForm('sobre')).toEqual({ envase: 'caja', fraccion: null, unidad: 'sobre' });
    expect(levelLabelsForForm('parche')).toEqual({ envase: 'caja', fraccion: null, unidad: 'parche' });

    for (const liquid of ['jarabe', 'suspension', 'solucion', 'gotas', 'spray', 'inhalador'] as const) {
      expect(levelLabelsForForm(liquid)).toEqual({ envase: 'frasco', fraccion: null, unidad: null });
      expect(salePolicyForForm(liquid).divisible).toBe(false);
    }
    for (const topical of ['crema', 'gel', 'unguento'] as const) {
      expect(levelLabelsForForm(topical)).toEqual({ envase: 'tubo', fraccion: null, unidad: null });
      expect(salePolicyForForm(topical).divisible).toBe(false);
    }
    expect(levelLabelsForForm('')).toEqual({ envase: 'envase', fraccion: null, unidad: null });
    expect(salePolicyForForm('').divisible).toBe(false);

    expect(salePolicyForForm('tableta').enforcesMinUnitPrice).toBe(true);
    expect(salePolicyForForm('capsula').enforcesMinUnitPrice).toBe(true);
    expect(salePolicyForForm('inyectable').enforcesMinUnitPrice).toBe(false);
    expect(salePolicyForForm('supositorio').enforcesMinUnitPrice).toBe(false);
  });

  it('deduce unidades por envase con precisión en ≥30 casos reales y borde (paridad SQL)', () => {
    const cases: ReadonlyArray<readonly [string, string, number]> = [
      ['tableta x 100', 'tableta', 100],
      ['Tableta x 10', 'tableta', 10],
      ['caja x 20 tabletas', 'tableta', 20],
      ['caja x 30 cápsulas', 'capsula', 30],
      ['caja x 100 tab', 'tableta', 100],
      ['caja x 10 blíster x 10 tabletas', 'tableta', 100],
      ['caja x 3 tiras x 5 supositorios', 'supositorio', 15],
      ['blister x 10 tabletas', 'tableta', 10],
      ['caja por 24 tabletas', 'tableta', 24],
      ['caja × 12 cápsulas', 'capsula', 12],
      ['ampolla x 5', 'inyectable', 5],
      ['caja x 6 ampollas x 2 ml', 'inyectable', 6],
      ['caja x 2 ml x 6 ampollas', 'inyectable', 6],
      ['caja x 1 ampolla x 5 ml', 'inyectable', 1],
      ['sobre x 10', 'sobre', 10],
      ['caja x 30 sobres x 5 g', 'sobre', 30],
      ['parche x 4', 'parche', 4],
      ['caja x 7 parches x 10 cm', 'parche', 7],
      ['supositorio x 12', 'supositorio', 12],
      ['óvulo x 7', 'ovulo', 7],
      ['tableta 500 mg', 'tableta', 1],
      ['', 'tableta', 1],
      ['caja x 0 tabletas', 'tableta', 1],
      ['caja x 500 mg', 'tableta', 1],
      ['frasco x 120 ml', 'jarabe', 1],
      ['jarabe x 60', 'jarabe', 1],
      ['suspensión x 100 ml', 'suspension', 1],
      ['solución x 250 ml', 'solucion', 1],
      ['gotas x 15 ml', 'gotas', 1],
      ['tubo x 30 g', 'crema', 1],
      ['gel x 50 g', 'gel', 1],
      ['ungüento x 20 g', 'unguento', 1],
      ['spray x 120 dosis', 'spray', 1],
      ['inhalador x 200 dosis', 'inhalador', 1],
      ['caja x 30 tabletas', '', 1],
    ];
    expect(cases.length).toBeGreaterThanOrEqual(30);
    for (const [pres, form, expected] of cases) {
      expect(deducePackUnits(pres, form), `${form} | ${pres}`).toBe(expected);
    }
  });

  it('formatea stock en unidades base en español natural', () => {
    expect(formatBaseStock(2307, 100, 'tableta')).toBe('23 cajas + 7 tabletas');
    expect(formatBaseStock(101, 100, 'tableta')).toBe('1 caja + 1 tableta');
    expect(formatBaseStock(2300, 100, 'tableta')).toBe('23 cajas');
    expect(formatBaseStock(7, 100, 'tableta')).toBe('7 tabletas');
    expect(formatBaseStock(0, 100, 'tableta')).toBe('0 cajas');
    expect(formatBaseStock(15, 1, 'jarabe')).toBe('15 frascos');
    expect(formatBaseStock(1, 1, 'crema')).toBe('1 tubo');
    expect(formatBaseStock(12, 6, 'inyectable')).toBe('2 cajas');
    expect(formatBaseStock(13, 6, 'inyectable')).toBe('2 cajas + 1 ampolla');
  });

  it('aplica mínimo por unidad S/ 2.50 (D-04 A) y avisos no bloqueantes (D-02 A) sin inventar precios', () => {
    // Precio unidad < 250 en tableta: conserva precio privado, no publica por unidad y avisa
    const belowMin = evaluateFractionalSaleConfig({
      forma: 'tableta',
      presentacion: 'tableta x 100',
      envasePriceCents: 2000,
      fractionUnits: 10,
      fractionPriceCents: 250,
      unitPriceCents: 100,
      stockEnvases: 23,
      looseUnits: 7,
      minUnitPriceCents: DEFAULT_MIN_UNIT_PRICE_CENTS,
    });
    expect(belowMin.unidadesPorEnvase).toBe(100);
    expect(belowMin.cantidadFisicaBase).toBe(2307);
    expect(belowMin.stockTexto).toBe('23 cajas + 7 tabletas');
    expect(belowMin.precioUnidadCentavos).toBe(100);
    expect(belowMin.unidadPublicada).toBe(false);
    expect(belowMin.avisos.map(a => a.codigo)).toEqual(['PRECIO_UNIDAD_BAJO_MINIMO']);

    // Inyectable S/ 1.50 por ampolla: SÍ se publica (mínimo solo aplica a tableta y cápsula)
    const amp = evaluateFractionalSaleConfig({
      forma: 'inyectable',
      presentacion: 'ampolla x 5',
      envasePriceCents: 600,
      fractionUnits: 2,
      fractionPriceCents: 300,
      unitPriceCents: 150,
      stockEnvases: 4,
    });
    expect(amp.unidadesPorFraccion).toBeNull();
    expect(amp.precioFraccionCentavos).toBeNull();
    expect(amp.precioUnidadCentavos).toBe(150);
    expect(amp.unidadPublicada).toBe(true);
    expect(amp.avisos.map(a => a.codigo)).toEqual(['NIVEL_NO_APLICA_FORMA']);

    // D-02 A: fracción >= envase -> se ignora fracción y se avisa
    const badFrac = evaluateFractionalSaleConfig({
      forma: 'capsula',
      presentacion: 'cápsula x 10',
      envasePriceCents: 1500,
      fractionUnits: 10,
      fractionPriceCents: 1400,
      stockEnvases: 2,
    });
    expect(badFrac.unidadesPorFraccion).toBeNull();
    expect(badFrac.precioFraccionCentavos).toBeNull();
    expect(badFrac.avisos.map(a => a.codigo)).toEqual(['FRACCION_UNIDADES_INVALIDAS']);

    // Inconsistencias no bloqueantes: fracción más cara que unidad y envase más caro que fracción
    const inverted = evaluateFractionalSaleConfig({
      forma: 'tableta',
      presentacion: 'tableta x 100',
      envasePriceCents: 35000, // 350/u
      fractionUnits: 10,
      fractionPriceCents: 3000, // 300/u
      unitPriceCents: 250, // 250/u
      stockEnvases: 1,
    });
    expect(inverted.precioFraccionCentavos).toBe(3000);
    expect(inverted.precioUnidadCentavos).toBe(250);
    expect(inverted.unidadPublicada).toBe(true);
    expect(inverted.avisos.map(a => a.codigo)).toEqual([
      'FRACCION_MAS_CARA_QUE_UNIDAD',
      'ENVASE_MAS_CARO_QUE_FRACCION',
    ]);

    // Forma líquida con precio fracción, unidad y sueltas: se ignora todo y se avisa, envase = 1
    const syrup = evaluateFractionalSaleConfig({
      forma: 'jarabe',
      presentacion: 'frasco x 120 ml',
      explicitPackUnits: 120,
      envasePriceCents: 1800,
      fractionUnits: 10,
      fractionPriceCents: 500,
      unitPriceCents: 300,
      stockEnvases: 5,
      looseUnits: 3,
    });
    expect(syrup.unidadesPorEnvase).toBe(1);
    expect(syrup.cantidadFisicaBase).toBe(5);
    expect(syrup.stockTexto).toBe('5 frascos');
    expect(syrup.precioFraccionCentavos).toBeNull();
    expect(syrup.precioUnidadCentavos).toBeNull();
    expect(syrup.unidadPublicada).toBe(false);
    expect(syrup.avisos.filter(a => a.codigo === 'NIVEL_NO_APLICA_FORMA')).toHaveLength(3);
  });

  it('evalúa publicación por unidad y stock vendible real', () => {
    expect(isUnitPricePublished('tableta', 250, 250)).toBe(true);
    expect(isUnitPricePublished('tableta', 249, 250)).toBe(false);
    expect(isUnitPricePublished('tableta', 249, 200)).toBe(true);
    expect(roundUnitRefCents(1250, 100)).toBe(12.5);

    // 50 tabletas disponibles en producto solo-envase x 100 -> NO tiene stock vendible
    expect(hasSellableStock({
      forma: 'tableta', physicalBase: 50, committedBase: 0,
      unidadesPorEnvase: 100, unidadesPorFraccion: null,
      precioFraccionCentavos: null, precioUnidadCentavos: null,
    })).toBe(false);

    // Mismo residuo de 50 tabletas con blíster x 10 habilitado -> SÍ tiene stock vendible
    expect(hasSellableStock({
      forma: 'tableta', physicalBase: 50, committedBase: 0,
      unidadesPorEnvase: 100, unidadesPorFraccion: 10,
      precioFraccionCentavos: 300, precioUnidadCentavos: null,
    })).toBe(true);
  });
});
