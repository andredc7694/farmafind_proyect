import { describe, expect, it, vi } from 'vitest';
import { PgPublicOfferRepository } from '../../src/modules/busqueda/infrastructure/public-offer-repository.js';
import { SearchPublicOffers, searchCacheKey } from '../../src/modules/busqueda/application/search-public-offers.js';
import { SuggestPublicOffers } from '../../src/modules/busqueda/application/suggest-public.js';
import { PUBLIC_NOTICE } from '../../src/modules/busqueda/contracts/public-search.js';
import { parsePublicQuery } from '../../src/modules/busqueda/domain/public-query.js';
import { searchTerms } from '../../src/modules/busqueda/domain/search-terms.js';

describe('F02.2 T017 · búsqueda pública con identidad, caché v3 y sugerencias con marca', () => {
  it('PgPublicOfferRepository consulta search_public_offers_identity y aplica mayúscula inicial a laboratorio y marca (D-14 A)', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{
        medicamento_id: '11111111-1111-4111-8111-111111111111',
        nombre_comercial: 'paracetamol',
        principio_activo: 'paracetamol',
        concentracion: '500 mg',
        presentacion: 'caja x 10',
        clasificacion: 'venta libre',
        forma_farmaceutica: 'tableta',
        laboratorio: 'sierra farma',
        marca: 'panadol forte',
        farmacia_id: '22222222-2222-4222-8222-222222222222',
        farmacia_nombre: 'Farmacia Alfa',
        farmacia_direccion: 'Jr. Lima 100',
        farmacia_latitud: null,
        farmacia_longitud: null,
        precio_centavos: 850,
        ultima_revision: new Date('2026-11-29T10:00:00Z'),
        coincidencias: 2,
      }],
    });
    const repo = new PgPublicOfferRepository({ query });
    const parsed = parsePublicQuery({ q: 'panadol sierra' });
    const rows = await repo.search(searchTerms(parsed.term), parsed, 50);
    expect(query.mock.calls[0]?.[0]).toContain('f03.search_public_offers_identity');
    expect(rows[0]?.offer.medicamento).toMatchObject({
      formaFarmaceutica: 'tableta',
      laboratorio: 'Sierra Farma',
      marca: 'Panadol Forte',
    });
  });

  it('caché v3 descarta entradas viejas v2 (sin laboratorio/marca/forma) y recalcula', async () => {
    const q = parsePublicQuery({ q: 'paracetamol' });
    expect(searchCacheKey('1', q)).toMatch(/^farmafind:f03:v3:g1:search:/);
    const staleV2 = JSON.stringify({
      consulta: 'paracetamol', aviso: PUBLIC_NOTICE, coincidencia: 'EXACTA',
      paginacion: { pagina: 1, tamano: 20, total: 1, totalPaginas: 1 },
      ofertas: [{
        medicamento: { id: 'm1', nombreComercial: 'paracetamol', principioActivo: 'paracetamol',
          concentracion: '500 mg', presentacion: 'caja x 10', clasificacion: 'venta libre' },
        farmacia: { id: 'f1', nombre: 'Alfa', direccion: 'Jr. 1', ubicacion: null },
        precioReferencialCentavos: 500, disponibilidadReferencial: 'DISPONIBLE',
        ultimaRevision: '2026-11-29T00:00:00.000Z', distanciaKm: null,
      }],
    });
    const freshOffer = {
      medicamento: { id: 'm1', nombreComercial: 'paracetamol', principioActivo: 'paracetamol',
        concentracion: '500 mg', presentacion: 'caja x 10', clasificacion: 'venta libre',
        formaFarmaceutica: 'tableta', laboratorio: 'Genfar', marca: 'Panadol' },
      farmacia: { id: 'f1', nombre: 'Alfa', direccion: 'Jr. 1', ubicacion: null },
      precioReferencialCentavos: 500, disponibilidadReferencial: 'DISPONIBLE' as const,
      ultimaRevision: '2026-11-29T00:00:00.000Z', distanciaKm: null,
    };
    const cache = { generation: vi.fn().mockResolvedValue('1'), get: vi.fn().mockResolvedValue(staleV2), set: vi.fn().mockResolvedValue(undefined) };
    const metrics = { record: vi.fn() };
    const service = new SearchPublicOffers({ search: vi.fn().mockResolvedValue([{ offer: freshOffer, matches: 1 }]), pharmacy: vi.fn() }, cache,
      { ttlSeconds: 60, candidateLimit: 50 }, metrics);
    const result = await service.execute(q);
    expect(metrics.record).toHaveBeenCalledWith('invalid');
    expect(result.ofertas[0]?.medicamento.laboratorio).toBe('Genfar');
    expect(result.ofertas[0]?.medicamento.marca).toBe('Panadol');
  });

  it('SuggestPublicOffers incluye la marca en las sugerencias', async () => {
    const offer = {
      medicamento: { id: 'm1', nombreComercial: 'paracetamol', principioActivo: 'paracetamol',
        concentracion: '500 mg', presentacion: 'caja x 10', clasificacion: 'venta libre',
        formaFarmaceutica: 'tableta', laboratorio: 'Bago', marca: 'Panadol' },
      farmacia: { id: 'f1', nombre: 'Alfa', direccion: 'Jr. 1', ubicacion: null },
      precioReferencialCentavos: 850, disponibilidadReferencial: 'DISPONIBLE' as const,
      ultimaRevision: '2026-11-29T00:00:00.000Z', distanciaKm: null,
    };
    const suggest = new SuggestPublicOffers({ search: vi.fn().mockResolvedValue([{ offer, matches: 1 }]), pharmacy: vi.fn() });
    const res = await suggest.execute('pan');
    expect(res.suggestions.map(s => s.text)).toContain('Panadol');
  });
});
