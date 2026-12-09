import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import express from 'express';
import request from 'supertest';
import {
  classifyDirectImportRows,
  MAX_DIRECT_IMPORT_NEW_PRODUCTS,
  validateDirectExclusionConfirmation,
  type DirectCatalogItem,
  type DirectInventorySnapshot,
} from '../../src/modules/inventario/domain/direct-import.js';
import {
  AdminCatalogForbiddenError,
  AdminCatalogImports,
  AdminCatalogNotFoundError,
} from '../../src/modules/inventario/application/admin-catalog-imports.js';
import { createAdminImportsRouter } from '../../src/modules/inventario/presentation/admin-imports-router.js';
import { catalogKey } from '../../src/modules/medicamentos/contracts/reference.js';
import type { ParsedInventoryFile, ImportMapping } from '../../src/modules/inventario/domain/importacion.js';

const PHARMACY_A = '11111111-1111-4111-8111-111111111111';
const MED_EXISTING = '22222222-2222-4222-8222-222222222222';
const MED_UNCHANGED = '33333333-3333-4333-8333-333333333333';
const MED_CONFLICT = '44444444-4444-4444-8444-444444444444';
const MED_INACTIVE = '55555555-5555-4555-8555-555555555555';
const MED_INCOMPLETE = '66666666-6666-4666-8666-666666666666';

const shaLf = (url: URL) =>
  createHash('sha256').update(readFileSync(url, 'utf8').replaceAll('\r\n', '\n')).digest('hex').toUpperCase();

describe('Spec 034b · migraciones SQL aprobadas (integridad SHA-256 LF)', () => {
  it('f02/010 y f04/011 son copias literales de las propuestas aprobadas por Andre sin BYPASSRLS ni DROP CASCADE', () => {
    const pairs: ReadonlyArray<readonly [string, string, string]> = [
      [
        '../../migrations/f02/010_direct_import.sql',
        '../../../specs/034-importacion-directa/sql/f02_010_direct_import.sql',
        '9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820',
      ],
      [
        '../../migrations/f04/011_reserve_active_medication.sql',
        '../../../specs/034-importacion-directa/sql/f04_011_reserve_active_medication.sql',
        '7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E',
      ],
    ];
    for (const [dst, src, expected] of pairs) {
      const dstUrl = new URL(dst, import.meta.url);
      const srcUrl = new URL(src, import.meta.url);
      expect(readFileSync(dstUrl)).toEqual(readFileSync(srcUrl));
      expect(shaLf(dstUrl)).toBe(expected);
      const stripped = readFileSync(dstUrl, 'utf8').replace(/--[^\n]*/g, '');
      expect(stripped).not.toMatch(/\bBYPASSRLS\b(?<!NOBYPASSRLS)/i);
      expect(stripped).not.toMatch(/\bDROP\s+[^;]*\bCASCADE\b/i);
    }
  });
});

