import React, { useEffect, useState } from 'react';
import { createSessionClient } from './session-client.js';
import { Profile } from './Profile.jsx';
import { MfaEnroll } from './MfaEnroll.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { createPharmacyApplicationClient } from '../pharmacies/application-client.js';
import { createPlatformLocationClient } from '../geolocation/my-pharmacy-clients.js';
import { createCatalogProposalsClient } from '../inventory/catalog-proposals-client.js';
import { createPharmacySuspensionClient } from '../pharmacies/suspension-client.js';
import { createStaffClient } from './staff-client.js';
import { adminNavigationFor, actorKind } from '../app/navigation.js';

const defaultSession = createSessionClient();
const defaultSuspension = createPharmacySuspensionClient();
const defaultStaff = createStaffClient();

/**
 * ¿Es revisor DE LA PLATAFORMA? Mismas comprobaciones que «Revisar solicitudes», «Revisar ubicaciones»
 * y «Revisar catálogo» (F02.2 D-15 A: catalog_review_access() = LISTO o FALTA_SEGUNDO_FACTOR).
 * Un permiso delegado de farmacia no cuenta. El servidor sigue autorizando el alta del segundo factor.
 */
export async function platformAccessFor({
  applications = createPharmacyApplicationClient(),
  locations = createPlatformLocationClient(),
  catalog = createCatalogProposalsClient(),
  suspension = defaultSuspension,
} = {}) {
  const [review, manage, location, catalogAccess] = await Promise.allSettled([
    Promise.resolve().then(() => applications.canReview()),
    Promise.resolve().then(() => suspension.canManagePharmacies()),
    Promise.resolve().then(() => locations.canReview()),
    Promise.resolve().then(() => catalog.reviewAccess()),
  ]);
  return {
    canReview: review.status === 'fulfilled',
    canManagePharmacies: manage.status === 'fulfilled' && manage.value === true,
    canReviewLocations: location.status === 'fulfilled' && location.value === true,
    canReviewCatalog: catalogAccess.status === 'fulfilled'
      && (catalogAccess.value?.estado === 'LISTO' || catalogAccess.value?.estado === 'FALTA_SEGUNDO_FACTOR'),
  };
}

export async function isPlatformReviewer(options) {
  const access = await platformAccessFor(options);
  return Object.values(access).some(Boolean);
}

function rolesFor(memberships, adminAccess, mfaRequirement) {
  const roles = new Set();
  if (memberships.some(item => item.roleCode === 'DUENO')) roles.add('Dueño');
  if (memberships.some(item => ['ADMINISTRADOR', 'TRABAJADOR'].includes(item.roleCode))) roles.add('Personal de farmacia');
  if (mfaRequirement || Object.values(adminAccess).some(Boolean)) roles.add('Administración');
  if (roles.size === 0) roles.add('Cliente');
  return [...roles];
}

/**
 * F071-FR-009 / F08.2 / Spec 037 (Fase 3 · T021): «Mi perfil» único con esqueletos y tarjeta 2FA para revisores.
 */
export function ProfilePage({
  sessionClient = defaultSession,
  reviewerCheck,
  platformAccessCheck = platformAccessFor,
  invitationClient = defaultStaff,
}) {
  const [memberships, setMemberships] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [adminAccess, setAdminAccess] = useState({ canReview: false, canManagePharmacies: false, canReviewLocations: false, canReviewCatalog: false });
  const [state, setState] = useState('loading');
  const [reviewer, setReviewer] = useState(false);
  const [mfaRequirement, setMfaRequirement] = useState(null);

  useEffect(() => {
    let current = true;
    async function loadAccount() {
      try {
        const value = await sessionClient.session();
        if (!current) return;
        const ready = Boolean(value && !value.restriction);
        setMfaRequirement(value?.mfaRequirement ?? null);
        if (!ready) { setState('anonymous'); return; }

        const [membershipResult, invitationResult, accessResult, reviewerResult] = await Promise.allSettled([
          sessionClient.memberships ? sessionClient.memberships() : Promise.resolve([]),
          invitationClient.listMine ? invitationClient.listMine() : Promise.resolve([]),
          platformAccessCheck(),
          reviewerCheck ? reviewerCheck() : Promise.resolve(null),
        ]);
        if (!current) return;
        const ownMemberships = membershipResult.status === 'fulfilled' && Array.isArray(membershipResult.value)
          ? membershipResult.value : [];
        const ownInvitations = invitationResult.status === 'fulfilled' && Array.isArray(invitationResult.value)
          ? invitationResult.value : [];
        const access = accessResult.status === 'fulfilled' && accessResult.value && typeof accessResult.value === 'object'
          ? accessResult.value : {};
        const isReviewer = reviewerResult.status === 'fulfilled' && reviewerResult.value === true;
        setMemberships(ownMemberships);
        setInvitations(ownInvitations);
        setAdminAccess(access);
        setReviewer(Boolean(value.mfaRequirement) || isReviewer || Object.values(access).some(Boolean));
        setState('ready');
      } catch {
        if (current) setState('anonymous');
      }
    }
    void loadAccount();
    return () => { current = false; };
  }, [sessionClient, reviewerCheck, platformAccessCheck, invitationClient]);

  async function refreshMemberships() {
    if (!sessionClient.memberships) return;
    try { setMemberships(await sessionClient.memberships()); } catch { /* Los accesos visuales conservan la última carga. */ }
  }

  const session = state === 'ready' ? { mfaRequirement } : null;
  const adminHref = adminNavigationFor({ session, ...adminAccess })[0]?.href ?? null;
  const profileActor = { session, memberships, ...adminAccess };
  const showReservations = ['cliente', 'solicitante'].includes(actorKind(profileActor));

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
          roles={rolesFor(memberships, adminAccess, mfaRequirement)}
          memberships={memberships}
          showReservations={showReservations}
          adminHref={adminHref}
          invitations={invitations}
          invitationApi={invitationClient}
          onInvitationsChange={setInvitations}
          onInvitationAccepted={refreshMemberships}
          mfaRequirement={mfaRequirement}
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
