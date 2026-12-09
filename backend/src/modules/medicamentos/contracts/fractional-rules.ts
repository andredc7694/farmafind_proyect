import type { DosageForm } from './dosage-form.js';

export const DEFAULT_MIN_UNIT_PRICE_CENTS = 250;
export const MAX_MIN_UNIT_PRICE_CENTS = 10_000_000;
export const MAX_PACK_UNITS = 100_000;
export const MAX_BASE_STOCK = 2_147_483_647;

export type SaleLevel = 'ENVASE' | 'FRACCION' | 'UNIDAD';

export type NonBlockingWarningCode =
  | 'PRECIO_UNIDAD_BAJO_MINIMO'
  | 'FRACCION_MAS_CARA_QUE_UNIDAD'
  | 'ENVASE_MAS_CARO_QUE_FRACCION'
  | 'FRACCION_UNIDADES_INVALIDAS'
  | 'NIVEL_NO_APLICA_FORMA'
  | 'FRACCION_INCOMPLETA';

export interface NonBlockingWarning {
  readonly codigo: NonBlockingWarningCode;
  readonly campo: string;
  readonly mensaje: string;
}

export interface LabelPair {
  readonly singular: string;
  readonly plural: string;
}

export interface FormSalePolicy {
  readonly form: DosageForm | '';
  readonly divisible: boolean;
  readonly allowsFraction: boolean;
  readonly allowsUnit: boolean;
  readonly enforcesMinUnitPrice: boolean;
  readonly envase: LabelPair;
  readonly fraccion: LabelPair | null;
  readonly unidad: LabelPair | null;
}

export interface LevelLabels {
  readonly envase: string;
  readonly fraccion: string | null;
  readonly unidad: string | null;
}

const CAJA: LabelPair = { singular: 'caja', plural: 'cajas' };
const FRASCO: LabelPair = { singular: 'frasco', plural: 'frascos' };
const TUBO: LabelPair = { singular: 'tubo', plural: 'tubos' };
const ENVASE_DEFAULT: LabelPair = { singular: 'envase', plural: 'envases' };
const BLISTER: LabelPair = { singular: 'blíster', plural: 'blísters' };
const TIRA: LabelPair = { singular: 'tira', plural: 'tiras' };

const POLICY_BY_FORM: Readonly<Record<DosageForm | '', FormSalePolicy>> = Object.freeze({
  tableta: {
    form: 'tableta', divisible: true, allowsFraction: true, allowsUnit: true, enforcesMinUnitPrice: true,
    envase: CAJA, fraccion: BLISTER, unidad: { singular: 'tableta', plural: 'tabletas' },
  },
  capsula: {
    form: 'capsula', divisible: true, allowsFraction: true, allowsUnit: true, enforcesMinUnitPrice: true,
    envase: CAJA, fraccion: BLISTER, unidad: { singular: 'cápsula', plural: 'cápsulas' },
  },
  supositorio: {
    form: 'supositorio', divisible: true, allowsFraction: true, allowsUnit: true, enforcesMinUnitPrice: false,
    envase: CAJA, fraccion: TIRA, unidad: { singular: 'supositorio', plural: 'supositorios' },
  },
  ovulo: {
    form: 'ovulo', divisible: true, allowsFraction: true, allowsUnit: true, enforcesMinUnitPrice: false,
    envase: CAJA, fraccion: TIRA, unidad: { singular: 'óvulo', plural: 'óvulos' },
  },
  inyectable: {
    form: 'inyectable', divisible: true, allowsFraction: false, allowsUnit: true, enforcesMinUnitPrice: false,
    envase: CAJA, fraccion: null, unidad: { singular: 'ampolla', plural: 'ampollas' },
  },
  sobre: {
    form: 'sobre', divisible: true, allowsFraction: false, allowsUnit: true, enforcesMinUnitPrice: false,
    envase: CAJA, fraccion: null, unidad: { singular: 'sobre', plural: 'sobres' },
  },
  parche: {
    form: 'parche', divisible: true, allowsFraction: false, allowsUnit: true, enforcesMinUnitPrice: false,
    envase: CAJA, fraccion: null, unidad: { singular: 'parche', plural: 'parches' },
  },
  jarabe: {
    form: 'jarabe', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: FRASCO, fraccion: null, unidad: null,
  },
  suspension: {
    form: 'suspension', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: FRASCO, fraccion: null, unidad: null,
  },
  solucion: {
    form: 'solucion', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: FRASCO, fraccion: null, unidad: null,
  },
  gotas: {
    form: 'gotas', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: FRASCO, fraccion: null, unidad: null,
  },
  spray: {
    form: 'spray', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: FRASCO, fraccion: null, unidad: null,
  },
  inhalador: {
    form: 'inhalador', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: FRASCO, fraccion: null, unidad: null,
  },
  crema: {
    form: 'crema', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: TUBO, fraccion: null, unidad: null,
  },
  gel: {
    form: 'gel', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: TUBO, fraccion: null, unidad: null,
  },
  unguento: {
    form: 'unguento', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: TUBO, fraccion: null, unidad: null,
  },
  '': {
    form: '', divisible: false, allowsFraction: false, allowsUnit: false, enforcesMinUnitPrice: false,
    envase: ENVASE_DEFAULT, fraccion: null, unidad: null,
  },
});