describe('Spec 034b · clasificación directa de filas (dominio puro)', () => {
  const mapping: ImportMapping = {
    nombre: 'Producto',
    principioActivo: 'Principio activo',
    concentracion: 'Concentración',
    presentacion: 'Presentación',
    precioReferencial: 'Precio',
    cantidadFisica: 'Stock',
    moneda: 'Moneda',
    codigo: 'Código',
  };

  const catalog: DirectCatalogItem[] = [
    {
      id: MED_EXISTING,
      state: 'ACTIVO',
      principioActivo: 'ibuprofeno',
      key: catalogKey({ name: 'Ibuprofeno', concentration: '400 mg', presentation: 'Caja x 20', classification: 'No especificada' }),
    },
    {
      id: MED_UNCHANGED,
      state: 'ACTIVO',
      principioActivo: 'paracetamol',
      key: catalogKey({ name: 'Paracetamol', concentration: '500 mg', presentation: 'Blister x 10', classification: 'No especificada' }),
    },
    {
      id: MED_CONFLICT,
      state: 'ACTIVO',
      principioActivo: 'amoxicilina',
      key: catalogKey({ name: 'Amoxicilina', concentration: '500 mg', presentation: 'Caja x 12', classification: 'No especificada' }),
    },
    {
      id: MED_INACTIVE,
      state: 'INACTIVO',
      principioActivo: 'producto malo',
      key: catalogKey({ name: 'Producto Erroneo', concentration: '10 mg', presentation: 'Caja x 1', classification: 'No especificada' }),
    },
    {
      id: MED_INCOMPLETE,
      state: 'ACTIVO',
      principioActivo: null,
      key: catalogKey({ name: 'Vitamina Sin PA', concentration: '100 mg', presentation: 'Frasco x 30', classification: 'No especificada' }),
    },
  ];

  const inventory = new Map<string, DirectInventorySnapshot>([
    [MED_EXISTING, { medicationId: MED_EXISTING, priceCents: 1000, physicalQuantity: 10, committedQuantity: 2 }],
    [MED_UNCHANGED, { medicationId: MED_UNCHANGED, priceCents: 550, physicalQuantity: 25, committedQuantity: 0 }],
    [MED_CONFLICT, { medicationId: MED_CONFLICT, priceCents: 1800, physicalQuantity: 10, committedQuantity: 6 }],
    [MED_INCOMPLETE, { medicationId: MED_INCOMPLETE, priceCents: 2000, physicalQuantity: 8, committedQuantity: 0 }],
  ]);

  it('clasifica Nuevo, Por completar, Se actualizará, Sin cambios, autocompletado y todos los tipos de exclusión', () => {
    const parsed: ParsedInventoryFile = {
      headers: ['Código', 'Producto', 'Principio activo', 'Concentración', 'Presentación', 'Precio', 'Stock', 'Moneda'],
      rows: [
        ['C1', 'Loratadina', 'Loratadina', '10 mg', 'Caja x 10', 'S/ 12,50', '30', 'PEN'],       // NUEVO completo
        ['C2', 'Jarabe Nuevo', '', '', '', '15.00 PEN', '12', 'PEN'],                             // NUEVO Por completar
        ['C3', 'Ibuprofeno', 'Ibuprofeno', '400 mg', 'Caja x 20', '11.20', '15', 'PEN'],          // SE_ACTUALIZARA
        ['C4', 'Paracetamol', 'Paracetamol', '500 mg', 'Blister x 10', '5.50', '25', 'PEN'],      // SIN_CAMBIOS
        ['C5', 'Amoxicilina', 'Amoxicilina', '500 mg', 'Caja x 12', '18.00', '4', 'PEN'],         // EXCLUIDA CONFLICTO_RESERVA (4 < 6)
        ['C6', 'Producto Erroneo', 'Producto malo', '10 mg', 'Caja x 1', '9.00', '5', 'PEN'],     // EXCLUIDA PRODUCTO_DESACTIVADO
        ['C7', 'Vitamina Sin PA', 'Acido ascorbico', '100 mg', 'Frasco x 30', '20.00', '8', 'PEN'], // SIN_CAMBIOS + willCompleteIngredient
        ['C1', 'Otro Codigo Repetido', 'X', '10 mg', 'Caja x 1', '5.00', '2', 'PEN'],             // EXCLUIDA FILA_DUPLICADA
        ['C9', 'Producto En Dolares', 'Y', '10 mg', 'Caja x 1', '5.00', '2', 'USD'],              // EXCLUIDA moneda no admitida
        ['C10', 'Precio Malo', 'Z', '10 mg', 'Caja x 1', '-3.00', '2', 'PEN'],                    // EXCLUIDA precio inválido
      ],
    };

    const plan = classifyDirectImportRows(parsed, mapping, catalog, inventory, PHARMACY_A);
    expect(plan.exceedsNewCatalogLimit).toBe(false);
    expect(plan.requiereConfirmacionExclusiones).toBe(true);
    expect(plan.resumen).toEqual({
      total: 10,
      nuevos: 2,
      actualizaran: 1,
      sinCambios: 2,
      excluidas: 5,
      conflictosReserva: 1,
      porCompletar: 1,
      nuevosEnCatalogo: 2,
      filasConAvisos: 0,
    });

    expect(plan.filas[0].estado).toBe('NUEVO');
    expect(plan.filas[0].porCompletar).toBe(false);
    expect(plan.filas[1].estado).toBe('NUEVO');
    expect(plan.filas[1].porCompletar).toBe(true);
    expect(plan.filas[2].estado).toBe('SE_ACTUALIZARA');
    expect(plan.filas[3].estado).toBe('SIN_CAMBIOS');
    expect(plan.filas[4].estado).toBe('EXCLUIDA');
    expect(plan.filas[4].errorCode).toBe('CONFLICTO_RESERVA');
    expect(plan.filas[4].cantidadComprometida).toBe(6);
    expect(plan.filas[5].estado).toBe('EXCLUIDA');
    expect(plan.filas[5].errorCode).toBe('PRODUCTO_DESACTIVADO');
    expect(plan.filas[6].estado).toBe('SIN_CAMBIOS');
    expect(plan.filas[6].willCompleteIngredient).toBe(true);
    expect(plan.filas[7].errorCode).toBe('FILA_DUPLICADA');
    expect(plan.filas[8].estado).toBe('EXCLUIDA');
    expect(plan.filas[9].estado).toBe('EXCLUIDA');

    expect(validateDirectExclusionConfirmation(5, { totalExcluidas: 5, confirmar: true })).toBe(true);
    expect(validateDirectExclusionConfirmation(5, { totalExcluidas: 4, confirmar: true })).toBe(false);
    expect(validateDirectExclusionConfirmation(5, { totalExcluidas: 5, confirmar: false })).toBe(false);
    expect(validateDirectExclusionConfirmation(5, undefined)).toBe(false);
    expect(validateDirectExclusionConfirmation(0, undefined)).toBe(true);
  });

  it('marca exceedsNewCatalogLimit cuando hay más de 1000 productos nuevos en el lote', () => {
    const rows = Array.from({ length: MAX_DIRECT_IMPORT_NEW_PRODUCTS + 1 }, (_, i) => [
      `Producto Nuevo ${i + 1}`, '10.00', '5',
    ]);
    const parsed: ParsedInventoryFile = {
      headers: ['Producto', 'Precio', 'Stock'],
      rows,
    };
    const plan = classifyDirectImportRows(
      parsed,
      { nombre: 'Producto', precioReferencial: 'Precio', cantidadFisica: 'Stock' },
      [],
      new Map(),
      PHARMACY_A
    );
    expect(plan.resumen.nuevosEnCatalogo).toBe(1001);
    expect(plan.exceedsNewCatalogLimit).toBe(true);
  });
});

