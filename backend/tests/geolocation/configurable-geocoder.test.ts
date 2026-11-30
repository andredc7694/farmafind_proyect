import { describe, expect, it, vi } from 'vitest';
import { selectGeocoder } from '../../src/modules/farmacias/infrastructure/configurable-geocoder.js';
import { HUAMANGA_DEFAULT_CENTER } from '../../src/modules/farmacias/infrastructure/mock-geocoder.js';
import { loadExternalServicesConfig } from '../../src/shared/external-services/config.js';
import { InMemoryDailyQuotaStore, RedisDailyQuotaStore, type RedisLikeClient } from '../../src/shared/external-services/daily-quota.js';

function createSharedRedis(): RedisLikeClient {
  const counts = new Map<string, number>();
  const strings = new Map<string, string>();
  const locks = new Set<string>();
  return {
    isOpen: true,
    async incrBy(key, amount) {
      const next = (counts.get(key) ?? 0) + amount;
      counts.set(key, next);
      return next;
    },
    async expireAt() { return 1; },
    async set(key, value, options) {
      if (options?.NX) {
        if (locks.has(key)) return null;
        locks.add(key);
        return 'OK';
      }
      strings.set(key, value);
      return 'OK';
    },
    async get(key) { return strings.get(key) ?? null; },
  };
}

describe('Spec 030 — Mapas/Nominatim con 1 req/s compartida, User-Agent y respaldo Huamanga (T007-T009)', () => {
  it('en modo mock por defecto responde Huamanga con 0 llamadas externas', async () => {
    const fetchMock = vi.fn();
    const cfg = loadExternalServicesConfig({});
    const geocoder = selectGeocoder(cfg.maps, new InMemoryDailyQuotaStore(), fetchMock);
    const match = await geocoder.search('Jr. Asamblea 120', 'Huamanga');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(match?.etiqueta).toContain('Huamanga');
    expect(HUAMANGA_DEFAULT_CENTER.ciudad).toBe('Huamanga');
  });

  it('envía User-Agent con correo de contacto, aplica 1 req/s compartida entre instancias y usa caché 24h', async () => {
    const sharedRedis = createSharedRedis();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ lat: '-13.1601', lon: '-74.2234', display_name: 'Jr. Asamblea 120, Huamanga, Perú' }],
    });
    const cfg = loadExternalServicesConfig({
      FARMAFIND_MAPS_PROVIDER: 'osm',
      FARMAFIND_NOMINATIM_CONTACT_EMAIL: 'contacto@farmafind.example',
      FARMAFIND_MAPS_DAILY_LIMIT: '500',
    });

    const instanceA = selectGeocoder(cfg.maps, new RedisDailyQuotaStore(sharedRedis), fetchMock);
    const instanceB = selectGeocoder(cfg.maps, new RedisDailyQuotaStore(sharedRedis), fetchMock);

    // 1) Primera consulta -> llama a Nominatim con User-Agent con correo de contacto
    const res1 = await instanceA.search('Jr. Asamblea 120', 'Huamanga');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers['User-Agent']).toBe('FarmaFind/1.0 (contacto@farmafind.example)');
    expect(res1?.etiqueta).toBe('Jr. Asamblea 120, Huamanga, Perú');

    // 2) Misma consulta en instancia B -> sale de caché compartida Redis sin llamar a Nominatim
    const resCached = await instanceB.search('Jr. Asamblea 120', 'Huamanga');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(resCached?.etiqueta).toBe('Jr. Asamblea 120, Huamanga, Perú');

    // 3) Otra dirección dentro del mismo segundo desde instancia B -> bloqueada por 1 req/s compartida, cae a simulado
    const resThrottled = await instanceB.search('Av. Mariscal Cáceres 450', 'Huamanga');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(resThrottled?.etiqueta).toContain('(simulado)');
  });

  it('cae automáticamente a MockGeocoder si Nominatim falla por timeout o error', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('TimeoutError'));
    const cfg = loadExternalServicesConfig({ FARMAFIND_MAPS_PROVIDER: 'osm' });
    const geocoder = selectGeocoder(cfg.maps, new InMemoryDailyQuotaStore(), fetchMock);
    const res = await geocoder.search('Jr. 28 de Julio 100', 'Huamanga');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res?.etiqueta).toContain('(simulado)');
  });
});
