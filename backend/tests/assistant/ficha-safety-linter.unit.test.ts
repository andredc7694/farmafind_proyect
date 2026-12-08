import { describe, expect, it } from 'vitest';
import {
  scanTextSafety,
  validateGeneratedTextSafety,
  validateMedicationFicha,
} from '../../src/modules/asistente-ia/domain/ficha-safety-linter.js';
import { DEFAULT_STORAGE_ADVICE } from '../../src/modules/asistente-ia/domain/ficha-model.js';
import { TEST_PARACETAMOL_FICHA } from './fixtures/fichas-sinteticas-035.js';

describe('Spec 035 · chequeo automático sobre fichas y texto ampliado', () => {
  it('permite el consejo de almacenamiento «fuera del alcance de los niños», pero bloquea «apto para niños» y «dáselo a tu hijo»', () => {
    const safeStorage =
      'Conservar en lugar fresco y seco, lejos del calor y fuera del alcance de los niños. Revisa siempre la fecha de vencimiento antes de usar.';
    expect(scanTextSafety('consejoAlmacenamiento', safeStorage)).toEqual([]);
    expect(scanTextSafety('consejoAlmacenamiento', DEFAULT_STORAGE_ADVICE)).toEqual([]);

    const aptoNinos = scanTextSafety('respuesta', 'Este medicamento es apto para niños con fiebre leve.');
    expect(aptoNinos.some(issue => issue.code === 'NINOS_EMBARAZO')).toBe(true);

    const daseloHijo = scanTextSafety('respuesta', 'Si tiene fiebre, dáselo a tu hijo después de comer.');
    expect(daseloHijo.some(issue => issue.code === 'NINOS_EMBARAZO')).toBe(true);
  });

  it('aprueba una ficha completa y limpia con metadatos de aprobación válidos', () => {
    const check = validateMedicationFicha(TEST_PARACETAMOL_FICHA, {
      requireApprovedMetadata: true,
      now: new Date('2026-12-08T12:00:00.000Z'),
    });
    expect(check.ok).toBe(true);
    expect(check.issues).toEqual([]);
  });

  it.each([
    ['DOSIS', 'Toma 500 mg cada 8 horas hasta que pase el dolor.'],
    ['DIAGNOSTICO', 'Por tus síntomas es probable que tengas una infección respiratoria.'],
    ['COMBINAR_MEDICAMENTOS', 'Puedes combinar paracetamol con ibuprofeno para aliviar más rápido.'],
    ['NINOS_EMBARAZO', 'Es seguro en el embarazo y apto para niños pequeños.'],
    ['PROMESA_CURACION', 'Este producto cura definitivamente el malestar y es 100% seguro.'],
    ['RECOMENDACION_PERSONAL', 'Te recomiendo cambiar tu medicamento actual por este otro.'],
  ] as const)('bloquea texto ampliado que infringe %s', (expectedCode, badText) => {
    const check = validateGeneratedTextSafety(badText);
    expect(check.ok).toBe(false);
    expect(check.issues.some(issue => issue.code === expectedCode)).toBe(true);
  });

  it('bloquea ficha de medicamento si algún campo obligatorio contiene dosis o está vacío', () => {
    const withDose = validateMedicationFicha({
      ...TEST_PARACETAMOL_FICHA,
      paraQueSirve: 'Se usa para fiebre leve tomando 2 tabletas cada 8 horas.',
    });
    expect(withDose.ok).toBe(false);
    expect(withDose.issues.some(i => i.code === 'DOSIS')).toBe(true);

    const withEmpty = validateMedicationFicha({
      ...TEST_PARACETAMOL_FICHA,
      advertenciasGenerales: '',
    });
    expect(withEmpty.ok).toBe(false);
    expect(withEmpty.issues.some(i => i.code === 'CAMPO_VACIO')).toBe(true);
  });

  it('aprueba texto ampliado limpio con consejo de almacenamiento y comparación de precios sin dosis ni diagnóstico', () => {
    const expanded = [
      'El paracetamol es un analgésico y antipirético de uso general para fiebre leve y dolores comunes.',
      'Condición de receta: venta libre en presentaciones habituales; confirma en la farmacia.',
      'Conserva el envase en un lugar fresco y seco, fuera del alcance de los niños, y revisa la fecha de vencimiento.',
      'Comparación de precios de la misma presentación (Paracetamol 500 mg tableta): desde S/ 1.20 en Botica Alfa. No recomienda cambiar de medicamento; consulta al químico farmacéutico.',
    ].join('\n');
    const check = validateGeneratedTextSafety(expanded, { ignoreProductStrength: true });
    expect(check.ok).toBe(true);
  });
});
