/**
 * Spec 030 (F09.1 — D-02 A): Proveedor de mapa configurable por variables de entorno.
 * - Por defecto: OpenStreetMap con atribución visible «© OpenStreetMap contributors» y Huamanga por defecto.
 * - Los mosaicos solo se cargan tras el clic informado del visitante.
 */
const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};

export const DEFAULT_MAP_CITY = Object.freeze({
  name: (env.VITE_MAP_DEFAULT_CITY || 'Huamanga').trim() || 'Huamanga',
  latitude: -13.1588,
  longitude: -74.2239,
});

export function buildMapSource(overrides = env) {
  const provider = String(overrides.VITE_MAP_PROVIDER || 'osm').trim().toLowerCase();
  const customTiles = String(overrides.VITE_MAP_TILE_URL || '').trim();
  const tiles = customTiles.startsWith('https://')
    ? customTiles
    : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const attribution = String(overrides.VITE_MAP_ATTRIBUTION || '© OpenStreetMap contributors').trim()
    || '© OpenStreetMap contributors';

  return Object.freeze({
    provider,
    name: provider === 'osm' ? 'OpenStreetMap' : provider,
    tiles,
    attribution,
    copyright: 'https://www.openstreetmap.org/copyright',
    privacy: 'https://osmfoundation.org/wiki/Privacy_Policy',
    maxZoom: 19,
    defaultCity: DEFAULT_MAP_CITY,
  });
}

export const F07_MAP_SOURCE = buildMapSource(env);
