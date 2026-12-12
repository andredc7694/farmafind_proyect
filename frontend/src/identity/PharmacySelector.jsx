import React from 'react';
import { Building2, Check } from 'lucide-react';

/**
 * Presentation only: the API supplies the current, authorized pharmacy list.
 * F082-FR-014 / Spec 037 (Fase 3 · T022): sin farmacias no se muestra nada (cliente, revisor);
 * aparece con diseño Arctic Cyan cuando la lista trae al menos una.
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
  if (status === 'expired') return <p className="notice" role="status">Tu sesión expiró. Inicia sesión nuevamente.</p>;
  if (status === 'denied') return <p className="notice-error" role="status">No se pudo acceder a las farmacias autorizadas.</p>;
  if (pharmacies.length === 0) return emptyNotice ? <p className="notice" role="status">{emptyNotice}</p> : null;

  return (
    <section className="card" aria-labelledby="pharmacy-selector-title">
      <div className="section-title-row">
        <Building2 size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="pharmacy-selector-title">Selecciona tu farmacia</h2>
      </div>
      <ul className="pharmacy-choices">
        {pharmacies.map(({ pharmacyId, pharmacyName }) => {
          const isActive = activePharmacyId === pharmacyId;
          return (
            <li key={pharmacyId}>
              <button
                type="button"
                className={isActive ? 'pharmacy-choice is-active' : 'secondary-button pharmacy-choice'}
                aria-current={isActive ? 'true' : undefined}
                disabled={selectingPharmacyId !== null}
                onClick={() => onSelect(pharmacyId)}
              >
                {isActive && <Check size={16} strokeWidth={2.4} aria-hidden="true" />}
                <span>{pharmacyName}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
