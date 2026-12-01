export function validateFrontend(env) {
  const mode = env.VITE_APP_MODE;
  if (mode !== 'bootstrap' && mode !== 'production') {
    throw new Error('VITE_APP_MODE: modo inválido o ausente');
  }
  const allowed = new Set([
    'VITE_APP_MODE',
    'VITE_API_BASE_URL',
    'VITE_PUBLIC_SEARCH_PATH',
    'VITE_MAP_PROVIDER',
    'VITE_MAP_TILE_URL',
    'VITE_MAP_ATTRIBUTION',
    'VITE_MAP_DEFAULT_CITY',
    'VITE_SEARCH_PLACES_SCOPE',
  ]);
  for (const key of Object.keys(env)) {
    if (key.startsWith('VITE_') && !allowed.has(key)) throw new Error(`${key}: no permitido`);
  }
  if (env.VITE_PUBLIC_SEARCH_PATH !== undefined && env.VITE_PUBLIC_SEARCH_PATH !== '/api/v1/busquedas') {
    throw new Error('VITE_PUBLIC_SEARCH_PATH: ruta pública inválida');
  }
  const apiBaseUrl = env.VITE_API_BASE_URL ?? '';
  if (apiBaseUrl && (!/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/i.test(apiBaseUrl) || apiBaseUrl.endsWith('/'))) {
    throw new Error('VITE_API_BASE_URL: use una URL HTTPS sin ruta ni barra final');
  }
  if (mode === 'production' && !apiBaseUrl) {
    throw new Error('VITE_API_BASE_URL: requerido en producción (por ejemplo https://api.farmafind.click)');
  }
  const scope = env.VITE_SEARCH_PLACES_SCOPE ?? 'huamanga';
  if (scope !== 'huamanga' && scope !== 'peru') {
    throw new Error('VITE_SEARCH_PLACES_SCOPE: use huamanga o peru');
  }
  return {
    VITE_APP_MODE: mode,
    VITE_SEARCH_PLACES_SCOPE: scope,
    ...(env.VITE_API_BASE_URL === undefined ? {} : { VITE_API_BASE_URL: apiBaseUrl }),
    ...(env.VITE_PUBLIC_SEARCH_PATH === undefined ? {} : { VITE_PUBLIC_SEARCH_PATH: '/api/v1/busquedas' }),
  };
}
