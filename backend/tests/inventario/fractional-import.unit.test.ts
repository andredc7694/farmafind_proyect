import { describe, expect, it } from 'vitest';
import { detectColumns } from '../../src/modules/inventario/domain/column-detector.js';
import { buildSafeColumnAdvisorInput } from '../../src/modules/inventario/domain/column-advisor.js';
import { classifyDirectImportRows } from '../../src/modules/inventario/domain/direct-import.js';
import { reconcileImportRows } from '../../src/modules/inventario/domain/importacion.js';
import { createMedicationReference } from '../../src/modules/medicamentos/contracts/reference.js';

const PHARMACY_ID = '11111111-1111-4111-8111-111111111111';

describe('Spec 036 — Importación fraccionada (detector, consejero, directa y conciliación)', () => {
  describe('T006: Detector de sinónimos y compatibilidad FAR001', () => {
    it('mantiene compatibilidad FAR001: "Precio unitario" mapea a precioReferencial si no hay columna de envase', () => {
      const result = detectColumns(
        ['Codigo', 'Nombre', 'Concentracion', 'Presentacion', 'Precio unitario', 'Stock'],
        [
          ['P001', 'Paracetamol', '500 mg', 'tableta x 100', '25.00', '10'],
          ['P002', 'Ibuprofeno', '400 mg', 'tableta x 50', '18.50', '6'],
        ],
      );
      expect(result.mapping.nombre).toBe('Nombre');
      expect(result.mapping.precioReferencial).toBe('Precio unitario');
      expect(result.mapping.cantidadFisica).toBe('Stock');
      expect(result.mapping.precioUnidad).toBeUndefined();
      expect(result.mapping.precioFraccion).toBeUndefined();
      expect(result.missing).toEqual([]);
    });

    it('detecta las 4 columnas nuevas exactas junto a Precio caja y Stock', () => {
      const result = detectColumns(
        [
          'Nombre', 'Presentacion', 'Forma', 'Precio caja', 'Stock',
          'Unidades por fracción', 'Precio fracción', 'Precio unidad', 'Unidades sueltas en stock',
        ],
        [
          ['Amoxicilina', 'cápsula x 100', 'cápsula', '85.00', '12', '10', '10.00', '2.50', '7'],
        ],
      );
      expect(result.mapping.precioReferencial).toBe('Precio caja');
      expect(result.mapping.unidadesPorFraccion).toBe('Unidades por fracción');
      expect(result.mapping.precioFraccion).toBe('Precio fracción');
      expect(result.mapping.precioUnidad).toBe('Precio unidad');
      expect(result.mapping.unidadesSueltas).toBe('Unidades sueltas en stock');
    });

    it('reconoce sinónimos coloquiales peruanos (precio blíster, tableta suelta, unidades x blister, stock suelto)', () => {
      const result = detectColumns(
        [
          'Producto', 'Precio envase', 'Cantidad',
          'Unidades por blister', 'Precio blister', 'Tableta suelta', 'Tabletas sueltas',
        ],
        [
          ['Paracetamol 500 mg', '30.00', '5', '10', '4.00', '2.50', '3'],
        ],
      );
      expect(result.mapping.precioReferencial).toBe('Precio envase');
      expect(result.mapping.unidadesPorFraccion).toBe('Unidades por blister');
      expect(result.mapping.precioFraccion).toBe('Precio blister');
      expect(result.mapping.precioUnidad).toBe('Tableta suelta');
      expect(result.mapping.unidadesSueltas).toBe('Tabletas sueltas');
    });

    it('reconoce sinónimos de tira y precio x unidad', () => {
      const result = detectColumns(
        ['Medicamento', 'PVP', 'Existencia', 'Unidades x tira', 'Precio tira', 'Precio x unidad', 'Stock suelto'],
        [['Glicerina supositorio', '40.00', '4', '6', '12.00', '2.50', '2']],
      );
      expect(result.mapping.unidadesPorFraccion).toBe('Unidades x tira');
      expect(result.mapping.precioFraccion).toBe('Precio tira');
      expect(result.mapping.precioUnidad).toBe('Precio x unidad');
      expect(result.mapping.unidadesSueltas).toBe('Stock suelto');
    });
  });

  describe('T007: Privacidad del consejero (solo encabezado para columnas fraccionadas)', () => {
    it('omite muestras (0 celdas) para columnas de blíster, tira, fracción y unidades sueltas', () => {
      const input = buildSafeColumnAdvisorInput(
        ['Producto', 'Precio blíster', 'Precio tira', 'Unidades por fracción', 'Tableta suelta', 'Unidades sueltas en stock'],
        [['Paracetamol', '12.50', '9.00', '10', '2.50', '7']],
        ['precioReferencial'],
      );
      const byHeader = Object.fromEntries(input.columns.map(c => [c.header, c.samples]));
      expect(byHeader['Producto']).toEqual(['Paracetamol']);
      expect(byHeader['Precio blíster']).toEqual([]);
      expect(byHeader['Precio tira']).toEqual([]);
      expect(byHeader['Unidades por fracción']).toEqual([]);
      expect(byHeader['Tableta suelta']).toEqual([]);
      expect(byHeader['Unidades sueltas en stock']).toEqual([]);
    });
  });

  describe('T008: Importación directa en unidades base y avisos no bloqueantes', () => {
    const baseMapping = {
      nombre: 'Nombre',
      concentracion: 'Concentracion',
      presentacion: 'Presentacion',
      formaFarmaceutica: 'Forma',
      precioReferencial: 'Precio',
      cantidadFisica: 'Stock',
      unidadesPorFraccion: 'Unidades por fracción',
      precioFraccion: 'Precio fracción',
      precioUnidad: 'Precio unidad',
      unidadesSueltas: 'Unidades sueltas en stock',
    } as const;

    it('convierte 23 cajas x 100 + 7 sueltas a 2307 unidades base y formatea "23 cajas + 7 tabletas"', () => {
      const plan = classifyDirectImportRows(
        {
          headers: Object.values(baseMapping),
          rows: [['Paracetamol', '500 mg', 'tableta x 100', 'tableta', '80.00', '23', '10', '10.00', '2.50', '7']],
        },
        baseMapping,
        [],
        new Map(),
        PHARMACY_ID,
      );
      expect(plan.resumen.nuevos).toBe(1);
      expect(plan.resumen.excluidas).toBe(0);
      expect(plan.resumen.filasConAvisos).toBe(0);
      const row = plan.filas[0];
      expect(row.unidadesPorEnvase).toBe(100);
      expect(row.unidadesPorFraccion).toBe(10);
      expect(row.precioFraccionCentavos).toBe(1000);
      expect(row.precioUnidadCentavos).toBe(250);
      expect(row.unidadPublicada).toBe(true);
      expect(row.cantidadFisica).toBe(2307);
      expect(row.stockTexto).toBe('23 cajas + 7 tabletas');
      expect(row.avisos).toEqual([]);
    });

    it('emite PRECIO_UNIDAD_BAJO_MINIMO sin bloquear la fila y preserva precio privado (D-04 = A)', () => {
      const plan = classifyDirectImportRows(
        {
          headers: Object.values(baseMapping),
          rows: [['Paracetamol', '500 mg', 'tableta x 100', 'tableta', '80.00', '5', '10', '10.00', '1.50', '0']],
        },
        baseMapping,
        [],
        new Map(),
        PHARMACY_ID,
        250,
      );
      const row = plan.filas[0];
      expect(row.estado).toBe('NUEVO');
      expect(row.precioUnidadCentavos).toBe(150);
      expect(row.unidadPublicada).toBe(false);
      expect(row.avisos.map(a => a.codigo)).toContain('PRECIO_UNIDAD_BAJO_MINIMO');
      expect(plan.resumen.filasConAvisos).toBe(1);

      // Si la farmacia bajó su mínimo a S/ 1.00, sí publica la unidad sin aviso de mínimo.
      const customMinPlan = classifyDirectImportRows(
        {
          headers: Object.values(baseMapping),
          rows: [['Paracetamol', '500 mg', 'tableta x 100', 'tableta', '80.00', '5', '10', '10.00', '1.50', '0']],
        },
        baseMapping,
        [],
        new Map(),
        PHARMACY_ID,
        100,
      );
      expect(customMinPlan.filas[0].unidadPublicada).toBe(true);
      expect(customMinPlan.filas[0].avisos.map(a => a.codigo)).not.toContain('PRECIO_UNIDAD_BAJO_MINIMO');
    });

    it('emite todos los avisos no bloqueantes (fracción > unidad, envase > fracción, fracción >= envase D-02, forma líquida y fracción incompleta)', () => {
      const plan = classifyDirectImportRows(
        {
          headers: Object.values(baseMapping),
          rows: [
            // 1) Fracción más cara por unidad que suelta (S/ 30 / 10 = 3.00 > S/ 2.50)
            ['ProdA', '500 mg', 'tableta x 100', 'tableta', '200.00', '2', '10', '30.00', '2.50', '0'],
            // 2) Envase más caro por unidad que fracción (S/ 150 / 100 = 1.50 > S/ 10 / 10 = 1.00)
            ['ProdB', '500 mg', 'tableta x 100', 'tableta', '150.00', '2', '10', '10.00', '', '0'],
            // 3) Fracción con unidades >= envase (D-02 = A: se ignora fracción con aviso)
            ['ProdC', '500 mg', 'tableta x 10', 'tableta', '15.00', '2', '10', '15.00', '', '0'],
            // 4) Forma líquida (jarabe) con precio de fracción y unidad (se ignoran con aviso)
            ['ProdD', '120 mg/5 mL', 'frasco x 120 ml', 'jarabe', '22.00', '4', '10', '5.00', '2.00', '0'],
            // 5) Fracción incompleta (precio fracción sin unidades por fracción)
            ['ProdE', '500 mg', 'tableta x 100', 'tableta', '60.00', '3', '', '8.00', '', '0'],
          ],
        },
        baseMapping,
        [],
        new Map(),
        PHARMACY_ID,
      );
      expect(plan.resumen.nuevos).toBe(5);
      expect(plan.resumen.excluidas).toBe(0);
      expect(plan.resumen.filasConAvisos).toBe(5);

      expect(plan.filas[0].avisos.map(a => a.codigo)).toContain('FRACCION_MAS_CARA_QUE_UNIDAD');
      expect(plan.filas[1].avisos.map(a => a.codigo)).toContain('ENVASE_MAS_CARO_QUE_FRACCION');
      expect(plan.filas[2].avisos.map(a => a.codigo)).toContain('FRACCION_UNIDADES_INVALIDAS');
      expect(plan.filas[2].unidadesPorFraccion).toBeNull();
      expect(plan.filas[2].precioFraccionCentavos).toBeNull();
      expect(plan.filas[3].avisos.map(a => a.codigo)).toContain('NIVEL_NO_APLICA_FORMA');
      expect(plan.filas[3].unidadesPorEnvase).toBe(1);
      expect(plan.filas[3].precioFraccionCentavos).toBeNull();
      expect(plan.filas[3].precioUnidadCentavos).toBeNull();
      expect(plan.filas[3].cantidadFisica).toBe(4);
      expect(plan.filas[4].avisos.map(a => a.codigo)).toContain('FRACCION_INCOMPLETA');
      expect(plan.filas[4].precioFraccionCentavos).toBeNull();
    });

    it('detecta CONFLICTO_RESERVA en unidades base', () => {
      const medId = '22222222-2222-4222-8222-222222222222';
      const ref = createMedicationReference({
        name: 'Paracetamol', concentration: '500 mg', presentation: 'tableta x 100',
        classification: 'No especificada', dosageForm: 'tableta', laboratory: '', brand: '',
      });
      const plan = classifyDirectImportRows(
        {
          headers: ['Nombre', 'Concentracion', 'Presentacion', 'Forma', 'Precio', 'Stock'],
          rows: [['Paracetamol', '500 mg', 'tableta x 100', 'tableta', '80.00', '1']],
        },
        {
          nombre: 'Nombre', concentracion: 'Concentracion', presentacion: 'Presentacion',
          formaFarmaceutica: 'Forma', precioReferencial: 'Precio', cantidadFisica: 'Stock',
        },
        [{ id: medId, key: ref.key, state: 'ACTIVO', principioActivo: 'Paracetamol' }],
        new Map([[medId, {
          medicationId: medId, priceCents: 8000, physicalQuantity: 500, committedQuantity: 200,
          unidadesPorEnvase: 100, unidadesPorFraccion: null, precioFraccionCentavos: null, precioUnidadCentavos: null,
        }]]),
        PHARMACY_ID,
      );
      expect(plan.resumen.conflictosReserva).toBe(1);
      expect(plan.filas[0].estado).toBe('EXCLUIDA');
      expect(plan.filas[0].errorCode).toBe('CONFLICTO_RESERVA');
      expect(plan.filas[0].motivoExclusion).toContain('1 caja');
      expect(plan.filas[0].motivoExclusion).toContain('2 cajas');
      expect(plan.filas[0].cantidadFisica).toBe(100);
      expect(plan.filas[0].cantidadComprometida).toBe(200);
    });
  });

  describe('T009b: Importación por conciliación (F02.1/F02.2) en unidades base', () => {
    it('convierte Stock (envases) + unidadesSueltas a unidades base sin bloquear avisos', () => {
      const ref = {
        ...createMedicationReference({
          name: 'Amoxicilina', concentration: '500 mg', presentation: 'cápsula x 100',
          classification: 'Venta con receta médica', dosageForm: 'capsula', laboratory: 'Genfar', brand: '',
        }),
        id: '33333333-3333-4333-8333-333333333333',
      };
      const rows = reconcileImportRows(
        {
          headers: [
            'Nombre', 'Concentracion', 'Presentacion', 'Clasificacion', 'Forma', 'Laboratorio',
            'Precio', 'Stock', 'Unidades por fracción', 'Precio fracción', 'Precio unidad', 'Unidades sueltas',
          ],
          rows: [[
            'Amoxicilina', '500 mg', 'cápsula x 100', 'Venta con receta médica', 'capsula', 'Genfar',
            '90.00', '2', '10', '10.00', '1.80', '5',
          ]],
        },
        {
          nombre: 'Nombre', concentracion: 'Concentracion', presentacion: 'Presentacion',
          clasificacion: 'Clasificacion', formaFarmaceutica: 'Forma', laboratorio: 'Laboratorio',
          precioReferencial: 'Precio', cantidadFisica: 'Stock',
          unidadesPorFraccion: 'Unidades por fracción', precioFraccion: 'Precio fracción',
          precioUnidad: 'Precio unidad', unidadesSueltas: 'Unidades sueltas',
        },
        [ref],
        PHARMACY_ID,
        250,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].errorCode).toBeNull();
      expect(rows[0].medicationId).toBe(ref.id);
      expect(rows[0].unidadesPorEnvase).toBe(100);
      expect(rows[0].physicalQuantity).toBe(205);
      expect(rows[0].stockTexto).toBe('2 cajas + 5 cápsulas');
      expect(rows[0].unidadPublicada).toBe(false);
      expect(rows[0].avisos?.map(a => a.codigo)).toContain('PRECIO_UNIDAD_BAJO_MINIMO');
    });
  });
});