const MEASUREMENT_UNITS = new Set([
  'mg', 'g', 'gr', 'kg', 'mcg', 'ug', 'µg', 'ml', 'l', 'lt', 'cc',
  'ui', 'iu', '%', 'meq', 'cm', 'mm', 'h', 'hr', 'hrs',
]);

function foldFormKey(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replaceAll('á', 'a')
    .replaceAll('é', 'e')
    .replaceAll('í', 'i')
    .replaceAll('ó', 'o')
    .replaceAll('ú', 'u')
    .replaceAll('ü', 'u');
}

function foldPresentation(raw: string | null | undefined): string {
  const from = 'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ';
  const to = 'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc';
  const lowered = String(raw ?? '').trim().toLowerCase();
  let out = '';
  for (const ch of lowered) {
    const idx = from.indexOf(ch);
    out += idx >= 0 ? to[idx] : ch;
  }
  return out;
}

export function salePolicyForForm(form: string | null | undefined): FormSalePolicy {
  const key = foldFormKey(form) as DosageForm | '';
  return POLICY_BY_FORM[key] ?? POLICY_BY_FORM[''];
}

export function levelLabelsForForm(form: string | null | undefined): LevelLabels {
  const policy = salePolicyForForm(form);
  return {
    envase: policy.envase.singular,
    fraccion: policy.fraccion?.singular ?? null,
    unidad: policy.unidad?.singular ?? null,
  };
}

/**
 * Deduce unidades por envase con paridad 1:1 contra f02.deduce_pack_units(presentacion, forma).
 * - Formas solo envase (líquidas, tópicas, spray, inhalador o vacía): siempre 1.
 * - Excluye magnitudes de masa/volumen/longitud/tiempo (ml, mg, g, %, etc.).
 */
export function deducePackUnits(presentacion: string | null | undefined, forma: string | null | undefined): number {
  const policy = salePolicyForForm(forma);
  if (!policy.divisible) return 1;

  const text = foldPresentation(presentacion);
  if (!text) return 1;

  const multi = /(?:^|[^0-9])([1-9][0-9]{0,3})\s*(?:blisters?|tiras?)\s*(?:x|×|por)\s*([1-9][0-9]{0,3})(?:\s*([a-z%µ]+))?/u.exec(text);
  if (multi && !MEASUREMENT_UNITS.has(multi[3] ?? '')) {
    const prod = Number(multi[1]) * Number(multi[2]);
    if (Number.isInteger(prod) && prod >= 1 && prod <= MAX_PACK_UNITS) {
      return prod;
    }
  }

  const pattern = /(?:^|[\s(/])(?:x|×|por)\s*([1-9][0-9]{0,5})\s*([a-z%µ]*)/gu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const unit = match[2] ?? '';
    if (MEASUREMENT_UNITS.has(unit)) continue;
    const num = Number(match[1]);
    if (Number.isInteger(num) && num >= 1 && num <= MAX_PACK_UNITS) {
      return num;
    }
  }

  return 1;
}

function pluralize(pair: LabelPair, count: number): string {
  return count === 1 ? pair.singular : pair.plural;
}

export function formatBaseStock(totalBase: number, unidadesPorEnvase: number, forma: string | null | undefined): string {
  const safeBase = Math.max(0, Math.trunc(totalBase));
  const safePack = Math.max(1, Math.trunc(unidadesPorEnvase));
  const policy = salePolicyForForm(forma);

  if (safePack === 1 || !policy.unidad) {
    return `${safeBase} ${pluralize(policy.envase, safeBase)}`;
  }
  const envases = Math.floor(safeBase / safePack);
  const sueltas = safeBase % safePack;
  if (envases > 0 && sueltas > 0) {
    return `${envases} ${pluralize(policy.envase, envases)} + ${sueltas} ${pluralize(policy.unidad, sueltas)}`;
  }
  if (envases > 0) {
    return `${envases} ${pluralize(policy.envase, envases)}`;
  }
  if (sueltas > 0) {
    return `${sueltas} ${pluralize(policy.unidad, sueltas)}`;
  }
  return `0 ${policy.envase.plural}`;
}

