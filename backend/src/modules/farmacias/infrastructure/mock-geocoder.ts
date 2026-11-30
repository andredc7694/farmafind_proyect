import type { AddressMatch, GeocoderPort, ReverseMatch, SearchArea } from '../application/address-suggestions.js';

export const HUAMANGA_DEFAULT_CENTER = Object.freeze({
  ciudad: 'Huamanga',
  latitud: -13.1588,
  longitud: -74.2239,
});

const HUAMANGA_REFERENCES: readonly { readonly match: string; readonly lat: number; readonly lon: number; readonly label: string }[] = [
  { match: 'asamblea', lat: -13.1602, lon: -74.2235, label: 'Jr. Asamblea, Huamanga, Ayacucho, Perú (simulado)' },
  { match: 'caceres', lat: -13.1585, lon: -74.221, label: 'Av. Mariscal Cáceres, Huamanga, Ayacucho, Perú (simulado)' },
  { match: '28 de julio', lat: -13.1618, lon: -74.2248, label: 'Jr. 28 de Julio, Huamanga, Ayacucho, Perú (simulado)' },
  { match: 'libertadores', lat: -13.1552, lon: -74.2264, label: 'Av. Los Libertadores, Huamanga, Ayacucho, Perú (simulado)' },
];

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/**
 * Geocodificador simulado (costo US$0, cero llamadas externas).
 * Usa Huamanga (Ayacucho) por defecto y sirve como respaldo automático ante caída o cuota agotada.
 */
export class MockGeocoder implements GeocoderPort {
  async search(address: string, city: string, area?: SearchArea | null): Promise<AddressMatch | null> {
    const normAddress = normalize(address);
    const known = HUAMANGA_REFERENCES.find(item => normAddress.includes(item.match));
    if (known) {
      return { latitud: known.lat, longitud: known.lon, etiqueta: known.label };
    }
    const lat = area?.latitude ?? HUAMANGA_DEFAULT_CENTER.latitud;
    const lon = area?.longitude ?? HUAMANGA_DEFAULT_CENTER.longitud;
    const labelCity = city.trim() || HUAMANGA_DEFAULT_CENTER.ciudad;
    return {
      latitud: lat,
      longitud: lon,
      etiqueta: `${address.trim()}, ${labelCity}, Perú (simulado)`.slice(0, 240),
    };
  }

  async reverse(_latitude: number, _longitude: number): Promise<ReverseMatch | null> {
    return {
      calle: 'Jr. Asamblea',
      ciudad: HUAMANGA_DEFAULT_CENTER.ciudad,
    };
  }
}
