import React, { useEffect, useState } from 'react';
import { createSessionClient } from './session-client.js';
import { Profile } from './Profile.jsx';
import { MfaEnroll } from './MfaEnroll.jsx';
import { createPharmacyApplicationClient } from '../pharmacies/application-client.js';
import { createPlatformLocationClient } from '../geolocation/my-pharmacy-clients.js';

const defaultSession = createSessionClient();

/**
 * ¿Es revisor DE LA PLATAFORMA? Mismas comprobaciones que los enlaces «Revisar solicitudes» y «Revisar ubicaciones»
 * (rutas /platform/**). Un permiso delegado de farmacia (p. ej. GEO_LOCATION_REVIEW) no cuenta. Solo decide qué se
 * muestra: el servidor sigue autorizando el alta del segundo factor (F082-FR-015/016, D-01 A).
 */
export async function isPlatformReviewer({
  applications = createPharmacyApplicationClient(), locations = createPlatformLocationClient(),
} = {}) {
  const [review, location] = await Promise.allSettled([
    Promise.resolve().then(() => applications.canReview()), Promise.resolve().then(() => locations.canReview())]);
  return review.status === 'fulfilled' || (location.status === 'fulfilled' && location.value === true);
}

/** F071-FR-009 y F08.2: «Mi perfil» único para todas las cuentas; la tarjeta «Seguridad» solo para revisores de la plataforma. */
export function ProfilePage({ sessionClient = defaultSession, reviewerCheck = isPlatformReviewer }) {
  const [state, setState] = useState('loading');
  const [reviewer, setReviewer] = useState(false);
  useEffect(() => {
    let current = true;
    sessionClient.session().then(value => {
      if (!current) return;
      const ready = Boolean(value && !value.restriction);
      setState(ready ? 'ready' : 'anonymous');
      if (ready) Promise.resolve().then(() => reviewerCheck()).then(result => { if (current) setReviewer(result === true); })
        .catch(() => { if (current) setReviewer(false); });
    }).catch(() => { if (current) setState('anonymous'); });
    return () => { current = false; };
  }, [sessionClient, reviewerCheck]);
  return <main className="page-stack profile-page">
    <h1>Mi perfil</h1>
    {state === 'loading' && <p role="status">Cargando tu perfil…</p>}
    {state === 'anonymous' && <p role="status">Inicia sesión para ver tu perfil. <a href="/identity">Entrar o crear cuenta</a></p>}
    {state === 'ready' && <Profile onSessionClosed={() => window.location.assign('/identity')} />}
    {state === 'ready' && reviewer && <MfaEnroll mode="enroll" api={sessionClient} />}
  </main>;
}
