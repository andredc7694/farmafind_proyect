import React, { useEffect, useState } from 'react';
import { PrivatePharmacyProfile } from './PrivatePharmacyProfile.jsx';
import { LocationAdmin } from '../geolocation/LocationAdmin.jsx';
import { OpeningHoursEditor } from '../geolocation/OpeningHours.jsx';

/**
 * F071-FR-001 / Spec 037 (Fase 4 · T028): pestaña «Mi farmacia». Reúne contacto (edición inmediata),
 * dirección y ubicación (revisadas por FarmaFind) y horario. Cada bloque aparece solo con su capacidad.
 */
export function MyPharmacy({ pharmacyId, codes = [] }) {
  const canProfile = codes.includes('pharmacy.profile.read');
  const [profile, setProfile] = useState(null);
  useEffect(() => { setProfile(null); }, [pharmacyId, canProfile]);

  return (
    <div className="page-stack my-pharmacy">
      <div className="panel-section-head">
        <div>
          <h2>Mi farmacia</h2>
          <p className="card-hint">
            Actualiza el contacto operativo, la ubicación en el mapa y el horario semanal que ven tus clientes.
          </p>
        </div>
      </div>
      {canProfile && <PrivatePharmacyProfile pharmacyId={pharmacyId} capabilities={codes} onLoaded={setProfile} />}
      <LocationAdmin pharmacyId={pharmacyId} delegationCodes={codes} suggestedProfile={canProfile ? profile : null} />
      {canProfile && <OpeningHoursEditor pharmacyId={pharmacyId} canWrite={codes.includes('pharmacy.profile.write')} />}
    </div>
  );
}