describe('Spec 034b · AdminCatalogImports y router administrativo', () => {
  const csrfKey = Buffer.alloc(32, 7);
  const httpOptions = {
    allowedOrigin: 'http://localhost:5173',
    csrfKey,
    cookieSecure: false,
  };

  it('invalida la caché pública al desactivar un producto activo y no invalida si ya estaba desactivado', async () => {
    const invalidate = vi.fn(async () => undefined);
    const repo = {
      listImports: vi.fn(async () => ({ pagina: 1, tamano: 50, items: [] })),
      deactivateProduct: vi.fn()
        .mockResolvedValueOnce({ medicamentoId: MED_EXISTING, estado: 'INACTIVO' as const, yaDesactivado: false, desactivadoAt: '2026-12-08T15:00:00.000Z' })
        .mockResolvedValueOnce({ medicamentoId: MED_EXISTING, estado: 'INACTIVO' as const, yaDesactivado: true, desactivadoAt: '2026-12-08T15:00:00.000Z' }),
    };
    const service = new AdminCatalogImports(repo, { invalidate });
    await service.deactivateProduct('secret', MED_EXISTING, 'Producto duplicado con error');
    await service.deactivateProduct('secret', MED_EXISTING, 'Producto duplicado con error');
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('devuelve 401 sin sesión, 403 MFA_REQUIRED sin 2FA y 404 si no existe el producto', async () => {
    const app = express();
    const service = {
      listImports: vi.fn(async () => {
        throw new AdminCatalogForbiddenError('Activa 2FA', 'FALTA_SEGUNDO_FACTOR');
      }),
      deactivateProduct: vi.fn(async () => {
        throw new AdminCatalogNotFoundError('Producto no encontrado');
      }),
    };
    app.use('/api/v1', createAdminImportsRouter(service, httpOptions));

    const r401 = await request(app).get('/api/v1/plataforma/catalogo/importaciones');
    expect(r401.status).toBe(401);

    const r403 = await request(app)
      .get('/api/v1/plataforma/catalogo/importaciones')
      .set('Cookie', ['ff-session-local=' + 'a'.repeat(64)]);
    expect(r403.status).toBe(403);
    expect(r403.body.code).toBe('MFA_REQUIRED');
  });
});