export function isUnitPricePublished(
  forma: string | null | undefined,
  unitPriceCents: number | null | undefined,
  minUnitPriceCents = DEFAULT_MIN_UNIT_PRICE_CENTS
): boolean {
  const policy = salePolicyForForm(forma);
  if (!policy.allowsUnit || unitPriceCents === null || unitPriceCents === undefined) return false;
  if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) return false;
  if (policy.enforcesMinUnitPrice && unitPriceCents < minUnitPriceCents) return false;
  return true;
}

export interface FractionalEvaluationInput {
  readonly forma: string | null | undefined;
  readonly presentacion: string | null | undefined;
  readonly envasePriceCents: number;
  readonly explicitPackUnits?: number | null;
  readonly fractionUnits?: number | null;
  readonly fractionPriceCents?: number | null;
  readonly unitPriceCents?: number | null;
  readonly stockEnvases: number;
  readonly looseUnits?: number | null;
  readonly minUnitPriceCents?: number;
}

export interface FractionalEvaluationResult {
  readonly unidadesPorEnvase: number;
  readonly unidadesPorFraccion: number | null;
  readonly precioFraccionCentavos: number | null;
  readonly precioUnidadCentavos: number | null;
  readonly unidadPublicada: boolean;
  readonly cantidadFisicaBase: number | null; // null si supera MAX_BASE_STOCK
  readonly stockTexto: string | null;
  readonly avisos: readonly NonBlockingWarning[];
}

function solesText(cents: number): string {
  return `S/ ${(cents / 100).toFixed(2)}`;
}

/**
 * Aplica todas las reglas de negocio de Spec 036 (D-02 = A, D-04 = A):
 * - Nunca inventa precios de venta.
 * - Emite avisos no bloqueantes sin frenar el guardado del envase.
 * - Convierte stockEnvases * unidadesPorEnvase + looseUnits a unidades base.
 */
