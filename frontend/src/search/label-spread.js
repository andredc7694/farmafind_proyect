const LABEL_WIDTH = 64; const LABEL_HEIGHT = 22; const GAP = 2;

/**
 * Etiquetas de precio de farmacias muy cercanas: cada etiqueta que choca con otra ya colocada sube lo
 * justo para quedar encima sin taparla. Recibe puntos en píxeles del contenedor y devuelve, para cada uno,
 * cuántos píxeles debe subir su etiqueta (0 si no choca). Se procesa de abajo hacia arriba para ser estable.
 */
export function spreadLabels(points) {
  const order = points.map((point, index) => ({ ...point, index })).sort((a, b) => b.y - a.y || a.index - b.index);
  const placed = []; const lifts = new Array(points.length).fill(0);
  for (const item of order) {
    let top = item.y; let moved = true;
    for (let guard = 0; moved && guard < 50; guard += 1) {
      moved = false;
      for (const other of placed) {
        if (Math.abs(item.x - other.x) < LABEL_WIDTH && Math.abs(top - other.top) < LABEL_HEIGHT + GAP) {
          top = other.top - (LABEL_HEIGHT + GAP); moved = true; break;
        }
      }
    }
    placed.push({ x: item.x, top }); lifts[item.index] = item.y - top;
  }
  return lifts;
}
