import { adminNavigation, pharmacyNavigation, publicNavigation, reservationsLink } from './routes.js';

const closedApplications = ['APROBADA', 'RECHAZADA', 'CANCELADA'];

/** F08.1/F02.2/Spec 037: modelo de navegación por actor. Es solo presentación: cada acción privada la revalida el servidor. */
export function actorKind({
  session = null,
  memberships = [],
  canReview = false,
  canManagePharmacies = false,
  canReviewLocations = false,
  canReviewCatalog = false,
  applications = [],
} = {}) {
  if (!session) return 'visitante';
  if (canReview || canManagePharmacies || canReviewLocations || canReviewCatalog) return 'revisor';
  if (memberships.some(item => ['DUENO', 'ADMINISTRADOR'].includes(item.roleCode))) return 'propietario';
  if (memberships.flatMap(item => item.delegationCodes ?? []).includes('GEO_LOCATION_REVIEW')) return 'revisor';
  if (memberships.length > 0) return 'trabajador';
  if (applications.some(item => !closedApplications.includes(item.estado))) return 'solicitante';
  return 'cliente';
}

/**
 * Enlaces de la barra horizontal pública según el actor (D-04 A):
 * - Nunca expone enlaces de administración en la barra pública (viven en su menú lateral propio y en Mi cuenta).
 * - El trabajador ve únicamente el acceso a su panel.
 */
export function navigationFor(actor = {}) {
  const {
    session = null,
    memberships = [],
    canReview = false,
    canManagePharmacies = false,
    canReviewLocations = false,
    canReviewCatalog = false,
    applications = [],
  } = actor;
  const kind = actorKind({ session, memberships, canReview, canManagePharmacies, canReviewLocations, canReviewCatalog, applications });
  const pharmacy = pharmacyNavigation(memberships);

  if (kind === 'trabajador') {
    const panel = pharmacy.filter(link => link.href === '/farmacias/panel');
    return panel.length ? panel : pharmacy;
  }

  const open = kind === 'solicitante'
    ? publicNavigation.map(link => (link.href === '/farmacias/solicitar' ? { ...link, label: 'Mi solicitud' } : link))
    : publicNavigation;

  const links = [
    ...open,
    ...(kind === 'cliente' || kind === 'solicitante' ? [reservationsLink] : []),
    ...pharmacy,
  ];
  const seen = new Set();
  return links.filter(link => (seen.has(link.href) ? false : seen.add(link.href)));
}

/** Enlaces del menú lateral de administración para el actor autenticado. */
export function adminNavigationFor(actor = {}) {
  return adminNavigation(actor);
}

/** Una membresía por farmacia habilita el acceso visual al panel; el backend sigue autorizando cada acción. */
export function hasPharmacyAccount(memberships = []) {
  return memberships.some(item => ['DUENO', 'ADMINISTRADOR', 'TRABAJADOR'].includes(item.roleCode));
}

/**
 * Enlaces dentro de «Mi cuenta» (D-04 A).
 * - Visitante: entrar o crear cuenta.
 * - Toda cuenta: Mi perfil; clientes y solicitantes además ven Mis reservas.
 * - Revisor/admin: Mi perfil + accesos autorizados a su panel lateral de administración.
 */
export function accountLinksFor(actor = {}) {
  const { session = null, memberships = [] } = actor;
  if (!session) return [{ href: '/identity', label: 'Entrar o crear cuenta' }];
  const kind = actorKind(actor);
  const adminLinks = adminNavigationFor(actor);
  return [
    { href: '/mi-perfil', label: 'Mi perfil' },
    ...(['cliente', 'solicitante'].includes(kind) ? [reservationsLink] : []),
    ...(hasPharmacyAccount(memberships) ? [{ href: '/farmacias/panel', label: 'Panel de farmacia' }] : []),
    ...(adminLinks.length ? [{ href: adminLinks[0].href, label: 'Administración' }] : []),
  ];
}

const sections = [
  { id: 'resumen', label: 'Resumen', anyOf: ['reservation.read', 'inventory.read'] },
  { id: 'farmacia', label: 'Mi farmacia', anyOf: ['pharmacy.profile.read', 'GEO_LOCATION_PROPOSE', 'GEO_LOCATION_REVIEW'] },
  { id: 'inventario', label: 'Inventario', anyOf: ['inventory.read'] },
  { id: 'importar', label: 'Importar', anyOf: ['inventory.import.preview', 'inventory.import.confirm'] },
  { id: 'reservas', label: 'Reservas', anyOf: ['reservation.read'] },
  { id: 'historial', label: 'Historial', anyOf: ['reservation.read', 'inventory.history'] },
  { id: 'personal', label: 'Personal', anyOf: ['membership.manage'] },
  { id: 'configuracion', label: 'Configuración', anyOf: ['reservation.settings'] },
];

/** Secciones del panel de una farmacia, en el orden fijado por la spec y solo las que las capacidades permiten. */
export function panelSections(delegationCodes = []) {
  const held = new Set(delegationCodes);
  return sections.filter(section => section.anyOf.some(code => held.has(code))).map(({ id, label }) => ({ id, label }));
}
