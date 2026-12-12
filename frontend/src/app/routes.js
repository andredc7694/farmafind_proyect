/** Spec 037 (D-04 actualizada · Opción A): barra horizontal pública limpia (3 enlaces), sin opciones de administración. */
export const publicNavigation = [
  { href: '/', label: 'Inicio' },
  { href: '/search', label: 'Buscar medicamentos' },
  { href: '/farmacias/solicitar', label: 'Registrar mi farmacia' },
];

/**
 * Spec 037 (Opción A): redirige rutas legadas de mapa (/mapa, /search/mapa) a /search?vista=mapa
 * conservando parámetros existentes (p. ej. ?q=paracetamol) y el hash.
 */
export function redirectLegacyMapPath(pathname = '/', search = '', hash = '') {
  if (pathname !== '/mapa' && pathname !== '/search/mapa') return null;
  const params = new URLSearchParams(search);
  params.set('vista', 'mapa');
  return `/search?${params.toString()}${hash}`;
}

/**
 * Spec 037 (Opción 2 · Fase 4): redirige rutas legadas de farmacia (/inventory, /ubicacion)
 * a la sección equivalente de /farmacias/panel conservando parámetros existentes y hash.
 */
export function redirectLegacyPanelPath(pathname = '/', search = '', hash = '') {
  const section = pathname === '/inventory' ? 'inventario'
    : pathname === '/ubicacion' ? 'farmacia'
    : null;
  if (!section) return null;
  const params = new URLSearchParams(search);
  params.set('seccion', section);
  return `/farmacias/panel?${params.toString()}${hash}`;
}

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
