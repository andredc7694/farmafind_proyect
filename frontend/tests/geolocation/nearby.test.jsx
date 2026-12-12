// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createGeolocationClient } from '../../src/geolocation/geolocation-client.js';

const empty = { farmacias: [], pagina: 1, aviso: 'Precio y disponibilidad referenciales; confirma existencias con la farmacia.' };

describe('F07 cliente: privacidad de coordenadas', () => {
  it('GET solo envía ciudad y POST transporta coordenadas exclusivamente en el cuerpo', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => empty });
    const client = createGeolocationClient(fetcher);
    await client.searchCity({ city: 'lima' });
    await client.searchNearby({ latitude: -12.04, longitude: -77.03, radiusKm: 2 });
    expect(fetcher.mock.calls[0][0]).toContain('ciudad=lima');
    expect(fetcher.mock.calls[0][0]).not.toContain('latitud');
    expect(fetcher.mock.calls[1][0]).toBe('/api/v1/geolocalizacion/consultas');
    expect(fetcher.mock.calls[1][1]).toMatchObject({ method: 'POST', cache: 'no-store', credentials: 'omit' });
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ latitud: -12.04, longitud: -77.03 });
    await expect(client.searchCity({ city: '-12.04,-77.03' })).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
