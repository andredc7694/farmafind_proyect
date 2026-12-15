/**
 * Leaflet calcula su tamaño al crearse: si el contenedor cambia después (la barra lateral termina de
 * maquetarse, se alterna Lista/Mapa, aparece una tipografía), solo se pinta una parte y el resto queda gris.
 * Esta función llama a `invalidateSize()` tras el primer pintado y en cada cambio de tamaño del contenedor.
 * Devuelve una función que desconecta todo; debe llamarse al desmontar.
 */
export function watchMapSize(map, element) {
  let stopped = false;
  const refresh = () => { if (!stopped) map.invalidateSize?.(); };
  const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(refresh) : null;
  const observer = typeof ResizeObserver === 'function' && element ? new ResizeObserver(refresh) : null;
  observer?.observe(element);
  return () => {
    stopped = true; observer?.disconnect();
    if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
  };
}
