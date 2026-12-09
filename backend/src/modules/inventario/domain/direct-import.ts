import { catalogKey } from '../../medicamentos/contracts/reference.js';
import { dosageForm, normalizeDosageFormInput, type DosageForm } from '../../medicamentos/contracts/dosage-form.js';
import {
  DEFAULT_MIN_UNIT_PRICE_CENTS,
  evaluateFractionalSaleConfig,
  formatBaseStock,
  MAX_PACK_UNITS,
  type NonBlockingWarning,
} from '../../medicamentos/contracts/fractional-rules.js';
import {
  composePresentation,
  DEFAULT_CLASSIFICATION,
  normalizeCurrency,
  parsePriceCents,
  type ImportIncident,
  type ImportMapping,
  type ParsedInventoryFile,
} from './importacion.js';

export const MAX_DIRECT_IMPORT_NEW_PRODUCTS = 1000;

export type DirectImportRowStatus = 'NUEVO' | 'SE_ACTUALIZARA' | 'SIN_CAMBIOS' | 'EXCLUIDA';

export interface DirectCatalogItem {
  readonly id: string;
  readonly key: string;
  readonly state: 'ACTIVO' | 'INACTIVO';
  readonly principioActivo: string | null;
}

export interface DirectInventorySnapshot {
  readonly medicationId: string;
  readonly priceCents: number;
  readonly physicalQuantity: number;
  readonly committedQuantity: number;
  readonly unidadesPorEnvase?: number;
  readonly unidadesPorFraccion?: number | null;
  readonly precioFraccionCentavos?: number | null;
  readonly precioUnidadCentavos?: number | null;
}

export interface DirectImportProductPayload {
  readonly nombre: string;
  readonly principioActivo: string;
  readonly concentracion: string;
  readonly presentacion: string;
  readonly formaFarmaceutica: DosageForm | '';
  readonly clasificacion: string;
  readonly laboratorio: string;
  readonly marca: string;
  readonly codigo?: string;
}

export interface DirectImportClassifiedRow {
  readonly fila: number;
  readonly estado: DirectImportRowStatus;
  readonly motivoExclusion: string | null;
  readonly errorCode: string | null;
  readonly porCompletar: boolean;
  readonly isNewCatalogProduct: boolean;
  readonly willCompleteIngredient: boolean;
  readonly isReservationConflict: boolean;
  readonly medicamentoId: string | null;
  readonly producto: DirectImportProductPayload;
  readonly precioCentavos: number | null;
  readonly precioFraccionCentavos: number | null;
  readonly precioUnidadCentavos: number | null;
  readonly unidadPublicada: boolean;
  readonly unidadesPorEnvase: number;
  readonly unidadesPorFraccion: number | null;
  readonly cantidadFisica: number | null;
  readonly cantidadComprometida: number | null;
  readonly stockTexto: string | null;
  readonly avisos: readonly NonBlockingWarning[];
  readonly incidents: readonly ImportIncident[];
}

export interface DirectImportSummary {
  readonly total: number;
  readonly nuevos: number;
  readonly actualizaran: number;
  readonly sinCambios: number;
  readonly excluidas: number;
  readonly conflictosReserva: number;
  readonly porCompletar: number;
  readonly nuevosEnCatalogo: number;
  readonly filasConAvisos: number;
}

export interface DirectImportPlan {
  readonly filas: readonly DirectImportClassifiedRow[];
  readonly resumen: DirectImportSummary;
  readonly requiereConfirmacionExclusiones: boolean;
  readonly exceedsNewCatalogLimit: boolean;
}

export interface DirectExclusionConfirmation {
  readonly totalExcluidas: number;
  readonly confirmar: boolean;
}

function normalizedHeader(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase('es-PE');
}

