// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DirectPreviewResults } from '../../src/inventory/DirectPreviewResults.jsx';
import { InventoryTable } from '../../src/inventory/InventoryTable.jsx';
import { ManualReview } from '../../src/inventory/ManualReview.jsx';
import { optionalFieldLabels } from '../../src/inventory/ImportPreview.jsx';

afterEach(cleanup);

describe('Spec 036c · T032 Inventario e importación fraccionada (React)', () => {
  it('ImportPreview expone las 4 columnas opcionales nuevas de fracción y unidad', () => {
    expect(optionalFieldLabels.unidadesPorFraccion).toMatch(/fracción/i);
    expect(optionalFieldLabels.precioFraccion).toMatch(/fracción/i);
    expect(optionalFieldLabels.precioUnidad).toMatch(/unidad/i);
    expect(optionalFieldLabels.unidadesSueltas).toMatch(/sueltas/i);
  });

  it('DirectPreviewResults muestra stock desglosado y avisos no bloqueantes claramente', () => {
    const preview = {
      huella: 'h1',
      resumen: {
        total: 1, nuevos: 1, actualizaran: 0, sinCambios: 0, excluidas: 0,
        conflictosReserva: 0, porCompletar: 0, nuevosEnCatalogo: 1, filasConAvisos: 1,
      },
      filas: [{
        fila: 2,
        estado: 'NUEVO',
        porCompletar: false,
        motivoExclusion: null,
        producto: { nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100' },
        precioCentavos: 8000,
        unidadesPorFraccion: 10,
        precioFraccionCentavos: 1000,
        precioUnidadCentavos: 150,
        unidadPublicada: false,
        cantidadFisica: 2307,
        stockTexto: '23 cajas + 7 tabletas',
        avisos: [{ codigo: 'PRECIO_UNIDAD_BAJO_MINIMO', campo: 'precioUnidad', mensaje: 'Precio por unidad bajo el mínimo de S/ 2.50' }],
      }],
    };
    render(<DirectPreviewResults preview={preview} />);
    expect(screen.getByText(/1 fila\(s\) con avisos que no bloquean/i)).toBeTruthy();
    expect(screen.getByText('23 cajas + 7 tabletas')).toBeTruthy();
    expect(screen.getByText(/Fracción x10: S\/ 10\.00/)).toBeTruthy();
    expect(screen.getByText(/Unidad: S\/ 1\.50 \(no publicada\)/)).toBeTruthy();
    expect(screen.getByText(/Precio por unidad bajo el mínimo/)).toBeTruthy();
  });

  it('InventoryTable muestra stock desglosado, badge de unidad bajo mínimo y permite guardar mínimo por unidad', async () => {
    const saveSaleSettings = vi.fn().mockResolvedValue({
      farmaciaId: 'ph-1', precioMinimoUnidadCentavos: 180, precioMinimoUnidad: 1.8, esDefecto: false, actualizadoAt: '2026-12-09T12:00:00Z',
    });
    const client = {
      catalog: vi.fn().mockResolvedValue([]),
      saleSettings: vi.fn().mockResolvedValue({
        farmaciaId: 'ph-1', precioMinimoUnidadCentavos: 250, precioMinimoUnidad: 2.5, esDefecto: true, actualizadoAt: null,
      }),
      saveSaleSettings,
    };
    const items = [{
      id: 'inv-1', medicamentoId: 'med-1', nombre: 'paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100',
      clasificacion: 'Venta libre', precioReferencial: 80, precioFraccion: 10, precioUnidad: 1.5, unidadPublicada: false,
      unidadesPorEnvase: 100, unidadesPorFraccion: 10, cantidadFisica: 2307, cantidadComprometida: 100,
      stockFisicoTexto: '23 cajas + 7 tabletas', stockComprometidoTexto: '1 caja', stockDisponibleTexto: '22 cajas + 7 tabletas',
      etiquetas: { envase: 'caja', fraccion: 'blíster', unidad: 'tableta' },
      ultimaRevision: '2026-12-09T12:00:00Z',
    }];
    render(<InventoryTable items={items} pharmacyId="ph-1" client={client} busy={false} canWrite onSave={vi.fn()} />);

    expect(screen.getByText('22 cajas + 7 tabletas')).toBeTruthy();
    expect(screen.getByText(/Bajo mínimo \(no publicada\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ver detalle de Paracetamol/i }));
    expect(within(screen.getByRole('dialog')).getByText('23 cajas + 7 tabletas')).toBeTruthy();

    const input = await screen.findByLabelText(/Mínimo por unidad \(S\/\)/i);
    await waitFor(() => expect(input.value).toBe('2.50'));
    fireEvent.change(input, { target: { value: '1.80' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar mínimo/i }));
    await waitFor(() => expect(saveSaleSettings).toHaveBeenCalledWith('ph-1', 1.8));
    expect(await screen.findByText(/Mínimo por unidad guardado: S\/ 1\.80/)).toBeTruthy();
  });

  it('ManualReview envía envases completos, sueltas y precios por fracción/unidad', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const client = { catalog: vi.fn().mockResolvedValue([]) };
    const product = {
      medicamentoId: 'med-1', nombre: 'paracetamol', concentracion: '500 mg', presentacion: 'tableta x 100',
      precioReferencial: 80, unidadesPorEnvase: 100, unidadesPorFraccion: 10, precioFraccion: 10, precioUnidad: 2.5,
      cantidadFisica: 507,
    };
    render(<ManualReview client={client} product={product} busy={false} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText(/Envases completos/i), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText(/Unidades sueltas/i), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText(/Motivo de revisión/i), { target: { value: 'Conteo físico' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar revisión/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('med-1', expect.objectContaining({
      precioReferencial: 80,
      envasesCompletos: 6,
      unidadesSueltas: 4,
      unidadesPorEnvase: 100,
      unidadesPorFraccion: 10,
      precioFraccion: 10,
      precioUnidad: 2.5,
      motivo: 'Conteo físico',
    })));
  });
});
