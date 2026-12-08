import { describe, expect, it, vi } from 'vitest';
import { InspectImport } from '../../src/modules/inventario/application/inspect-import.js';
import { buildSafeColumnAdvisorInput, validateColumnAdvisorSuggestion } from '../../src/modules/inventario/domain/column-advisor.js';
import { GeminiColumnMappingAdvisor, selectColumnMappingAdvisor } from '../../src/modules/inventario/infrastructure/gemini-column-advisor.js';
import { inspectInventoryFile, selectInventoryFile } from '../../src/modules/inventario/infrastructure/file-parser.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { InMemoryDailyQuotaStore } from '../../src/shared/external-services/daily-quota.js';

const files = { inspect: inspectInventoryFile, select: selectInventoryFile };

describe('Spec 034a (US3): ayuda opcional de Gemini (simulada, US$0, privacidad y cuota Redis)', () => {
  it('arranca apagada por defecto (mock, US$0) con sub-límite diario propio de 50 llamadas/día', () => {
    const cfg = loadExternalServicesConfig({});
    expect(cfg.importAi.provider).toBe('mock');
    expect(cfg.importAi.dailyCallLimit).toBe(50);

    const quota = new InMemoryDailyQuotaStore();
    const transport = vi.fn();
    const selected = selectColumnMappingAdvisor(cfg.importAi, quota, transport as never);
    expect(selected.mode).toBe('mock');
    expect(transport).not.toHaveBeenCalled();
  });

  it('D-01: envía solo encabezado (0 muestras) en precio, cantidad, moneda, farmacia, código, contacto/persona y filtra PII', () => {
    const headers = [
      'Columna X', 'Precio envase (PEN)', 'Stock simulado', 'Moneda', 'Farmacia',
      'Código producto', 'Contacto', 'Notas',
    ];
    const rows = [
      ['Amoxicilina 500 mg muy largo texto que excede cuarenta caracteres exactos', '21.50', '40', 'PEN', 'Farmacia Privada', 'MED001', '987654321', 'juan@ejemplo.pe'],
      ['Paracetamol', '12.00', '15', 'PEN', 'Farmacia Privada', 'MED002', 'ana@farmacia.pe', 'DNI 12345678'],
      ['Ibuprofeno', '8.50', '30', 'PEN', 'Farmacia Privada', 'MED003', '+51 999 888 777', 'Sin datos sensibles'],
      ['Losartán', '14.00', '10', 'PEN', 'Farmacia Privada', 'MED004', 'RUC 20123456789', 'Texto limpio 2'],
      ['Omeprazol', '9.00', '20', 'PEN', 'Farmacia Privada', 'MED005', 'Av. Real 123', 'Texto limpio 3'],
      ['Metformina', '11.00', '5', 'PEN', 'Farmacia Privada', 'MED006', 'Otro', 'Texto limpio 4'],
      ['Acarbosa', '16.00', '8', 'PEN', 'Farmacia Privada', 'MED007', 'Otro 2', 'Texto limpio 5'],
    ];

    const safe = buildSafeColumnAdvisorInput(headers, rows, ['nombre']);
    const byHeader = Object.fromEntries(safe.columns.map(c => [c.header, c.samples]));

    // Columnas sensibles -> 0 muestras (solo encabezado).
    expect(byHeader['Precio envase (PEN)']).toEqual([]);
    expect(byHeader['Stock simulado']).toEqual([]);
    expect(byHeader['Moneda']).toEqual([]);
    expect(byHeader['Farmacia']).toEqual([]);
    expect(byHeader['Código producto']).toEqual([]);
    expect(byHeader['Contacto']).toEqual([]);

    // Columna de texto seguro -> máx. 5 muestras, cada una <= 40 chars.
    expect(byHeader['Columna X']).toHaveLength(5);
    expect(byHeader['Columna X'].every(s => s.length <= 40)).toBe(true);

    // En columna genérica 'Notas', correos y DNI/teléfonos quedan excluidos.
    expect(byHeader['Notas']).toEqual(['Sin datos sensibles', 'Texto limpio 2', 'Texto limpio 3', 'Texto limpio 4', 'Texto limpio 5']);
  });

  it('valida estrictamente la respuesta contra los encabezados reales y descarta respuestas inválidas', () => {
    const actual = ['item_desc', 'p_unit', 'col_a', 'col_b'];
    expect(validateColumnAdvisorSuggestion({ cantidadFisica: 'col_a' }, actual, { nombre: 'item_desc', precioReferencial: 'p_unit' }, ['cantidadFisica']))
      .toEqual({ cantidadFisica: 'col_a' });
    // Columna inventada -> descartada (null).
    expect(validateColumnAdvisorSuggestion({ cantidadFisica: 'stock_inventado' }, actual, { nombre: 'item_desc', precioReferencial: 'p_unit' }, ['cantidadFisica']))
      .toBeNull();
    // Columna ya usada por otro campo -> descartada (null).
    expect(validateColumnAdvisorSuggestion({ cantidadFisica: 'p_unit' }, actual, { nombre: 'item_desc', precioReferencial: 'p_unit' }, ['cantidadFisica']))
      .toBeNull();
  });

  it('cubre los 4 escenarios simulados: respuesta válida, inválida, caída/timeout y cuota Redis agotada', async () => {
    // CSV con ambigüedad real en cantidadFisica (dos columnas enteras sin nombre claro: col_a y col_b).
    const ambiguousCsv = Buffer.from(
      'nombre,precio,col_a,col_b\n' +
      'Paracetamol,10.50,12,40\n' +
      'Ibuprofeno,8.20,8,35\n' +
      'Amoxicilina,15.00,20,50\n' +
      'Loratadina,6.50,5,18\n'
    );

    const makeTransport = (responseFactory: () => Promise<Response>) => vi.fn(async () => responseFactory());

    // 1) Respuesta válida
    const quota1 = new InMemoryDailyQuotaStore();
    const validTransport = makeTransport(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ cantidadFisica: 'col_b' }) }] } }],
      usageMetadata: { totalTokenCount: 120 },
    }), { status: 200 }));
    const advisor1 = new GeminiColumnMappingAdvisor({
      apiKey: 'fake-key-only-for-mock-test', model: 'gemini-2.5-flash-lite', timeoutMs: 2000,
      dailyCallLimit: 50, dailyTokenLimit: 25_000, quotaStore: quota1,
    }, validTransport as never);
    const res1 = await new InspectImport({ authorize: vi.fn().mockResolvedValue(undefined) }, files, advisor1)
      .run('s', 'alfa', ambiguousCsv, 'ambiguo.csv');
    expect(validTransport).toHaveBeenCalledOnce();
    expect(res1.candidatos[0].mapping.cantidadFisica).toBe('col_b');
    expect(res1.candidatos[0].origenDeteccion).toBe('GEMINI_ASISTIDO');
    expect(res1.candidatos[0].preguntas).toEqual([]);

    // 2) Respuesta inválida (columna inexistente) -> descartada, mantiene respaldo determinista
    const quota2 = new InMemoryDailyQuotaStore();
    const invalidTransport = makeTransport(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ cantidadFisica: 'NO_EXISTE' }) }] } }],
      usageMetadata: { totalTokenCount: 90 },
    }), { status: 200 }));
    const advisor2 = new GeminiColumnMappingAdvisor({
      apiKey: 'fake-key-only-for-mock-test', model: 'gemini-2.5-flash-lite', timeoutMs: 2000,
      dailyCallLimit: 50, dailyTokenLimit: 25_000, quotaStore: quota2,
    }, invalidTransport as never);
    const res2 = await new InspectImport({ authorize: vi.fn().mockResolvedValue(undefined) }, files, advisor2)
      .run('s', 'alfa', ambiguousCsv, 'ambiguo.csv');
    expect(res2.candidatos[0].mapping.cantidadFisica).toBeUndefined();
    expect(res2.candidatos[0].origenDeteccion).toBe('DETERMINISTA');
    expect(res2.candidatos[0].preguntas).toEqual([{ campo: 'cantidadFisica', motivo: 'AMBIGUO' }]);

    // 3) Caída / error HTTP 503 -> respaldo determinista sin fallo
    const quota3 = new InMemoryDailyQuotaStore();
    const failTransport = makeTransport(async () => new Response('Service Unavailable', { status: 503 }));
    const advisor3 = new GeminiColumnMappingAdvisor({
      apiKey: 'fake-key-only-for-mock-test', model: 'gemini-2.5-flash-lite', timeoutMs: 2000,
      dailyCallLimit: 50, dailyTokenLimit: 25_000, quotaStore: quota3,
    }, failTransport as never);
    const res3 = await new InspectImport({ authorize: vi.fn().mockResolvedValue(undefined) }, files, advisor3)
      .run('s', 'alfa', ambiguousCsv, 'ambiguo.csv');
    expect(res3.candidatos[0].mapping.cantidadFisica).toBeUndefined();
    expect(res3.candidatos[0].origenDeteccion).toBe('DETERMINISTA');

    // 4) Cuota diaria agotada (import_ai separada de ai) -> NO llama transporte y no afecta cuota del asistente
    const quota4 = new InMemoryDailyQuotaStore();
    await quota4.consume('import_ai', 'calls', 50, 50);
    const blockedTransport = vi.fn();
    const advisor4 = new GeminiColumnMappingAdvisor({
      apiKey: 'fake-key-only-for-mock-test', model: 'gemini-2.5-flash-lite', timeoutMs: 2000,
      dailyCallLimit: 50, dailyTokenLimit: 25_000, quotaStore: quota4,
    }, blockedTransport as never);
    const res4 = await new InspectImport({ authorize: vi.fn().mockResolvedValue(undefined) }, files, advisor4)
      .run('s', 'alfa', ambiguousCsv, 'ambiguo.csv');
    expect(blockedTransport).not.toHaveBeenCalled();
    expect(res4.candidatos[0].origenDeteccion).toBe('DETERMINISTA');
    // Cuota del asistente ('ai') sigue intacta.
    const assistantQuota = await quota4.consume('ai', 'calls', 1, 250);
    expect(assistantQuota.allowed).toBe(true);
    expect(assistantQuota.used).toBe(1);
  });

  it('no invoca a Gemini cuando el detector determinista ya resolvió todo sin ambigüedad', async () => {
    const clearCsv = Buffer.from('Producto,Precio,Stock\nParacetamol 500 mg,10.50,20\n');
    const transport = vi.fn();
    const advisor = new GeminiColumnMappingAdvisor({
      apiKey: 'fake-key-only-for-mock-test', model: 'gemini-2.5-flash-lite', timeoutMs: 2000,
      dailyCallLimit: 50, dailyTokenLimit: 25_000, quotaStore: new InMemoryDailyQuotaStore(),
    }, transport as never);
    const res = await new InspectImport({ authorize: vi.fn().mockResolvedValue(undefined) }, files, advisor)
      .run('s', 'alfa', clearCsv, 'claro.csv');
    expect(transport).not.toHaveBeenCalled();
    expect(res.candidatos[0].origenDeteccion).toBe('DETERMINISTA');
  });
});