function cleanTextCell(raw: string | undefined): string {
  return String(raw ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

function optionalCell(raw: string | undefined): string {
  const cleaned = cleanTextCell(raw);
  if (!cleaned || /^[-—–]+$/.test(cleaned) || /^(?:n\/?a|ningun[ao])$/i.test(cleaned)) return '';
  return cleaned;
}

function parseQuantity(value: string): number | null {
  const cleaned = value.normalize('NFKC').trim();
  if (!/^(?:0|[1-9]\d{0,9})$/.test(cleaned)) return null;
  const result = Number(cleaned);
  return Number.isInteger(result) && result <= 2147483647 ? result : null;
}

function incident(
  line: number,
  field: string,
  column: string,
  code: string,
  title: string,
  cause: string,
  action: string,
  supportCode = `IMP34-${code}`
): ImportIncident {
  return { line, field, column, code, title, cause, action, supportCode };
}

export function normalizeDirectSearchName(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function validateDirectExclusionConfirmation(
  excludedCount: number,
  confirmation?: DirectExclusionConfirmation | null
): boolean {
  if (excludedCount === 0) return true;
  if (!confirmation) return false;
  return confirmation.confirmar === true &&
    Number.isInteger(confirmation.totalExcluidas) &&
    confirmation.totalExcluidas === excludedCount;
}

export function classifyDirectImportRows(
  parsed: ParsedInventoryFile,
  mapping: ImportMapping,
  catalog: readonly DirectCatalogItem[],
  inventoryByMedicationId: ReadonlyMap<string, DirectInventorySnapshot>,
  pharmacyId: string,
  minUnitPriceCents = DEFAULT_MIN_UNIT_PRICE_CENTS
): DirectImportPlan {
  const headers = parsed.headers.map(normalizedHeader);
  if (new Set(headers).size !== headers.length) throw new Error('Encabezados duplicados');

  const required = ['nombre', 'precioReferencial', 'cantidadFisica'] as const;
  const indexes = Object.fromEntries(
    required.map(key => [key, headers.indexOf(normalizedHeader(mapping[key]))])
  ) as Record<(typeof required)[number], number>;
  if (Object.values(indexes).some(idx => idx < 0) || new Set(Object.values(indexes)).size !== required.length) {
    throw new Error('Mapeo incompleto o duplicado');
  }

  const declaredPharmacy = mapping.farmaciaId === undefined
    ? headers.indexOf('farmacia_id')
    : headers.indexOf(normalizedHeader(mapping.farmaciaId));
  if (mapping.farmaciaId !== undefined && declaredPharmacy < 0) {
    throw new Error('Mapeo de farmacia inválido');
  }

  const optionalKeys = [
    'concentracion', 'presentacion', 'clasificacion',
    'codigo', 'laboratorio', 'marca', 'formaFarmaceutica',
    'principioActivo', 'unidadesPorEnvase', 'moneda',
    'unidadesPorFraccion', 'precioFraccion', 'precioUnidad', 'unidadesSueltas',
  ] as const;
  const optIndexes: Record<(typeof optionalKeys)[number], number> = {
    concentracion: -1, presentacion: -1, clasificacion: -1,
    codigo: -1, laboratorio: -1, marca: -1, formaFarmaceutica: -1,
    principioActivo: -1, unidadesPorEnvase: -1, moneda: -1,
    unidadesPorFraccion: -1, precioFraccion: -1, precioUnidad: -1, unidadesSueltas: -1,
  };
  for (const field of optionalKeys) {
    const colName = mapping[field];
    if (colName !== undefined && colName.trim() !== '') {
      const idx = headers.indexOf(normalizedHeader(colName));
      if (idx < 0) throw new Error(`Mapeo de ${field} inválido`);
      optIndexes[field] = idx;
    }
  }

  const catalogByKey = new Map<string, DirectCatalogItem[]>();
  for (const item of catalog) {
    const list = catalogByKey.get(item.key);
    if (list) list.push(item);
    else catalogByKey.set(item.key, [item]);
  }

  const seenIdentity = new Map<string, number>();
  const seenCode = new Map<string, number>();
  const newCatalogKeys = new Set<string>();

  let nuevos = 0;
  let actualizaran = 0;
  let sinCambios = 0;
  let excluidas = 0;
  let conflictosReserva = 0;
  let porCompletarCount = 0;
  let filasConAvisos = 0;

  const filas: DirectImportClassifiedRow[] = parsed.rows.map((row, index) => {
    const line = parsed.sourceLines?.[index] ?? index + 2;
    const incidents: ImportIncident[] = [];
    const reasons: string[] = [];
    let errorCode: string | null = null;

    const rawName = cleanTextCell(row[indexes.nombre]);
    const rawConc = optIndexes.concentracion >= 0 ? optionalCell(row[optIndexes.concentracion]) : '';
    const rawPresCell = optIndexes.presentacion >= 0 ? cleanTextCell(row[optIndexes.presentacion]) : '';
    const rawClas = (optIndexes.clasificacion >= 0 ? optionalCell(row[optIndexes.clasificacion]) : '') || DEFAULT_CLASSIFICATION;
    const rawCode = optIndexes.codigo >= 0 ? optionalCell(row[optIndexes.codigo]) : '';
    const rawLab = optIndexes.laboratorio >= 0 ? optionalCell(row[optIndexes.laboratorio]) : '';
    const rawBrand = optIndexes.marca >= 0 ? optionalCell(row[optIndexes.marca]) : '';
    const rawIngredient = optIndexes.principioActivo >= 0 ? optionalCell(row[optIndexes.principioActivo]) : '';
    const rawUnits = optIndexes.unidadesPorEnvase >= 0 ? optionalCell(row[optIndexes.unidadesPorEnvase]) : '';
    const rawCurrency = optIndexes.moneda >= 0 ? cleanTextCell(row[optIndexes.moneda]) : '';
    const rawFracUnits = optIndexes.unidadesPorFraccion >= 0 ? optionalCell(row[optIndexes.unidadesPorFraccion]) : '';
    const rawFracPrice = optIndexes.precioFraccion >= 0 ? optionalCell(row[optIndexes.precioFraccion]) : '';
    const rawUnitPrice = optIndexes.precioUnidad >= 0 ? optionalCell(row[optIndexes.precioUnidad]) : '';
    const rawLooseUnits = optIndexes.unidadesSueltas >= 0 ? optionalCell(row[optIndexes.unidadesSueltas]) : '';
    const hasFormColumn = optIndexes.formaFarmaceutica >= 0;
    const rawFormCell = hasFormColumn ? cleanTextCell(row[optIndexes.formaFarmaceutica]) : '';

    let resolvedForm: DosageForm | '' = '';
    if (hasFormColumn && optionalCell(rawFormCell) !== '') {
      const parsedForm = normalizeDosageFormInput(rawFormCell);
      if (parsedForm === null) {
        errorCode = 'REFERENCIA_INVALIDA';
        const cause = `Forma farmacéutica no reconocida: «${rawFormCell}»`;
        reasons.push(cause);
        incidents.push(incident(line, 'formaFarmaceutica', mapping.formaFarmaceutica!, 'REFERENCIA_INVALIDA',
          'Forma farmacéutica no reconocida', cause, 'Usa una forma farmacéutica válida o déjala vacía'));
      } else {
        resolvedForm = parsedForm;
      }
    } else {
      const deduced = dosageForm(rawPresCell) ?? dosageForm(`${rawName} ${rawPresCell}`);
      if (deduced) resolvedForm = deduced;
    }

    const rawPres = composePresentation(rawPresCell, resolvedForm, rawUnits);
    const producto: DirectImportProductPayload = {
      nombre: rawName,
      principioActivo: rawIngredient,
      concentracion: rawConc,
      presentacion: rawPres,
      formaFarmaceutica: resolvedForm,
      clasificacion: rawClas,
      laboratorio: rawLab,
      marca: rawBrand,
      ...(rawCode ? { codigo: rawCode } : {}),
    };

    // Validación de celdas no admitidas (p. ej. fórmulas sin valor guardado)
    for (const issue of parsed.cellIssues ?? []) {
      if (issue.line !== line) continue;
      const reqField = required.find(k => indexes[k] === issue.column);
      const optField = optionalKeys.find(k => optIndexes[k] === issue.column);
      const field = reqField ?? optField;
      if (!field) continue;
      const colLabel = reqField ? mapping[reqField] : mapping[optField!]!;
      const code = field === 'precioReferencial' || field === 'precioFraccion' || field === 'precioUnidad'
        ? 'PRECIO_INVALIDO'
        : field === 'cantidadFisica' || field === 'unidadesSueltas' || field === 'unidadesPorFraccion' || field === 'unidadesPorEnvase'
        ? 'CANTIDAD_INVALIDA' : 'REFERENCIA_INVALIDA';
      const cause = `Hoja «${issue.sheet}», celda ${issue.address}: contiene ${issue.kind}`;
      reasons.push(cause);
      incidents.push(incident(line, field, colLabel, code, 'Celda no admitida', cause,
        'Escribe el valor como texto o número y vuelve a subir el archivo'));
      errorCode = code === 'REFERENCIA_INVALIDA' ? 'REFERENCIA_INVALIDA' : 'VALOR_INVALIDO';
    }

    // Validación de identidad de producto
    let key = '';
    if (!errorCode) {
      try {
        key = catalogKey({
          name: rawName,
          concentration: rawConc,
          presentation: rawPres,
          classification: rawClas,
          dosageForm: resolvedForm,
          laboratory: rawLab,
          brand: rawBrand,
        });
      } catch {
        errorCode = 'REFERENCIA_INVALIDA';
        const cause = rawName ? 'Atributos del producto fuera de rango o no válidos' : 'Falta el nombre del producto';
        reasons.push(cause);
        incidents.push(incident(line, 'nombre', mapping.nombre, 'REFERENCIA_INVALIDA',
          'Producto inválido', cause, 'Completa el nombre y atributos válidos del producto'));
      }
    }

    // Duplicados dentro del archivo
    const normalizedCode = rawCode ? rawCode.toLocaleLowerCase('es-PE') : '';
    if (normalizedCode && seenCode.has(normalizedCode)) {
      errorCode = 'FILA_DUPLICADA';
      const cause = `Repite el código «${rawCode}» de la fila ${seenCode.get(normalizedCode)}`;
      reasons.push(cause);
      incidents.push(incident(line, 'codigo', mapping.codigo!, 'FILA_DUPLICADA',
        'Fila duplicada', cause, 'Elimina o unifica la fila repetida'));
    } else if (key && seenIdentity.has(key)) {
      errorCode = 'FILA_DUPLICADA';
      const cause = `Repite el mismo producto de la fila ${seenIdentity.get(key)}`;
      reasons.push(cause);
      incidents.push(incident(line, 'nombre', mapping.nombre, 'FILA_DUPLICADA',
        'Fila duplicada', cause, 'Elimina o unifica la fila repetida'));
    }
    if (normalizedCode && !seenCode.has(normalizedCode)) seenCode.set(normalizedCode, line);
    if (key && !seenIdentity.has(key)) seenIdentity.set(key, line);

    // Validación de precio envase, stock envases, columnas fraccionadas opcionales, moneda y farmacia declarada
    const price = parsePriceCents(row[indexes.precioReferencial] ?? '');
    const physicalEnvases = parseQuantity(row[indexes.cantidadFisica] ?? '');
    if (price === null) {
      const empty = !(row[indexes.precioReferencial] ?? '').trim();
      const code = empty ? 'PRECIO_REQUERIDO' : 'PRECIO_INVALIDO';
      const cause = empty ? 'Falta el precio' : 'Precio con formato o rango inválido';
      reasons.push(cause);
      incidents.push(incident(line, 'precioReferencial', mapping.precioReferencial, code,
        empty ? 'Falta el precio' : 'Precio inválido', cause, 'Ingresa un precio válido en soles'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }
    if (physicalEnvases === null) {
      const empty = !(row[indexes.cantidadFisica] ?? '').trim();
      const code = empty ? 'CANTIDAD_REQUERIDA' : 'CANTIDAD_INVALIDA';
      const cause = empty ? 'Falta el stock' : 'Stock con formato o rango inválido';
      reasons.push(cause);
      incidents.push(incident(line, 'cantidadFisica', mapping.cantidadFisica, code,
        empty ? 'Falta la cantidad' : 'Cantidad inválida', cause, 'Ingresa un entero mayor o igual a 0'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }

    const explicitPackUnits = rawUnits ? parseQuantity(rawUnits) : null;
    if (rawUnits && (explicitPackUnits === null || explicitPackUnits < 1 || explicitPackUnits > MAX_PACK_UNITS)) {
      const cause = `Unidades por envase inválidas: «${rawUnits}»`;
      reasons.push(cause);
      incidents.push(incident(line, 'unidadesPorEnvase', mapping.unidadesPorEnvase!, 'CANTIDAD_INVALIDA',
        'Unidades por envase inválidas', cause, 'Ingresa un entero entre 1 y 100000'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }
    const parsedFracUnits = rawFracUnits ? parseQuantity(rawFracUnits) : null;
    if (rawFracUnits && (parsedFracUnits === null || parsedFracUnits > MAX_PACK_UNITS)) {
      const cause = `Unidades por fracción inválidas: «${rawFracUnits}»`;
      reasons.push(cause);
      incidents.push(incident(line, 'unidadesPorFraccion', mapping.unidadesPorFraccion!, 'CANTIDAD_INVALIDA',
        'Unidades por fracción inválidas', cause, 'Ingresa un entero entre 2 y 100000 o déjalo vacío'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }
    const parsedFracPrice = rawFracPrice ? parsePriceCents(rawFracPrice) : null;
    if (rawFracPrice && parsedFracPrice === null) {
      const cause = `Precio de fracción inválido: «${rawFracPrice}»`;
      reasons.push(cause);
      incidents.push(incident(line, 'precioFraccion', mapping.precioFraccion!, 'PRECIO_INVALIDO',
        'Precio de fracción inválido', cause, 'Ingresa un precio válido en soles o déjalo vacío'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }
    const parsedUnitPrice = rawUnitPrice ? parsePriceCents(rawUnitPrice) : null;
    if (rawUnitPrice && parsedUnitPrice === null) {
      const cause = `Precio por unidad inválido: «${rawUnitPrice}»`;
      reasons.push(cause);
      incidents.push(incident(line, 'precioUnidad', mapping.precioUnidad!, 'PRECIO_INVALIDO',
        'Precio por unidad inválido', cause, 'Ingresa un precio válido en soles o déjalo vacío'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }
    const parsedLoose = rawLooseUnits ? parseQuantity(rawLooseUnits) : null;
    if (rawLooseUnits && parsedLoose === null) {
      const cause = `Unidades sueltas en stock inválidas: «${rawLooseUnits}»`;
      reasons.push(cause);
      incidents.push(incident(line, 'unidadesSueltas', mapping.unidadesSueltas!, 'CANTIDAD_INVALIDA',
        'Unidades sueltas inválidas', cause, 'Ingresa un entero mayor o igual a 0 o déjalo vacío'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }

    if (optIndexes.moneda >= 0 && normalizeCurrency(rawCurrency) === 'INVALID') {
      const cause = `Moneda no admitida: «${rawCurrency}» (solo se acepta PEN / S/)`;
      reasons.push(cause);
      incidents.push(incident(line, 'moneda', mapping.moneda!, 'PRECIO_INVALIDO',
        'Moneda no admitida', cause, 'Convierte los precios a soles (PEN)', 'IMP34-MONEDA_NO_ADMITIDA'));
      errorCode = errorCode ?? 'VALOR_INVALIDO';
    }
    if (declaredPharmacy >= 0 && cleanTextCell(row[declaredPharmacy]) !== pharmacyId) {
      const cause = 'La fila declara una farmacia distinta a la seleccionada';
      reasons.push(cause);
      incidents.push(incident(line, 'farmaciaId', mapping.farmaciaId ?? 'farmacia_id', 'FARMACIA_AJENA',
        'Farmacia distinta', cause, 'Usa únicamente filas de tu farmacia'));
      errorCode = 'FARMACIA_AJENA';
    }

    if (rawIngredient.length > 160) {
      const cause = 'El principio activo excede los 160 caracteres';
      reasons.push(cause);
      incidents.push(incident(line, 'principioActivo', mapping.principioActivo ?? mapping.nombre, 'REFERENCIA_INVALIDA',
        'Principio activo inválido', cause, 'Acorta el principio activo a 160 caracteres o menos'));
      errorCode = errorCode ?? 'REFERENCIA_INVALIDA';
    }

    let evaluated = {
      unidadesPorEnvase: 1,
      unidadesPorFraccion: null as number | null,
      precioFraccionCentavos: null as number | null,
      precioUnidadCentavos: null as number | null,
      unidadPublicada: false,
      cantidadFisicaBase: physicalEnvases as number | null,
      stockTexto: null as string | null,
      avisos: [] as readonly NonBlockingWarning[],
    };
    if (!errorCode && price !== null && physicalEnvases !== null) {
      evaluated = evaluateFractionalSaleConfig({
        forma: resolvedForm,
        presentacion: rawPres,
        envasePriceCents: price,
        explicitPackUnits,
        fractionUnits: parsedFracUnits,
        fractionPriceCents: parsedFracPrice,
        unitPriceCents: parsedUnitPrice,
        stockEnvases: physicalEnvases,
        looseUnits: parsedLoose,
        minUnitPriceCents,
      });
      if (evaluated.cantidadFisicaBase === null) {
        const cause = 'El stock convertido a unidades base excede el límite entero permitido';
        reasons.push(cause);
        incidents.push(incident(line, 'cantidadFisica', mapping.cantidadFisica, 'CANTIDAD_INVALIDA',
          'Stock fuera de rango', cause, 'Reduce el stock o verifica las unidades por envase'));
        errorCode = 'VALOR_INVALIDO';
      }
    }

    const physical = evaluated.cantidadFisicaBase;
    const baseRow = {
      precioCentavos: price,
      precioFraccionCentavos: evaluated.precioFraccionCentavos,
      precioUnidadCentavos: evaluated.precioUnidadCentavos,
      unidadPublicada: evaluated.unidadPublicada,
      unidadesPorEnvase: evaluated.unidadesPorEnvase,
      unidadesPorFraccion: evaluated.unidadesPorFraccion,
      cantidadFisica: physical,
      stockTexto: evaluated.stockTexto,
      avisos: evaluated.avisos,
    };

    if (errorCode) {
      excluidas += 1;
      return {
        fila: line,
        estado: 'EXCLUIDA',
        motivoExclusion: reasons[0] ?? 'Fila inválida',
        errorCode,
        porCompletar: false,
        isNewCatalogProduct: false,
        willCompleteIngredient: false,
        isReservationConflict: false,
        medicamentoId: null,
        producto,
        ...baseRow,
        cantidadComprometida: null,
        incidents,
      };
    }

    // Conciliación contra catálogo (incluyendo productos desactivados)
    const matches = catalogByKey.get(key) ?? [];
    const inactiveMatch = matches.find(m => m.state === 'INACTIVO');
    const activeMatches = matches.filter(m => m.state === 'ACTIVO');

    if (inactiveMatch && activeMatches.length === 0) {
      excluidas += 1;
      const cause = 'Producto desactivado por administración (no se reactiva al reimportar)';
      incidents.push(incident(line, 'nombre', mapping.nombre, 'PRODUCTO_DESACTIVADO',
        'Producto desactivado', cause, 'Este producto fue desactivado por administración y se excluirá'));
      return {
        fila: line,
        estado: 'EXCLUIDA',
        motivoExclusion: cause,
        errorCode: 'PRODUCTO_DESACTIVADO',
        porCompletar: false,
        isNewCatalogProduct: false,
        willCompleteIngredient: false,
        isReservationConflict: false,
        medicamentoId: inactiveMatch.id,
        producto,
        ...baseRow,
        cantidadComprometida: null,
        incidents,
      };
    }

    if (activeMatches.length > 1) {
      excluidas += 1;
      const cause = 'Hay más de una coincidencia exacta en el catálogo';
      incidents.push(incident(line, 'nombre', mapping.nombre, 'REFERENCIA_AMBIGUA',
        'Referencia ambigua', cause, 'Corrige los atributos para identificar un único producto'));
      return {
        fila: line,
        estado: 'EXCLUIDA',
        motivoExclusion: cause,
        errorCode: 'REFERENCIA_AMBIGUA',
        porCompletar: false,
        isNewCatalogProduct: false,
        willCompleteIngredient: false,
        isReservationConflict: false,
        medicamentoId: null,
        producto,
        ...baseRow,
        cantidadComprometida: null,
        incidents,
      };
    }

    const hasValidIngredient = rawIngredient.length >= 2;
    if (activeMatches.length === 1) {
      const existing = activeMatches[0];
      const inv = inventoryByMedicationId.get(existing.id);
      const willComplete = existing.principioActivo === null && hasValidIngredient;
      const incomplete = existing.principioActivo === null && !hasValidIngredient;

      if (inv) {
        if (physical! < inv.committedQuantity) {
          excluidas += 1;
          conflictosReserva += 1;
          const fileStockLabel = formatBaseStock(physical!, evaluated.unidadesPorEnvase, resolvedForm);
          const committedLabel = formatBaseStock(inv.committedQuantity, inv.unidadesPorEnvase ?? evaluated.unidadesPorEnvase, resolvedForm);
          const cause = `Stock del archivo (${fileStockLabel}) menor al reservado (${committedLabel}); esta fila no se modificará`;
          incidents.push(incident(line, 'cantidadFisica', mapping.cantidadFisica, 'CONFLICTO_RESERVA',
            'Conflicto con reservas activas', cause, 'Ajusta el stock por encima de lo reservado o atiende las reservas primero'));
          return {
            fila: line,
            estado: 'EXCLUIDA',
            motivoExclusion: cause,
            errorCode: 'CONFLICTO_RESERVA',
            porCompletar: incomplete,
            isNewCatalogProduct: false,
            willCompleteIngredient: false,
            isReservationConflict: true,
            medicamentoId: existing.id,
            producto,
            ...baseRow,
            cantidadComprometida: inv.committedQuantity,
            incidents,
          };
        }

        if (evaluated.avisos.length > 0) filasConAvisos += 1;
        if (incomplete) porCompletarCount += 1;
        const unchanged =
          inv.priceCents === price &&
          inv.physicalQuantity === physical &&
          (inv.unidadesPorEnvase ?? 1) === evaluated.unidadesPorEnvase &&
          (inv.unidadesPorFraccion ?? null) === evaluated.unidadesPorFraccion &&
          (inv.precioFraccionCentavos ?? null) === evaluated.precioFraccionCentavos &&
          (inv.precioUnidadCentavos ?? null) === evaluated.precioUnidadCentavos;

        if (unchanged) {
          sinCambios += 1;
          return {
            fila: line,
            estado: 'SIN_CAMBIOS',
            motivoExclusion: null,
            errorCode: null,
            porCompletar: incomplete,
            isNewCatalogProduct: false,
            willCompleteIngredient: willComplete,
            isReservationConflict: false,
            medicamentoId: existing.id,
            producto,
            ...baseRow,
            cantidadComprometida: inv.committedQuantity,
            incidents,
          };
        }

        actualizaran += 1;
        return {
          fila: line,
          estado: 'SE_ACTUALIZARA',
          motivoExclusion: null,
          errorCode: null,
          porCompletar: incomplete,
          isNewCatalogProduct: false,
          willCompleteIngredient: willComplete,
          isReservationConflict: false,
          medicamentoId: existing.id,
          producto,
          ...baseRow,
          cantidadComprometida: inv.committedQuantity,
          incidents,
        };
      }

      // Existe en catálogo pero es nuevo en el inventario de esta farmacia
      if (evaluated.avisos.length > 0) filasConAvisos += 1;
      if (incomplete) porCompletarCount += 1;
      nuevos += 1;
      return {
        fila: line,
        estado: 'NUEVO',
        motivoExclusion: null,
        errorCode: null,
        porCompletar: incomplete,
        isNewCatalogProduct: false,
        willCompleteIngredient: willComplete,
        isReservationConflict: false,
        medicamentoId: existing.id,
        producto,
        ...baseRow,
        cantidadComprometida: 0,
        incidents,
      };
    }

    // Producto nuevo en el catálogo y en el inventario
    newCatalogKeys.add(key);
    const incomplete = !hasValidIngredient;
    if (evaluated.avisos.length > 0) filasConAvisos += 1;
    if (incomplete) porCompletarCount += 1;
    nuevos += 1;
    return {
      fila: line,
      estado: 'NUEVO',
      motivoExclusion: null,
      errorCode: null,
      porCompletar: incomplete,
      isNewCatalogProduct: true,
      willCompleteIngredient: false,
      isReservationConflict: false,
      medicamentoId: null,
      producto,
      ...baseRow,
      cantidadComprometida: 0,
      incidents,
    };
  });

  const nuevosEnCatalogo = newCatalogKeys.size;
  return {
    filas,
    resumen: {
      total: filas.length,
      nuevos,
      actualizaran,
      sinCambios,
      excluidas,
      conflictosReserva,
      porCompletar: porCompletarCount,
      nuevosEnCatalogo,
      filasConAvisos,
    },
    requiereConfirmacionExclusiones: excluidas > 0,
    exceedsNewCatalogLimit: nuevosEnCatalogo > MAX_DIRECT_IMPORT_NEW_PRODUCTS,
  };
}
