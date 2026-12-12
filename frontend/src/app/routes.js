/** Spec 037: barra horizontal pública limpia (4 enlaces), sin opciones de administración. */
export const publicNavigation = [
  { href: '/', label: 'Inicio' },
  { href: '/search', label: 'Buscar medicamentos' },
  { href: '/search/mapa', label: 'Farmacias' },
  { href: '/farmacias/solicitar', label: 'Registrar mi farmacia' },
];

export const reservationsLink = { href: '/reservations', label: 'Mis reservas' };

/** Capacidades que abren alguna sección del panel de farmacia (la revisión de ubicaciones tiene su propio enlace). */
const panelCapabilities = [
  'inventory.read', 'inventory.history', 'inventory.import.preview', 'inventory.import.confirm',
  'reservation.read', 'reservation.settings', 'membership.manage', 'GEO_LOCATION_PROPOSE', 'GEO_LOCATION_REVIEW',
  'pharmacy.profile.read',
];

export function pharmacyNavigation(memberships = []) {
  if (!memberships.length) return [];
  const links = [];
  if (memberships.some(item => item.delegationCodes?.some(code => panelCapabilities.includes(code)))) {
    links.push({ href: '/farmacias/panel', label: 'Panel de farmacia' });
  }
  // F07.1: la ubicación vive en «Mi farmacia» dentro del panel; /ubicacion sigue disponible por enlace directo.
  return links;
}

/** Enlaces exclusivos del menú lateral de administración (solo presentación; el servidor autoriza cada ruta). */
export function adminNavigation({
  session = null,
  canReview = false,
  canManagePharmacies = false,
  canReviewLocations = false,
  canReviewCatalog = false,
} = {}) {
  if (!session) return [];
  return [
    ...(canReview ? [{ id: 'solicitudes', href: '/admin/farmacias/solicitudes', label: 'Revisar solicitudes' }] : []),
    ...(canManagePharmacies ? [{ id: 'farmacias', href: '/admin/farmacias/estado', label: 'Gestionar farmacias' }] : []),
    ...(canReviewLocations ? [{ id: 'ubicaciones', href: '/admin/farmacias/ubicaciones', label: 'Revisar ubicaciones' }] : []),
    ...(canReviewCatalog ? [{ id: 'catalogo', href: '/admin/catalogo/propuestas', label: 'Revisar catálogo' }] : []),
  ];
}
