import { describe, expect, it, vi } from 'vitest';
import { InspectImport } from '../../src/modules/inventario/application/inspect-import.js';
import {
  DEFAULT_CLASSIFICATION, composePresentation, normalizeCurrency, parsePriceCents,
  reconcileImportRows, suggestImportMapping, type ImportMapping,
} from '../../src/modules/inventario/domain/importacion.js';
import { inspectInventoryFile, selectInventoryFile } from '../../src/modules/inventario/infrastructure/file-parser.js';
import { buildSyntheticFar001Xlsx } from './helpers/synthetic-far001.js';

const files = { inspect: inspectInventoryFile, select: selectInventoryFile };
const inspector = new InspectImport({ authorize: vi.fn().mockResolvedValue(undefined) }, files);

describe('Spec 034a (US2): detección inteligente, 3 obligatorios y limpieza automática', () => {
  it('detecta automáticamente FAR001 sintético: Principio activo->nombre, Stock gana a Unidades, Precio envase, Moneda metadato y 0 duplicados en 1000 filas', async () => {
    const bytes = buildSyntheticFar001Xlsx({ rowCount: 1000 });
    const result = await inspector.run('sesion', 'alfa', bytes, 'FAR001_sintetico.xlsx');

    expect(result.candidatos).toHaveLength(1);
    const cand = result.candidatos[0];
    expect(cand.sheet).toBe('Medicamentos');
    expect(cand.headerRow).toBe(1);
    expect(cand.preguntas).toEqual([]);
    expect(cand.origenDeteccion).toBe('DETERMINISTA');
    expect(cand.mapping).toEqual({
      nombre: 'Principio activo',
      principioActivo: 'Principio activo',
      concentracion: 'Concentración',
      formaFarmaceutica: 'Forma farmacéutica',
      unidadesPorEnvase: 'Unidades por envase',
      precioReferencial: 'Precio envase (PEN)',
      cantidadFisica: 'Stock simulado',
      codigo: 'Código producto',
      moneda: 'Moneda',
    });
    // Farmacia y Código farmacia no se confunden con datos de producto.
    expect(Object.values(cand.mapping)).not.toContain('Farmacia');
    expect(Object.values(cand.mapping)).not.toContain('Código farmacia');
    expect(result.hojasIgnoradas).toEqual(['Información']);

    // Al conciliar las 1000 filas, Unidades por envase compone la presentación (D-03) -> 0 falsos duplicados.
    const inspected = await inspectInventoryFile(bytes, 'FAR001_sintetico.xlsx');
    const parsed = await selectInventoryFile(bytes, 'FAR001_sintetico.xlsx', inspected, { sheet: 'Medicamentos', headerRow: 1 });
    const rows = reconcileImportRows(parsed, cand.mapping as ImportMapping, [], 'alfa');
    expect(rows).toHaveLength(1000);
    expect(rows.filter(r => r.errorCode === 'FILA_DUPLICADA')).toHaveLength(0);
    expect(rows.filter(r => r.errorCode === 'VALOR_INVALIDO')).toHaveLength(0);
    expect(rows[0].producto).toMatchObject({
      nombre: 'Principio Ficticio 001',
      principioActivo: 'Principio Ficticio 001',
      clasificacion: DEFAULT_CLASSIFICATION,
      presentacion: 'tableta x 10',
    });
  });

  it('solo exige nombre, precio y stock; limpia precios variados, redondea a 2 decimales y asigna «No especificada»', () => {
    const headers = ['Producto', 'Precio', 'Stock'];
    const rows = [
      ['  PARACETAMOL  500MG  ', 'S/ 10,50', '25'],
      ['Ibuprofeno', '10.5 PEN', '10'],
      ['Amoxicilina', 'PEN 12.346', '5'],
      ['Loratadina', '1,250.554', '0'],
    ];
    const detected = suggestImportMapping(headers, rows);
    expect(detected.missing).toEqual([]);
    expect(detected.ambiguous).toEqual([]);
    expect(detected.mapping).toEqual({
      nombre: 'Producto',
      precioReferencial: 'Precio',
      cantidadFisica: 'Stock',
    });

    const reconciled = reconcileImportRows({ headers, rows }, detected.mapping as ImportMapping, [], 'alfa');
    expect(reconciled.map(r => r.priceCents)).toEqual([1050, 1050, 1235, 125055]);
    expect(reconciled.map(r => r.physicalQuantity)).toEqual([25, 10, 5, 0]);
    expect(reconciled[0].producto?.nombre).toBe('PARACETAMOL 500MG');
    // Nunca inventa si requiere receta: clasificacion queda «No especificada».
    expect(reconciled.every(r => r.producto?.clasificacion === 'No especificada')).toBe(true);
  });

  it('rechaza monedas distintas a PEN en columna Moneda y limpia helper de precios y presentación', () => {
    expect(parsePriceCents('S/ 10,50')).toBe(1050);
    expect(parsePriceCents('10.5 PEN')).toBe(1050);
    expect(parsePriceCents('S/. 8.999')).toBe(900);
    expect(parsePriceCents('-3.00')).toBeNull();
    expect(normalizeCurrency('PEN')).toBe('PEN');
    expect(normalizeCurrency('S/')).toBe('PEN');
    expect(normalizeCurrency('USD')).toBe('INVALID');
    expect(composePresentation('', 'tableta', '30')).toBe('tableta x 30');
    expect(composePresentation('', '', '12')).toBe('envase x 12');

    const rows = reconcileImportRows(
      {
        headers: ['Producto', 'Precio', 'Stock', 'Moneda'],
        rows: [
          ['Producto A', '15.00', '4', 'PEN'],
          ['Producto B', '15.00', '4', 'USD'],
        ],
      },
      { nombre: 'Producto', precioReferencial: 'Precio', cantidadFisica: 'Stock', moneda: 'Moneda' },
      [],
      'alfa',
    );
    expect(rows[0].incidents?.some(i => i.supportCode === 'IMP34-MONEDA_NO_ADMITIDA')).toBe(false);
    expect(rows[1].errorCode).toBe('VALOR_INVALIDO');
    expect(rows[1].incidents?.some(i => i.supportCode === 'IMP34-MONEDA_NO_ADMITIDA')).toBe(true);
  });
});