export function evaluateFractionalSaleConfig(input: FractionalEvaluationInput): FractionalEvaluationResult {
  const policy = salePolicyForForm(input.forma);
  const minUnitCents = input.minUnitPriceCents ?? DEFAULT_MIN_UNIT_PRICE_CENTS;
  const avisos: NonBlockingWarning[] = [];

  let unidadesPorEnvase = 1;
  if (policy.divisible) {
    if (
      input.explicitPackUnits !== null &&
      input.explicitPackUnits !== undefined &&
      Number.isInteger(input.explicitPackUnits) &&
      input.explicitPackUnits >= 1 &&
      input.explicitPackUnits <= MAX_PACK_UNITS
    ) {
      unidadesPorEnvase = input.explicitPackUnits;
    } else {
      unidadesPorEnvase = deducePackUnits(input.presentacion, input.forma);
    }
  }

  let effectiveLoose = 0;
  if (input.looseUnits !== null && input.looseUnits !== undefined && input.looseUnits > 0) {
    if (!policy.divisible) {
      avisos.push({
        codigo: 'NIVEL_NO_APLICA_FORMA',
        campo: 'unidadesSueltas',
        mensaje: `Esta forma farmacéutica se vende solo por ${policy.envase.singular}: las unidades sueltas se ignoraron.`,
      });
    } else {
      effectiveLoose = input.looseUnits;
    }
  }

  // Evaluar fracción
  const hasFracPrice = input.fractionPriceCents !== null && input.fractionPriceCents !== undefined;
  const hasFracUnits = input.fractionUnits !== null && input.fractionUnits !== undefined;
  let unidadesPorFraccion: number | null = null;
  let precioFraccionCentavos: number | null = null;

  if (hasFracPrice || hasFracUnits) {
    if (!policy.allowsFraction) {
      avisos.push({
        codigo: 'NIVEL_NO_APLICA_FORMA',
        campo: hasFracPrice ? 'precioFraccion' : 'unidadesPorFraccion',
        mensaje: `Esta forma farmacéutica no admite venta por fracción: los datos de fracción se ignoraron.`,
      });
    } else if (!hasFracPrice || !hasFracUnits || !Number.isInteger(input.fractionUnits!) || input.fractionUnits! < 2) {
      avisos.push({
        codigo: 'FRACCION_INCOMPLETA',
        campo: hasFracPrice ? 'unidadesPorFraccion' : 'precioFraccion',
        mensaje: 'Para vender por fracción debes indicar precio de fracción y al menos 2 unidades por fracción; la fracción se ignoró.',
      });
    } else if (input.fractionUnits! >= unidadesPorEnvase) {
      // D-02 = A: se ignora la fracción y se avisa sin bloquear el envase.
      avisos.push({
        codigo: 'FRACCION_UNIDADES_INVALIDAS',
        campo: 'unidadesPorFraccion',
        mensaje: `Unidades por fracción (${input.fractionUnits}) es igual o mayor que las del envase (${unidadesPorEnvase}): la fracción se ignoró.`,
      });
    } else {
      unidadesPorFraccion = input.fractionUnits!;
      precioFraccionCentavos = input.fractionPriceCents!;
    }
  }

  // Evaluar unidad
  const hasUnitPrice = input.unitPriceCents !== null && input.unitPriceCents !== undefined;
  let precioUnidadCentavos: number | null = null;
  let unidadPublicada = false;

  if (hasUnitPrice) {
    if (!policy.allowsUnit) {
      avisos.push({
        codigo: 'NIVEL_NO_APLICA_FORMA',
        campo: 'precioUnidad',
        mensaje: `Esta forma farmacéutica se vende solo por ${policy.envase.singular}: el precio por unidad se ignoró.`,
      });
    } else {
      // D-04 = A: se conserva el precio privado; si es menor al mínimo en tableta/cápsula no se publica ni se reserva.
      precioUnidadCentavos = input.unitPriceCents!;
      if (policy.enforcesMinUnitPrice && precioUnidadCentavos < minUnitCents) {
        unidadPublicada = false;
        avisos.push({
          codigo: 'PRECIO_UNIDAD_BAJO_MINIMO',
          campo: 'precioUnidad',
          mensaje: `El precio por ${policy.unidad!.singular} (${solesText(precioUnidadCentavos)}) es menor al mínimo de la farmacia (${solesText(minUnitCents)}): no se publicará por unidad.`,
        });
      } else {
        unidadPublicada = true;
      }
    }
  }

  // Avisos de coherencia de precios (no bloqueantes; nunca modifican el precio fijado por la farmacia)
  if (precioFraccionCentavos !== null && unidadesPorFraccion !== null && unidadPublicada && precioUnidadCentavos !== null) {
    if (precioFraccionCentavos > precioUnidadCentavos * unidadesPorFraccion) {
      avisos.push({
        codigo: 'FRACCION_MAS_CARA_QUE_UNIDAD',
        campo: 'precioFraccion',
        mensaje: `El precio por unidad dentro de la fracción es mayor que el precio por ${policy.unidad!.singular} suelta.`,
      });
    }
  }
  if (precioFraccionCentavos !== null && unidadesPorFraccion !== null) {
    if (input.envasePriceCents * unidadesPorFraccion > precioFraccionCentavos * unidadesPorEnvase) {
      avisos.push({
        codigo: 'ENVASE_MAS_CARO_QUE_FRACCION',
        campo: 'precioReferencial',
        mensaje: `El precio por unidad del envase es mayor que el precio por unidad en fracción.`,
      });
    }
  }

  const totalBaseBig = BigInt(input.stockEnvases) * BigInt(unidadesPorEnvase) + BigInt(effectiveLoose);
  const cantidadFisicaBase = totalBaseBig <= BigInt(MAX_BASE_STOCK) ? Number(totalBaseBig) : null;
  const stockTexto = cantidadFisicaBase !== null ? formatBaseStock(cantidadFisicaBase, unidadesPorEnvase, input.forma) : null;

  return {
    unidadesPorEnvase,
    unidadesPorFraccion,
    precioFraccionCentavos,
    precioUnidadCentavos,
    unidadPublicada,
    cantidadFisicaBase,
    stockTexto,
    avisos,
  };
}

export function roundUnitRefCents(priceCents: number, unitsPerLevel: number): number {
  const safeUnits = Math.max(1, unitsPerLevel);
  return Math.round((priceCents / safeUnits) * 100) / 100;
}

export function hasSellableStock(input: {
  readonly forma: string | null | undefined;
  readonly physicalBase: number;
  readonly committedBase: number;
  readonly unidadesPorEnvase: number;
  readonly unidadesPorFraccion: number | null;
  readonly precioFraccionCentavos: number | null;
  readonly precioUnidadCentavos: number | null;
  readonly minUnitPriceCents?: number;
}): boolean {
  const available = input.physicalBase - input.committedBase;
  if (available <= 0) return false;
  if (available >= input.unidadesPorEnvase) return true;
  const policy = salePolicyForForm(input.forma);
  if (
    policy.allowsFraction &&
    input.precioFraccionCentavos !== null &&
    input.unidadesPorFraccion !== null &&
    input.unidadesPorFraccion >= 2 &&
    available >= input.unidadesPorFraccion
  ) {
    return true;
  }
  if (isUnitPricePublished(input.forma, input.precioUnidadCentavos, input.minUnitPriceCents) && available >= 1) {
    return true;
  }
  return false;
}
