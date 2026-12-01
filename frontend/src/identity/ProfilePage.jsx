import React, { useEffect, useState } from 'react';
import { createSessionClient } from './session-client.js';
import { Profile } from './Profile.jsx';
import { MfaEnroll } from './MfaEnroll.jsx';
import { createPharmacyApplicationClient } from '../pharmacies/application-client.js';
import { createPlatformLocationClient } from '../geolocation/my-pharmacy-clients.js';
import { createCatalogProposalsClient } from '../inventory/catalog-proposals-client.js';

const defaultSession = createSessionClient();

/**
 * ¿Es revisor DE LA PLATAFORMA? Mismas comprobaciones que «Revisar solicitudes», «Revisar ubicaciones»
 * y «Revisar catálogo» (F02.2 D-15 A: catalog_review_access() = LISTO o FALTA_SEGUNDO_FACTOR).
 * Un permiso delegado de farmacia no cuenta. El servidor sigue autorizando el alta del segundo factor.
 */
export async function isPlatformReviewer({
  applications = createPharmacyApplicationClient(), locations = createPlatformLocationClient(),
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

/** F071-FR-009 y F08.2: «Mi perfil» único para todas las cuentas; «Verificación en dos pasos» visible para cualquier cuenta con rol de plataforma. */
export function ProfilePage({ sessionClient = defaultSession, reviewerCheck = isPlatformReviewer }) {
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
      if (ready && value?.mfaRequirement) {
        setReviewer(true);
      } else if (ready) {
        Promise.resolve().then(() => reviewerCheck()).then(result => { if (current) setReviewer(result === true); })
          .catch(() => { if (current) setReviewer(false); });
      }
    }).catch(() => { if (current) setState('anonymous'); });
    return () => { current = false; };
  }, [sessionClient, reviewerCheck]);
  return <main className="page-stack profile-page">
    <h1>Mi perfil</h1>
    {state === 'loading' && <p role="status">Cargando tu perfil…</p>}
    {state === 'anonymous' && <p role="status">Inicia sesión para ver tu perfil. <a href="/identity">Entrar o crear cuenta</a></p>}
    {state === 'ready' && <Profile onSessionClosed={() => window.location.assign('/identity')} />}
    {state === 'ready' && reviewer && <MfaEnroll mode="enroll" api={sessionClient} alreadyActive={mfaRequirement === 'ACTIVE'}
      onDone={() => { setMfaRequirement('ACTIVE'); window.dispatchEvent(new Event('farmafind:session-changed')); }} />}
  </main>;
}
