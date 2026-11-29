import { HUAMANGA_DISTRICTS, fold } from '../search/search-places.js';

/**
 * F08.3 (FR-009, FR-010, D-05 A): listas de ubicación escritas en el frontend, sin backend.
 * Los 16 distritos de Huamanga se importan de `search/search-places.js` (F03.1); nunca se duplican.
 */
export const PERU_DEPARTMENTS = Object.freeze([
  'Amazonas', 'Áncash', 'Apurímac', 'Arequipa', 'Ayacucho', 'Cajamarca', 'Callao', 'Cusco',
  'Huancavelica', 'Huánuco', 'Ica', 'Junín', 'La Libertad', 'Lambayeque', 'Lima', 'Loreto',
  'Madre de Dios', 'Moquegua', 'Pasco', 'Piura', 'Puno', 'San Martín', 'Tacna', 'Tumbes', 'Ucayali',
]);

export const AYACUCHO_PROVINCES = Object.freeze([
  'Huamanga', 'Cangallo', 'Huanca Sancos', 'Huanta', 'La Mar', 'Lucanas',
  'Parinacochas', 'Páucar del Sara Sara', 'Sucre', 'Víctor Fajardo', 'Vilcas Huamán',
]);

export const HUAMANGA_DISTRICT_NAMES = Object.freeze(HUAMANGA_DISTRICTS.map(place => place.name));

/** Busca coincidencia sin mayúsculas ni tildes; devuelve el valor canónico de la lista o null. */
export function matchAddressOption(value, options) {
  const key = fold(value);
  if (!key) return null;
  return options.find(option => fold(option) === key) ?? null;
}

export const isAyacuchoDepartment = department => fold(department) === 'ayacucho';
export const isHuamangaProvince = (department, province) => isAyacuchoDepartment(department) && fold(province) === 'huamanga';

/**
 * D-05 A: al abrir una solicitud guardada para editar, si un valor coincide con la lista salvo mayúsculas
 * o tildes (p. ej. «HUAMANGA», «JESUS NAZARENO»), se muestra elegido con la escritura de la lista; si no
 * coincide con ninguna opción, se conserva tal cual para no perder datos.
 */
export function normalizeAddressForForm({ departamento = '', provincia = '', distrito = '' }) {
  const depRaw = String(departamento ?? '').trim();
  const provRaw = String(provincia ?? '').trim();
  const distRaw = String(distrito ?? '').trim();
  const dep = matchAddressOption(depRaw, PERU_DEPARTMENTS) ?? depRaw;
  const prov = isAyacuchoDepartment(dep) ? (matchAddressOption(provRaw, AYACUCHO_PROVINCES) ?? provRaw) : provRaw;
  const dist = isHuamangaProvince(dep, prov) ? (matchAddressOption(distRaw, HUAMANGA_DISTRICT_NAMES) ?? distRaw) : distRaw;
  return { departamento: dep, provincia: prov, distrito: dist };
}
