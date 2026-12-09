const refPrice = offer => offer.precioUnitarioRefCentavos ?? offer.precioReferencialCentavos;

/** F08.1 / Spec 036c: ofertas comparables derivadas de los resultados ya recibidos (ordenadas por precio unitario de referencia). */
export function comparableFor(offer, offers) {
  return offers
    .filter(other => other !== offer && other.medicamento.id === offer.medicamento.id && other.farmacia.id !== offer.farmacia.id)
    .map(other => ({
      pharmacy: other.farmacia.nombre,
      priceCents: other.precioReferencialCentavos,
      unitRefCents: refPrice(other),
      checkedAt: other.ultimaRevision,
    }))
    .sort((a, b) => a.unitRefCents - b.unitRefCents || a.priceCents - b.priceCents || a.pharmacy.localeCompare(b.pharmacy, 'es'));
}

/** Diferencia de precio frente a la oferta más barata del mismo medicamento (en céntimos; 0 = es la más barata). */
export function priceGapCents(offer, offers) {
  const same = offers.filter(other => other.medicamento.id === offer.medicamento.id).map(other => other.precioReferencialCentavos);
  return same.length ? offer.precioReferencialCentavos - Math.min(...same) : 0;
}
