// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ImportPreview } from '../../src/inventory/ImportPreview.jsx';
import { InventoryTable } from '../../src/inventory/InventoryTable.jsx';
import { CatalogReview } from '../../src/inventory/CatalogReview.jsx';

afterEach(cleanup);

describe('Spec 034b · frontend importación directa, Por completar y panel admin', () => {
  it('ImportPreview (modo directo) muestra los 4 estados, exige confirmar exclusiones y envía Idempotency-Key', async () => {
    const file = new File(['Producto,Precio,Stock\nA,10,5\n'], 'inventario.csv', { type: 'text/csv' });
    const onInspect = vi.fn(async () => ({
      huella: 'a'.repeat(64),
      hojas: [{ name: 'CSV', headerRows: [1], rowCount: 4 }],
      candidatos: [{
        sheet: 'CSV',
        headerRow: 1,
        headers: ['Producto', 'Precio', 'Stock'],
        filas: 4,
        headerDigest: 'b'.repeat(64),
        mapping: { nombre: 'Producto', precioReferencial: 'Precio', cantidadFisica: 'Stock' },
        ambiguous: [],
        missing: [],
        preguntas: [],
      }],
    }));
    const onDirectPreview = vi.fn(async () => undefined);
    const onDirectExecute = vi.fn(async () => undefined);

    const directPreview = {
      huella: 'c'.repeat(64),
      requiereConfirmacionExclusiones: true,
      resumen: {
        total: 4, nuevos: 1, actualizaran: 1, sinCambios: 1,
        excluidas: 1, conflictosReserva: 1, porCompletar: 1, nuevosEnCatalogo: 1,
      },
      filas: [
        { fila: 2, estado: 'NUEVO', motivoExclusion: null, porCompletar: true, producto: { nombre: 'Jarabe Nuevo', concentracion: '', presentacion: '' }, precioCentavos: 1200, cantidadFisica: 10, cantidadComprometida: 0 },
        { fila: 3, estado: 'SE_ACTUALIZARA', motivoExclusion: null, porCompletar: false, producto: { nombre: 'Ibuprofeno', concentracion: '400 mg', presentacion: 'Caja x 10' }, precioCentavos: 950, cantidadFisica: 20, cantidadComprometida: 0 },
        { fila: 4, estado: 'SIN_CAMBIOS', motivoExclusion: null, porCompletar: false, producto: { nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'Blister x 10' }, precioCentavos: 500, cantidadFisica: 15, cantidadComprometida: 0 },
        { fila: 5, estado: 'EXCLUIDA', motivoExclusion: 'Stock del archivo (2) menor al reservado (5)', porCompletar: false, producto: { nombre: 'Amoxicilina', concentracion: '500 mg', presentacion: '' }, precioCentavos: 1800, cantidadFisica: 2, cantidadComprometida: 5 },
      ],
    };

    const { rerender } = render(
      <ImportPreview
        onInspect={onInspect}
        onDirectPreview={onDirectPreview}
        onDirectExecute={onDirectExecute}
        directPreview={null}
        busy={false}
        canConfirm={true}
      />
    );

    const input = screen.getByLabelText(/Archivo CSV o XLSX/i);
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(onDirectPreview).toHaveBeenCalledTimes(1));

    rerender(
      <ImportPreview
        onInspect={onInspect}
        onDirectPreview={onDirectPreview}
        onDirectExecute={onDirectExecute}
        directPreview={directPreview}
        busy={false}
        canConfirm={true}
      />
    );

    expect(screen.getByText('Nuevo')).toBeTruthy();
    expect(screen.getByText('Se actualizará')).toBeTruthy();
    expect(screen.getAllByText('Sin cambios').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Excluida')).toBeTruthy();
    expect(screen.getByText(/Stock del archivo \(2\) menor al reservado \(5\)/)).toBeTruthy();
    expect(screen.getByText('Por completar')).toBeTruthy();

    const importBtn = screen.getByRole('button', { name: 'Importar al inventario' });
    expect(importBtn.disabled).toBe(true);

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(importBtn.disabled).toBe(false);

    fireEvent.click(importBtn);
    await waitFor(() => expect(onDirectExecute).toHaveBeenCalledTimes(1));
    const callArgs = onDirectExecute.mock.calls[0];
    expect(typeof callArgs[3]).toBe('string');
    expect(callArgs[3].length).toBeGreaterThanOrEqual(16);
    expect(callArgs[4]).toEqual({ totalExcluidas: 1, confirmar: true });
  });

  it('InventoryTable muestra etiqueta «Por completar» en productos sin principio activo', () => {
    render(
      <InventoryTable
        items={[{
          id: 'inv-1',
          farmaciaId: 'ph-1',
          medicamentoId: 'med-1',
          nombre: 'jarabe sin principio',
          porCompletar: true,
          concentracion: '',
          presentacion: 'frasco x 1',
          clasificacion: 'no especificada',
          precioReferencial: 15,
          cantidadFisica: 8,
          cantidadComprometida: 0,
          ultimaRevision: '2026-12-08T15:00:00.000Z',
          version: 1,
        }]}
        client={{}}
        busy={false}
        canWrite={false}
        onSave={vi.fn()}
      />
    );
    expect(screen.getByText('Por completar')).toBeTruthy();
  });

  it('CatalogReview permite abrir «Importaciones de farmacias» sin precios ni stock y desactivar un producto con motivo', async () => {
    const client = {
      reviewAccess: vi.fn(async () => ({ estado: 'LISTO' })),
      listForReviewer: vi.fn(async () => ({
        propuestas: [],
        paginacion: { pagina: 1, tamano: 50, total: 0, totalPaginas: 1 },
        conteos: { pendientes: 0, decididasHoy: 0, quedan: 0, porFarmacia: [], laboratorios: [], formas: [] },
        seleccionablesIds: [],
      })),
      listAdminImports: vi.fn(async () => ({
        pagina: 1,
        tamano: 50,
        items: [{
          importacionId: 'imp-1',
          farmaciaId: 'ph-1',
          farmaciaNombre: 'Botica Salud',
          usuarioId: 'u-1',
          usuarioEtiqueta: 'Ana Dueña',
          modo: 'DIRECTA',
          estado: 'CONFIRMADA',
          fecha: '2026-12-08T15:00:00.000Z',
          agregados: 12,
          actualizados: 4,
          sinCambios: 2,
          excluidas: 1,
          conflictosReserva: 0,
          nuevosCatalogo: 1,
          productosNuevos: [{
            id: 'med-err-1',
            nombre: 'producto erroneo',
            principioActivo: null,
            concentracion: '500 mg',
            presentacion: 'caja x 10',
            formaFarmaceutica: 'tableta',
            clasificacion: 'no especificada',
            laboratorio: '',
            marca: '',
            estado: 'ACTIVO',
            porCompletar: true,
          }],
        }],
      })),
      deactivateProduct: vi.fn(async () => ({
        medicamentoId: 'med-err-1',
        estado: 'INACTIVO',
        yaDesactivado: false,
        desactivadoAt: '2026-12-08T15:05:00.000Z',
      })),
    };

    render(<CatalogReview client={client} />);
    const tabBtn = await screen.findByRole('tab', { name: 'Importaciones' });
    fireEvent.click(tabBtn);

    await screen.findByText('Botica Salud');
    expect(screen.getByText('Ana Dueña')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ver detalle de Botica Salud/i }));
    expect(screen.getByText('Por completar')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar producto' }));
    const textarea = screen.getByLabelText(/Motivo de desactivación/i);
    fireEvent.change(textarea, { target: { value: 'Nombre incorrecto en el catálogo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar desactivación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, desactivar' }));

    await waitFor(() => expect(client.deactivateProduct).toHaveBeenCalledWith(
      'med-err-1',
      'Nombre incorrecto en el catálogo'
    ));
  });
});
