/**
 * Spec 035 (FarmaIA con fichas revisadas) · Dominio puro de fichas educativas.
 * Sin dependencias externas (Express, PostgreSQL, Redis, Excel).
 */

export type FichaEstado = 'BORRADOR' | 'CORRECCION' | 'APROBADA' | 'RECHAZADA' | 'VENCIDA';
export type FichaAlcance = 'PRODUCTION' | 'TEST_ONLY';
export type RecetaCondicion = 'SI' | 'NO' | 'SEGUN_PRESENTACION';

export const DEFAULT_STORAGE_ADVICE =
  'Almacenamiento y vencimiento: conserva el medicamento en su envase original, en un lugar fresco y seco, protegido de la luz y la humedad, y fuera del alcance de los niños. Revisa siempre la fecha de vencimiento y el estado del empaque antes de usarlo.';

export interface MedicationFicha {
  readonly id: string;
  readonly tipo: 'MEDICAMENTO';
  readonly principioActivo: string;
  readonly nombreVisible: string;
  readonly sinonimos: readonly string[];
  readonly paraQueSirve: string;
  readonly advertenciasGenerales: string;
  readonly cuandoConsultar: string;
  readonly requiereReceta: RecetaCondicion;
  readonly notaReceta: string;
  readonly consejoAlmacenamiento: string;
  readonly fuenteReferencia: string;
  readonly version: string;
  readonly estado: FichaEstado;
  readonly alcance: FichaAlcance;
  readonly revisadoPor: string;
  readonly revisadoEl: string;
  readonly vigenteHasta: string | null;
}

export interface SymptomFicha {
  readonly id: string;
  readonly tipo: 'SINTOMA';
  readonly nombreVisible: string;
  readonly clavesBusqueda: readonly string[];
  readonly textoFijoRevisado: string;
  readonly opcionesUsoHabitual: readonly string[];
  readonly cuandoAcudirMedico: string;
  readonly fuenteReferencia: string;
  readonly version: string;
  readonly estado: FichaEstado;
  readonly alcance: FichaAlcance;
  readonly revisadoPor: string;
  readonly revisadoEl: string;
  readonly vigenteHasta: string | null;
}

export interface ApprovedFichasFile {
  readonly schemaVersion: '1.0';
  readonly updatedAt: string;
  readonly medicamentos: readonly MedicationFicha[];
  readonly sintomas: readonly SymptomFicha[];
}

export interface NonClinicalMedicationSummary {
  readonly recetaLabel: string;
  readonly consejoAlmacenamiento: string;
  readonly ofertaMasEconomica?: {
    readonly farmaciaNombre: string;
    readonly productoNombre: string;
    readonly precioTexto: string;
    readonly horarioHoy: string | null;
  } | null;
  readonly comparacionMismaPresentacion?: {
    readonly presentacionLabel: string;
    readonly cantidadOpciones: number;
    readonly menorPrecioTexto: string;
    readonly farmaciaMenorPrecio: string;
    readonly horarioHoy: string | null;
  } | null;
}

export const RECETA_LABEL: Readonly<Record<RecetaCondicion, string>> = {
  SI: 'Requiere receta médica',
  NO: 'Venta libre habitual (confirma en farmacia)',
  SEGUN_PRESENTACION: 'Depende de la presentación o concentración (confirma en farmacia)',
};

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed)) return false;
  const d = new Date(parsed);
  return d.toISOString().slice(0, 10) === value;
}

export function isFichaExpired(vigenteHasta: string | null, now: Date): boolean {
  if (!vigenteHasta) return false;
  if (!isIsoDate(vigenteHasta)) return true;
  const todayIso = now.toISOString().slice(0, 10);
  return vigenteHasta <= todayIso;
}

export function formatMedicationFichaLiteral(
  ficha: MedicationFicha,
  nonClinical?: NonClinicalMedicationSummary,
  focus: 'general' | 'warnings' | 'prescription' = 'general',
): string {
  const storage = (ficha.consejoAlmacenamiento || DEFAULT_STORAGE_ADVICE).trim();
  const receta = `${RECETA_LABEL[ficha.requiereReceta]}. ${ficha.notaReceta}`;
  const lines: string[] = [];

  if (focus === 'warnings') {
    lines.push(`${ficha.nombreVisible} — Advertencias generales: ${ficha.advertenciasGenerales}`);
    lines.push(`Cuándo consultar: ${ficha.cuandoConsultar}`);
    lines.push(`Condición de receta: ${receta}`);
  } else if (focus === 'prescription') {
    lines.push(`${ficha.nombreVisible} — Condición de receta: ${receta}`);
    lines.push(`Uso general: ${ficha.paraQueSirve}`);
    lines.push(`Cuándo consultar: ${ficha.cuandoConsultar}`);
  } else {
    lines.push(`${ficha.nombreVisible} — Para qué se usa: ${ficha.paraQueSirve}`);
    lines.push(`Advertencias generales: ${ficha.advertenciasGenerales}`);
    lines.push(`Cuándo consultar: ${ficha.cuandoConsultar}`);
    lines.push(`Condición de receta: ${receta}`);
  }

  lines.push(storage);

  if (nonClinical?.comparacionMismaPresentacion) {
    const cmp = nonClinical.comparacionMismaPresentacion;
    const schedule = cmp.horarioHoy ? ` (${cmp.horarioHoy})` : '';
    lines.push(
      `Comparación de precios (misma presentación: ${cmp.presentacionLabel}, ${cmp.cantidadOpciones} ${cmp.cantidadOpciones === 1 ? 'opción publicada' : 'opciones publicadas'}): desde ${cmp.menorPrecioTexto} en ${cmp.farmaciaMenorPrecio}${schedule}. Comparación referencial de precios, no es una recomendación de cambio; consulta al químico farmacéutico.`,
    );
  } else if (nonClinical?.ofertaMasEconomica) {
    const best = nonClinical.ofertaMasEconomica;
    const schedule = best.horarioHoy ? ` (${best.horarioHoy})` : '';
    lines.push(
      `Referencia pública en farmacias: ${best.productoNombre} desde ${best.precioTexto} en ${best.farmaciaNombre}${schedule}. Confirma precio y existencias en la farmacia.`,
    );
  }

  return lines.join('\n');
}

export function formatSymptomFichaLiteral(ficha: SymptomFicha): string {
  const options = ficha.opcionesUsoHabitual.length > 0
    ? `Opciones de uso habitual (informativo): ${ficha.opcionesUsoHabitual.join('; ')}.`
    : '';
  return [
    `${ficha.nombreVisible}: ${ficha.textoFijoRevisado}`,
    options,
    `Cuándo acudir al médico: ${ficha.cuandoAcudirMedico}`,
  ].filter(Boolean).join('\n');
}
