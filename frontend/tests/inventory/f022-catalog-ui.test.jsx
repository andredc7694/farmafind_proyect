// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProposePending } from '../../src/inventory/ProposePending.jsx';
import { MyProposals } from '../../src/inventory/MyProposals.jsx';
import { CatalogReview } from '../../src/inventory/CatalogReview.jsx';
import { isPlatformReviewer } from '../../src/identity/ProfilePage.jsx';
import { OfferCard } from '../../src/search/OfferCard.jsx';
import { AssistantCards } from '../../src/assistant/ChatBubble.jsx';

afterEach(cleanup);

describe('F02.2 · pantallas de propuestas, revisión por lotes, segundo factor y tarjetas (T014, T016, T024, T025)', () => {
  it('T014/T025 · ProposePending agrupa pendientes, exige principio activo y muestra filas excluidas con su motivo', async () => {
    const submitChunked = vi.fn().mockResolvedValue({
      lotes: ['lote-1'], propuestas: 0, vinculadas: 0, omitidas: 0, excluidas: 1,
      detalle: [{ posicion: 1, fila: 2, motivo: 'FORMA_NO_VALIDA' }],
    });
    const rows = [
      {
        line: 2, errorCode: 'REFERENCIA_NO_CONCILIADA',
        producto: { nombre: 'Paracetamol', concentracion: '500 mg', presentacion: 'Caja x 10', clasificacion: 'Venta libre',
          laboratorio: 'sierra farma', marca: 'panadol', formaFarmaceutica: '', principioActivo: '' },
      },
    ];
    render(<ProposePending pharmacyId="ph-1" importacionId="imp-1" rows={rows} client={{ submitChunked }} />);
    // O-2: texto explicativo claro arriba
    expect(screen.getByText(/todavía no existe en FarmaFind/i)).toBeTruthy();
    expect(screen.getByText(/Si lo excluyes, no aparecerá en tu farmacia/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Proponer los pendientes/i }));
    // O-1: como la fila no tiene forma, sí aparece el atajo «Asignar forma a los "Sin forma"»
    expect(screen.getByLabelText(/Asignar forma a los/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Aplicar a vacíos/i })).toBeTruthy();
    const sendBtn = screen.getByRole('button', { name: /Enviar 1 propuesta/i });
    expect(sendBtn.disabled).toBe(true); // falta principio activo
    expect(screen.getByText(/Sierra Farma/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Principio activo para Paracetamol/i), { target: { value: 'paracetamol' } });
    expect(sendBtn.disabled).toBe(false);
    fireEvent.click(sendBtn);

    await waitFor(() => expect(screen.getByText(/1 excluidas/i)).toBeTruthy());
    expect(screen.getByText(/Forma farmacéutica no reconocida/i)).toBeTruthy();
  });

  it('O-1 / O-2 · si todas las filas tienen forma farmacéutica, oculta «Asignar forma a los "Sin forma"» y muestra el texto plural', () => {
    const rows = [
      { line: 2, errorCode: 'REFERENCIA_NO_CONCILIADA', producto: { nombre: 'Naproxeno', concentracion: '550 mg', presentacion: 'Caja x 20', clasificacion: 'Venta libre', formaFarmaceutica: 'tableta', laboratorio: 'Bayer', marca: 'Apronax', principioActivo: 'naproxeno' } },
      { line: 3, errorCode: 'REFERENCIA_NO_CONCILIADA', producto: { nombre: 'Azitromicina', concentracion: '500 mg', presentacion: 'Caja x 3', clasificacion: 'Venta con receta', formaFarmaceutica: 'tableta', laboratorio: 'Pfizer', marca: 'Zitromax', principioActivo: 'azitromicina' } },
    ];
    render(<ProposePending pharmacyId="ph-1" importacionId="imp-2" rows={rows} client={{ submitChunked: vi.fn() }} />);
    expect(screen.getByText(/Estos 2 productos todavía no existen en FarmaFind/i)).toBeTruthy();
    expect(screen.getByText(/Si los excluyes, no aparecerán en tu farmacia/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Proponer los pendientes/i }));
    expect(screen.queryByLabelText(/Asignar forma a los/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Aplicar a vacíos/i })).toBeNull();
  });

  it('T014 · MyProposals muestra conteos, laboratorio, marca y vínculo automático D-09', async () => {
    const client = {
      listOwn: vi.fn().mockResolvedValue({
        propuestas: [{
          id: 'p1', loteId: 'l1', farmaciaId: 'ph-1', nombre: 'ibuprofeno', principioActivo: 'ibuprofeno',
          concentracion: '400 mg', presentacion: 'caja x 20', formaFarmaceutica: 'tableta', clasificacion: 'venta libre',
          laboratorio: 'Laboratorio Bago', marca: 'Actron', aviso: null, estado: 'YA_EXISTE', automatica: true,
          medicamentoId: 'med-1', motivo: null, createdAt: '2026-11-29T10:00:00Z', decididoAt: '2026-11-29T10:05:00Z',
        }],
        paginacion: { pagina: 1, tamano: 50, total: 1, totalPaginas: 1 },
        conteos: { total: 1, propuestas: 0, aprobadas: 0, rechazadas: 0, yaExisten: 1, automaticas: 1 },
      }),
    };
    render(<MyProposals pharmacyId="ph-1" client={client} />);
    await waitFor(() => expect(screen.getByText('Laboratorio Bago')).toBeTruthy());
    expect(screen.getByText('Actron')).toBeTruthy();
    expect(screen.getByText(/vinculada sola/i)).toBeTruthy();
  });

  it('T024 / D-15 A · CatalogReview guía a Mi perfil → Seguridad con FALTA_SEGUNDO_FACTOR e isPlatformReviewer lo reconoce', async () => {
    const forbidden = async () => { throw new Error('403'); };
    expect(await isPlatformReviewer({
      applications: { canReview: forbidden }, locations: { canReview: async () => false },
      catalog: { reviewAccess: async () => ({ estado: 'FALTA_SEGUNDO_FACTOR' }) },
    })).toBe(true);
    expect(await isPlatformReviewer({
      applications: { canReview: forbidden }, locations: { canReview: async () => false },
      catalog: { reviewAccess: async () => ({ estado: 'LISTO' }) },
    })).toBe(true);
    expect(await isPlatformReviewer({
      applications: { canReview: forbidden }, locations: { canReview: async () => false },
      catalog: { reviewAccess: async () => ({ estado: 'SIN_PERMISO' }) },
    })).toBe(false);

    render(<CatalogReview client={{ reviewAccess: async () => ({ estado: 'FALTA_SEGUNDO_FACTOR' }) }} />);
    await waitFor(() => expect(screen.getByRole('link', { name: /Mi perfil → Seguridad/i }).getAttribute('href')).toBe('/mi-perfil'));
  });

  it('T016 · CatalogReview exige marcar toda la muestra como Correcta antes de habilitar Aprobar selección', async () => {
    const item = {
      id: 'prop-1', loteId: 'l1', farmaciaId: 'ph-1', farmaciaNombre: 'Farmacia Alfa',
      nombre: 'naproxeno', principioActivo: 'naproxeno', concentracion: '500 mg', presentacion: 'caja x 20',
      formaFarmaceutica: 'tableta', clasificacion: 'venta libre', laboratorio: 'Genfar', marca: '',
      aviso: null, medicamentoSugeridoId: null, estado: 'PROPUESTA', automatica: false, medicamentoId: null,
      motivo: null, createdAt: '2026-11-29T10:00:00Z', decididoAt: null,
    };
    const client = {
      reviewAccess: vi.fn().mockResolvedValue({ estado: 'LISTO' }),
      listForReviewer: vi.fn().mockResolvedValue({
        propuestas: [item],
        paginacion: { pagina: 1, tamano: 50, total: 1, totalPaginas: 1 },
        conteos: { pendientes: 1, decididasHoy: 0, quedan: 1, porFarmacia: [{ farmaciaId: 'ph-1', nombre: 'Farmacia Alfa', pendientes: 1 }],
          laboratorios: ['Genfar'], formas: ['tableta'] },
        seleccionablesIds: ['prop-1'],
      }),
      startReview: vi.fn().mockResolvedValue({
        revisionId: 'rev-1', total: 1, expiresAt: '2026-11-29T11:00:00Z',
        muestra: [{ ...item, resultado: 'PENDIENTE', marcadaAt: null }],
      }),
      markSample: vi.fn().mockResolvedValue(null),
      decide: vi.fn().mockResolvedValue({ aprobadas: 1, rechazadas: 0, vinculadas: 0, automaticas: 2 }),
    };

    render(<CatalogReview client={client} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Propuestas históricas' }));
    await waitFor(() => expect(screen.getByText(/Quedan 1/i)).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Seleccionar naproxeno/i));
    fireEvent.click(screen.getByRole('button', { name: /Revisar selección \(1\)/i }));
    await waitFor(() => expect(screen.getByText(/Muestra aleatoria de la selección/i)).toBeTruthy());

    const approveBatch = screen.getByRole('button', { name: /Aprobar selección \(1\)/i });
    expect(approveBatch.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^Correcta$/i }));
    await waitFor(() => expect(approveBatch.disabled).toBe(false));
    fireEvent.click(approveBatch);
    expect(screen.getByRole('dialog').textContent).toContain('Se aprobarán 1 propuestas');
    fireEvent.click(screen.getByRole('button', { name: 'Sí, aprobar' }));
    await waitFor(() => expect(screen.getByText(/2 vinculadas solas en otras farmacias/i)).toBeTruthy());
  });

  it('US5 · OfferCard y AssistantCards muestran laboratorio, marca y forma farmacéutica', () => {
    const offer = {
      medicamento: { id: 'm1', nombreComercial: 'paracetamol', principioActivo: 'paracetamol', concentracion: '500 mg',
        presentacion: 'caja x 10', clasificacion: 'venta libre', formaFarmaceutica: 'tableta', laboratorio: 'Sierra Farma', marca: 'Panadol' },
      farmacia: { id: 'f1', nombre: 'Farmacia Alfa', direccion: 'Jr. Lima 10', ubicacion: null },
      precioReferencialCentavos: 850, disponibilidadReferencial: 'DISPONIBLE', ultimaRevision: '2026-11-29T10:00:00Z', distanciaKm: null,
    };
    const { container } = render(<ul><OfferCard offer={offer} comparables={[]} gapCents={0} compared={false} compareDisabled={false}
      onCompare={() => {}} selected={false} onSelect={() => {}} showMapButton={false} now={new Date()} /></ul>);
    expect(container.textContent).toContain('Panadol');
    expect(container.textContent).toContain('Sierra Farma');
    expect(container.textContent).toContain('Tableta');

    const { container: chat } = render(<AssistantCards cards={[{
      farmacia: { id: 'f1', nombre: 'Alfa', direccion: 'Jr. 1' },
      producto: { id: 'm1', nombre: 'amoxicilina', concentracion: '500 mg', presentacion: 'caja x 30', laboratorio: 'Genfar', marca: 'Amoxal' },
      precioCentavos: 1200, distanciaKm: null, horarioHoy: null, reservarUrl: '/reservations?pharmacyId=f1&medicationId=m1',
    }]} />);
    expect(chat.textContent).toContain('Amoxal');
    expect(chat.textContent).toContain('Genfar');
  });
});
