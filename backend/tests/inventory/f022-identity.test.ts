import { describe, expect, it } from 'vitest';
import { catalogKey, createMedicationReference } from '../../src/modules/medicamentos/contracts/reference.js';
import { DOSAGE_FORMS, dosageForm, normalizeDosageFormInput } from '../../src/modules/medicamentos/contracts/dosage-form.js';
import { dosageForm as assistantDosageForm, DOSAGE_FORMS as ASSISTANT_FORMS } from '../../src/modules/asistente-ia/domain/dosage-form.js';
import { formatDisplayTitle, formatDosageFormLabel } from '../../src/modules/medicamentos/contracts/display.js';
import { reconcileImportRows, suggestImportMapping, type ImportMapping } from '../../src/modules/inventario/domain/importacion.js';

describe('F02.2 · identidad del producto, forma farmacéutica y detector (T008–T010)', () => {
  it('T008 · asistente importa la misma lista cerrada y D-13 A reconoce vial/viales como inyectable', () => {
    expect(ASSISTANT_FORMS).toBe(DOSAGE_FORMS);
    expect(DOSAGE_FORMS).toHaveLength(16);
    expect(dosageForm('Vial 1 g')).toBe('inyectable');
    expect(dosageForm('Caja x 5 viales')).toBe('inyectable');
    expect(assistantDosageForm('Vial')).toBe('inyectable');
    expect(normalizeDosageFormInput('Vial')).toBe('inyectable');
    expect(normalizeDosageFormInput('Cápsula')).toBe('capsula');
    expect(normalizeDosageFormInput('Ungüento')).toBe('unguento');
    expect(normalizeDosageFormInput('—')).toBe('');
    expect(normalizeDosageFormInput('pastilla')).toBeNull();
    expect(normalizeDosageFormInput('tableta y jarabe')).toBeNull();
  });

  it('D-14 A · mayúscula inicial solo al mostrar (display.ts)', () => {
    expect(formatDisplayTitle('sierra farma')).toBe('Sierra Farma');
    expect(formatDisplayTitle('laboratorio bago')).toBe('Laboratorio Bago');
    expect(formatDisplayTitle('mk')).toBe('Mk');
    expect(formatDisplayTitle('  ácido   fólico  ')).toBe('Ácido Fólico');
    expect(formatDisplayTitle('')).toBe('');
    expect(formatDosageFormLabel('capsula')).toBe('cápsula');
    expect(formatDosageFormLabel('inyectable')).toBe('inyectable');
  });

  it('T008 · catalogKey distingue forma, laboratorio y marca; sin laboratorio solo coincide con sin laboratorio (D-03)', () => {
    const legacy = catalogKey({ name: 'Paracetamol', concentration: '500 mg', presentation: 'Caja x 10', classification: 'Venta libre' });
    const genfar = catalogKey({ name: 'Paracetamol', concentration: '500 mg', presentation: 'Caja x 10', classification: 'Venta libre', dosageForm: 'tableta', laboratory: 'Genfar' });
    const bago = catalogKey({ name: 'Paracetamol', concentration: '500 mg', presentation: 'Caja x 10', classification: 'Venta libre', dosageForm: 'tableta', laboratory: 'Bago', brand: 'Panadol' });
    expect(legacy).not.toBe(genfar);
    expect(genfar).not.toBe(bago);
  });

  it('T009 · detector reconoce columnas opcionales (código, laboratorio, marca, forma, principio activo) y pregunta en empate', () => {
    const headers = ['codigo', 'nombre_generico', 'concentracion', 'forma_farmaceutica', 'presentacion',
      'nombre_comercial', 'laboratorio', 'condicion_venta', 'precio_regular_sol', 'stock_disponible'];
    const rows = [
      ['MED-001', 'Paracetamol', '500 mg', 'Tableta', 'Caja x 10', 'Panadol', 'Genfar', 'Venta sin receta médica', '10.50', '20'],
      ['MED-002', 'Ibuprofeno', '400 mg', 'Cápsula', 'Caja x 20', '—', 'Bago', 'Venta sin receta médica', '14.00', '15'],
    ];
    const detected = suggestImportMapping(headers, rows);
    expect(detected.missing).toEqual([]);
    expect(detected.ambiguous).toEqual([]);
    expect(detected.mapping).toMatchObject({
      nombre: 'nombre_generico',
      concentracion: 'concentracion',
      presentacion: 'presentacion',
      clasificacion: 'condicion_venta',
      precioReferencial: 'precio_regular_sol',
      cantidadFisica: 'stock_disponible',
      codigo: 'codigo',
      laboratorio: 'laboratorio',
      marca: 'nombre_comercial',
      formaFarmaceutica: 'forma_farmaceutica',
      principioActivo: 'nombre_generico',
    });

    // Empate en columna opcional (dos columnas con sinónimo equivalente de marca)
    const tie = suggestImportMapping(['nombre', 'concentracion', 'presentacion', 'clasificacion', 'precio', 'cantidad', 'marca', 'nombre_comercial'],
      [['Paracetamol', '500 mg', 'Caja x 10', 'Venta libre', '5.00', '10', 'Panadol', 'Tylenol']]);
    expect(tie.ambiguous).toContain('marca');
    expect(tie.mapping.marca).toBeUndefined();
  });

  it('T010 · distintos laboratorios no son duplicados; código repetido e identidad repetida bloquean con causa; forma inválida solo excluye esa fila; Vial cuenta como inyectable', () => {
    const catalog = [
      { ...createMedicationReference({ name: 'Paracetamol', concentration: '500 mg', presentation: 'Caja x 10', classification: 'Venta libre', dosageForm: 'tableta', laboratory: 'Genfar' }), id: 'med-genfar' },
      { ...createMedicationReference({ name: 'Paracetamol', concentration: '500 mg', presentation: 'Caja x 10', classification: 'Venta libre', dosageForm: 'tableta', laboratory: 'Bago', brand: 'Panadol' }), id: 'med-bago' },
      { ...createMedicationReference({ name: 'Ceftriaxona', concentration: '1 g', presentation: 'Caja x 1', classification: 'Venta con receta', dosageForm: 'inyectable', laboratory: 'Portugal' }), id: 'med-vial' },
    ];
    const parsed = {
      headers: ['codigo', 'nombre', 'concentracion', 'presentacion', 'forma', 'clasificacion', 'laboratorio', 'marca', 'precio', 'cantidad'],
      rows: [
        ['C-1', 'Paracetamol', '500 mg', 'Caja x 10', 'Tableta', 'Venta libre', 'Genfar', '—', '5.00', '10'],
        ['C-2', 'Paracetamol', '500 mg', 'Caja x 10', 'Tableta', 'Venta libre', 'Bago', 'Panadol', '8.50', '12'],
        ['C-3', 'Ceftriaxona', '1 g', 'Caja x 1', 'Vial', 'Venta con receta', 'Portugal', '', '15.00', '4'],
        ['C-4', 'Paracetamol', '500 mg', 'Caja x 10', 'Pastilla rara', 'Venta libre', 'Genfar', '', '5.00', '10'],
        ['C-1', 'Ibuprofeno', '400 mg', 'Caja x 10', 'Tableta', 'Venta libre', 'Genfar', '', '6.00', '5'],
        ['C-6', 'Paracetamol', '500 mg', 'Caja x 10', 'Tableta', 'Venta libre', 'Genfar', '', '5.50', '8'],
      ],
    };
    const mapping: ImportMapping = {
      codigo: 'codigo', nombre: 'nombre', concentracion: 'concentracion', presentacion: 'presentacion',
      formaFarmaceutica: 'forma', clasificacion: 'clasificacion', laboratorio: 'laboratorio', marca: 'marca',
      precioReferencial: 'precio', cantidadFisica: 'cantidad',
    };
    const rows = reconcileImportRows(parsed, mapping, catalog, 'alfa');
    // Fila 2 (Genfar): lista
    expect(rows[0]).toMatchObject({ line: 2, medicationId: 'med-genfar', errorCode: null });
    // Fila 3 (Bago / Panadol): lista, NO duplicada
    expect(rows[1]).toMatchObject({ line: 3, medicationId: 'med-bago', errorCode: null });
    // Fila 4 (Vial -> inyectable, D-13 A): lista
    expect(rows[2]).toMatchObject({ line: 4, medicationId: 'med-vial', errorCode: null });
    // Fila 5 (forma no reconocida): solo esta fila queda REFERENCIA_INVALIDA en formaFarmaceutica
    expect(rows[3].errorCode).toBe('REFERENCIA_INVALIDA');
    expect(rows[3].incidents?.find(i => i.field === 'formaFarmaceutica')?.cause).toContain('Pastilla rara');
    // Fila 6 (código C-1 repetido): FILA_DUPLICADA por código indicando fila 2
    expect(rows[4].errorCode).toBe('FILA_DUPLICADA');
    expect(rows[4].incidents?.find(i => i.field === 'codigo')?.cause).toContain('fila 2');
    // Fila 7 (identidad completa repetida de fila 2): FILA_DUPLICADA por identidad indicando fila 2
    expect(rows[5].errorCode).toBe('FILA_DUPLICADA');
    expect(rows[5].incidents?.find(i => i.code === 'FILA_DUPLICADA')?.cause).toContain('fila 2');
  });
});
