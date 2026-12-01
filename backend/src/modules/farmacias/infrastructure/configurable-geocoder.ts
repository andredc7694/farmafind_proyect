import type { AddressMatch, GeocoderPort, ReverseMatch, SearchArea } from '../application/address-suggestions.js';
import type { MapsServiceConfig } from '../../../shared/external-services/config.js';
import type { DailyQuotaStore } from '../../../shared/external-services/daily-quota.js';
import { MockGeocoder } from './mock-geocoder.js';
import { NominatimGeocoder } from './nominatim-geocoder.js';

type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/**
 * Envoltorio multi-instancia sobre un geocodificador real (D-02 A / D-03 A / D-04 A):
 * - Caché compartida en Redis (24 h por defecto).
 * - Máximo 1 petición por segundo compartida entre instancias (Nominatim).
 * - Cuota diaria compartida (500 consultas/día por defecto).
 * - Caída automática a MockGeocoder ante timeout, error HTTP, límite 1 req/s, cuota agotada o fallo de Redis.
 */
export class GuardedGeocoder implements GeocoderPort {
  constructor(
    private readonly primary: GeocoderPort,
    private readonly fallback: GeocoderPort,
    private readonly quota: DailyQuotaStore,
    private readonly options: { readonly dailyLimit: number; readonly cacheTtlSeconds: number }
  ) {}

  async search(address: string, city: string, area: SearchArea | null = null): Promise<AddressMatch | null> {
    const cacheKey = `maps:s:${address.toLowerCase().trim()}|${city.toLowerCase().trim()}|${area ? `${area.latitude},${area.longitude}` : '-'}`;
    const cached = await this.quota.getCachedJson<AddressMatch>(cacheKey);
    if (cached) return cached;

    const slot = await this.quota.acquireSecondSlot('maps', 1000);
    if (!slot) return this.fallback.search(address, city, area);

    const decision = await this.quota.consume('maps', 'requests', 1, this.options.dailyLimit);
    if (!decision.allowed) return this.fallback.search(address, city, area);

    try {
      const result = await this.primary.search(address, city, area);
      if (result) {
        await this.quota.setCachedJson(cacheKey, result, this.options.cacheTtlSeconds);
        return result;
      }
      return this.fallback.search(address, city, area);
    } catch {
      return this.fallback.search(address, city, area);
    }
  }

  async reverse(latitude: number, longitude: number): Promise<ReverseMatch | null> {
    const cacheKey = `maps:r:${latitude.toFixed(5)},${longitude.toFixed(5)}`;
    const cached = await this.quota.getCachedJson<ReverseMatch>(cacheKey);
    if (cached) return cached;

    const slot = await this.quota.acquireSecondSlot('maps', 1000);
    if (!slot) return this.fallback.reverse(latitude, longitude);

    const decision = await this.quota.consume('maps', 'requests', 1, this.options.dailyLimit);
    if (!decision.allowed) return this.fallback.reverse(latitude, longitude);

    try {
      const result = await this.primary.reverse(latitude, longitude);
      if (result) {
        await this.quota.setCachedJson(cacheKey, result, this.options.cacheTtlSeconds);
        return result;
      }
      return this.fallback.reverse(latitude, longitude);
    } catch {
      return this.fallback.reverse(latitude, longitude);
    }
  }
}

export function selectGeocoder(
  config: MapsServiceConfig,
  quota: DailyQuotaStore,
  fetchImpl?: FetchLike
): GeocoderPort {
  const mock = new MockGeocoder();
  if (config.provider !== 'osm') {
    return mock;
  }
  const nominatim = new NominatimGeocoder(fetchImpl, config.timeoutMs, config.contactEmail);
  return new GuardedGeocoder(nominatim, mock, quota, {
    dailyLimit: config.dailyLimit,
    cacheTtlSeconds: config.cacheTtlSeconds,
  });
}
