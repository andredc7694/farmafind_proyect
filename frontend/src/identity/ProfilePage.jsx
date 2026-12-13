import React, { useEffect, useState } from 'react';
import { createSessionClient } from './session-client.js';
import { Profile } from './Profile.jsx';
import { MfaEnroll } from './MfaEnroll.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { createPharmacyApplicationClient } from '../pharmacies/application-client.js';
import { createPlatformLocationClient } from '../geolocation/my-pharmacy-clients.js';
import { createCatalogProposalsClient } from '../inventory/catalog-proposals-client.js';

const defaultSession = createSessionClient();
const roleLabels = { DUENO: 'Dueño de farmacia', ADMINISTRADOR: 'Administrador de farmacia', TRABAJADOR: 'Trabajador de farmacia' };

/**
 * ¿Es revisor DE LA PLATAFORMA? Mismas comprobaciones que «Revisar solicitudes», «Revisar ubicaciones»
 * y «Revisar catálogo» (F02.2 D-15 A: catalog_review_access() = LISTO o FALTA_SEGUNDO_FACTOR).
 * Un permiso delegado de farmacia no cuenta. El servidor sigue autorizando el alta del segundo factor.
 */
export async function isPlatformReviewer({
  applications = createPharmacyApplicationClient(),
  locations = createPlatformLocationClient(),
  catalog = createCatalogProposalsClient(),
} = {}) {
  const [review, location, catalogAccess] = await Promise.allSettled([
    Promise.resolve().then(() => applications.canReview()),
    Promise.resolve().then(() => locations.canReview()),
    Promise.resolve().then(() => catalog.reviewAccess()),
  ]);
  const hasCatalog = catalogAccess.status === 'fulfilled'
    && (catalogAccess.value?.estado === 'LISTO' || catalogAccess.value?.estado === 'FALTA_SEGUNDO_FACTOR');
  return review.status === 'fulfilled' || (location.status === 'fulfilled' && location.value === true) || hasCatalog;
}

/**
 * F071-FR-009 / F08.2 / Spec 037 (Fase 3 · T021): «Mi perfil» único con esqueletos y tarjeta 2FA para revisores.
 */
export function ProfilePage({ sessionClient = defaultSession, reviewerCheck = isPlatformReviewer }) {
  const [pharmacyRoles, setPharmacyRoles] = useState([]);
  const [state, setState] = useState('loading');
  const [reviewer, setReviewer] = useState(false);
  const [mfaRequirement, setMfaRequirement] = useState(null);

  useEffect(() => {
    let current = true;
    sessionClient.session().then(value => {
      if (!current) return;
      const ready = Boolean(value && !value.restriction);
      setState(ready ? 'ready' : 'anonymous');
      setMfaRequirement(value?.mfaRequirement ?? null);
      if (ready && sessionClient.memberships) {
        sessionClient.memberships().then(memberships => {
          if (current) setPharmacyRoles([...new Set(memberships.map(item => roleLabels[item.roleCode]).filter(Boolean))]);
        }).catch(() => {});
      }
      if (ready && value?.mfaRequirement) {
        setReviewer(true);
      } else if (ready) {
        Promise.resolve().then(() => reviewerCheck()).then(result => { if (current) setReviewer(result === true); })
          .catch(() => { if (current) setReviewer(false); });
      }
    }).catch(() => { if (current) setState('anonymous'); });
    return () => { current = false; };
  }, [sessionClient, reviewerCheck]);

  return (
    <main className="page-stack profile-page">
      <header className="page-intro">
        <p className="eyebrow">Mi cuenta</p>
        <h1>Mi perfil</h1>
      </header>
      {state === 'loading' && (
        <>
          <SkeletonCard lines={4} />
          <p role="status" className="visually-hidden">Cargando tu perfil…</p>
        </>
      )}
      {state === 'anonymous' && (
        <section className="card">
          <p role="status">Inicia sesión para ver tu perfil.</p>
          <div className="card-actions">
            <a className="button-link" href="/identity">Entrar o crear cuenta</a>
          </div>
        </section>
      )}
      {state === 'ready' && (
        <Profile
          roles={reviewer ? [...pharmacyRoles, 'Rol de plataforma'] : pharmacyRoles}
          onSessionClosed={() => window.location.assign('/identity')}
          security={reviewer && (
            <MfaEnroll
              mode="enroll"
              api={sessionClient}
              alreadyActive={mfaRequirement === 'ACTIVE'}
              onDone={() => {
                setMfaRequirement('ACTIVE');
                window.dispatchEvent(new Event('farmafind:session-changed'));
              }}
            />
          )}
        />
      )}
    </main>
  );
}
