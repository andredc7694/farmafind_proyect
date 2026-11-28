import React from 'react';

/**
 * Presentation only: the API supplies the current, authorized pharmacy list.
 * F082-FR-014: sin farmacias no se muestra nada (cliente, revisor); aparece sola cuando la lista trae al menos una.
 * `emptyNotice` permite un aviso corto en áreas que solo sirven con farmacia (Inventario, Ubicación).
 */
export function PharmacySelector({
  pharmacies = [],
  activePharmacyId = null,
  selectingPharmacyId = null,
  status = 'ready',
  onSelect,
  emptyNotice = null,
}) {
  if (status === 'loading') return null;
  if (status === 'expired') return <p role="status">Tu sesión expiró. Inicia sesión nuevamente.</p>;
  if (status === 'denied') return <p role="status">No se pudo acceder a las farmacias autorizadas.</p>;
  if (pharmacies.length === 0) return emptyNotice ? <p role="status">{emptyNotice}</p> : null;

  return <section aria-labelledby="pharmacy-selector-title">
    <h2 id="pharmacy-selector-title">Selecciona tu farmacia</h2>
    <ul className="pharmacy-choices">
      {pharmacies.map(({ pharmacyId, pharmacyName }) => <li key={pharmacyId}>
        <button
          type="button"
          aria-current={activePharmacyId === pharmacyId ? 'true' : undefined}
          disabled={selectingPharmacyId !== null}
          onClick={() => onSelect(pharmacyId)}
        >{pharmacyName}</button>
      </li>)}
    </ul>
  </section>;
}
