import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  Cross,
  MapPin,
  Menu,
  PackageCheck,
  X,
} from 'lucide-react';
import { createSessionClient } from '../identity/session-client.js';
import { createPharmacyApplicationClient } from '../pharmacies/application-client.js';
import { createPharmacySuspensionClient } from '../pharmacies/suspension-client.js';
import { createPlatformLocationClient } from '../geolocation/my-pharmacy-clients.js';
import { createCatalogProposalsClient } from '../inventory/catalog-proposals-client.js';
import { createProfileClient } from '../identity/profile-client.js';
import { accountLinksFor, adminNavigationFor } from './navigation.js';
import { publicNavigation } from './routes.js';
import { AccountMenu } from './AccountMenu.jsx';
import { ThemeSwitcher } from './ThemeSwitcher.jsx';
import { syncChatOwner } from '../assistant/chat-history.js';
import { ChatBubble } from '../assistant/ChatBubble.jsx';
import { SidebarLayout } from '../design/SidebarLayout.jsx';

const client = createSessionClient();
const applications = createPharmacyApplicationClient();
const suspension = createPharmacySuspensionClient();
const profile = createProfileClient();
const platformLocations = createPlatformLocationClient();
const catalogProposals = createCatalogProposalsClient();

const ADMIN_ICONS = {
  solicitudes: ClipboardList,
  farmacias: Building2,
  ubicaciones: MapPin,
  catalogo: PackageCheck,
};

export function AppShell({ children, path = window.location.pathname }) {
  const navId = useId();
  const menuBtnRef = useRef(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [adminAccessLoaded, setAdminAccessLoaded] = useState(false);
  const [memberships, setMemberships] = useState([]);
  const [canReviewApplications, setCanReviewApplications] = useState(false);
  const [canManagePharmacies, setCanManagePharmacies] = useState(false);
  const [canReviewLocations, setCanReviewLocations] = useState(false);
  const [canReviewCatalog, setCanReviewCatalog] = useState(false);
  const [ownApplications, setOwnApplications] = useState([]);
  // The public home still renders when the API is unavailable. A live session
  // enables the reviewer link without storing identity or grants in the browser.
  const sessionAware = path !== '/bootstrap';

  useEffect(() => {
    if (!sessionAware) return undefined;
    let active = true;
    async function refresh() {
      setSessionLoaded(false);
      setAdminAccessLoaded(false);
      try {
        const value = await client.session();
        if (!active) return;
        syncChatOwner(value?.userId);
        setSession(value);
        if (!value) {
          setMemberships([]); setCanReviewApplications(false); setCanManagePharmacies(false);
          setCanReviewLocations(false); setCanReviewCatalog(false); setOwnApplications([]);
          setAdminAccessLoaded(true);
          setSessionLoaded(true);
          return;
        }
        const [own, review, requests, locations, catalog, managePharm] = await Promise.allSettled([
          client.memberships(), applications.canReview(), Promise.resolve().then(() => applications.own()),
          platformLocations.canReview(), catalogProposals.reviewAccess(), suspension.canManagePharmacies(),
        ]);
        if (!active) return;
        setMemberships(own.status === 'fulfilled' ? own.value : []);
        setCanReviewApplications(review.status === 'fulfilled');
        setCanManagePharmacies(managePharm.status === 'fulfilled' && managePharm.value === true);
        setCanReviewLocations(locations.status === 'fulfilled' && locations.value === true);
        setCanReviewCatalog(catalog.status === 'fulfilled'
          && (catalog.value?.estado === 'LISTO' || catalog.value?.estado === 'FALTA_SEGUNDO_FACTOR'));
        setOwnApplications(requests.status === 'fulfilled' && Array.isArray(requests.value) ? requests.value : []);
        setAdminAccessLoaded(true);
        setSessionLoaded(true);
      } catch {
        if (active) {
          setSession(null); setMemberships([]); setCanReviewApplications(false); setCanManagePharmacies(false);
          setCanReviewLocations(false); setCanReviewCatalog(false); setOwnApplications([]);
          setAdminAccessLoaded(true);
          setSessionLoaded(true);
        }
      }
    }
    // Al volver a la pestaña: si la sesión caducó o cambió, se borra la conversación del asistente.
    const checkOwner = () => { client.session().then(value => { if (active) syncChatOwner(value?.userId); }).catch(() => {}); };
    void refresh();
    window.addEventListener('farmafind:session-changed', refresh);
    window.addEventListener('focus', checkOwner);
    return () => {
      active = false;
      window.removeEventListener('farmafind:session-changed', refresh);
      window.removeEventListener('focus', checkOwner);
    };
  }, [sessionAware]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const actor = {
    session,
    memberships,
    canReview: canReviewApplications,
    canManagePharmacies,
    canReviewLocations,
    canReviewCatalog,
    applications: ownApplications,
  };
  const links = publicNavigation;
  const adminLinks = adminNavigationFor(actor);
  const accountLinks = accountLinksFor(actor);
  const isAdminRoute = /^\/admin(\/|$)/.test(path);
  const actorLoading = sessionAware && (!sessionLoaded || !adminAccessLoaded);
  const adminLoading = actorLoading;

  async function logout() {
    await client.logout();
    window.location.assign('/');
  }

  if (isAdminRoute) {
    if (adminLinks.length === 0 && !adminLoading) {
      return (
        <div className="site-frame">
          <main id="contenido" className="site-content">{children}</main>
        </div>
      );
    }
    const sidebarItems = adminLinks.map(item => ({
      ...item,
      icon: ADMIN_ICONS[item.id] ?? ClipboardList,
      active: path === item.href,
    }));
    const tools = (
      <>
        <AccountMenu links={accountLinks} signedIn={Boolean(session)} loading={actorLoading} onLogout={logout} />
        <ThemeSwitcher signedIn={Boolean(session)} profile={profile} />
      </>
    );
    return (
      <div className="site-frame">
        <a className="skip-link" href="#contenido">Saltar al contenido</a>
        <SidebarLayout
          title="Administración"
          subtitle="Plataforma FarmaFind"
          navLabel="Secciones de administración"
          items={sidebarItems}
          loading={adminLoading}
          topActions={tools}
          footerSlot={
            <a className="ff-sidebar__item" href="/">
              <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" className="ff-sidebar__icon" />
              <span className="ff-sidebar__label">Volver al sitio público</span>
            </a>
          }
        >
          <div id="contenido" className="site-content">{children}</div>
        </SidebarLayout>
      </div>
    );
  }

  return (
    <div className="site-frame">
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <header className="site-header">
        <div className="site-header-inner">
          <a className="brand" href="/" title="Ir al inicio de FarmaFind">
            <span className="brand-mark" aria-hidden="true">
              <Cross size={20} strokeWidth={2.5} />
            </span>
            <span>farma<span>find</span><small>Salud cerca de ti</small></span>
          </a>

          <button
            ref={menuBtnRef}
            type="button"
            className="site-menu-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls={navId}
            aria-label={mobileMenuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
            onClick={() => setMobileMenuOpen(value => !value)}
          >
            {mobileMenuOpen
              ? <X size={20} strokeWidth={2} aria-hidden="true" />
              : <Menu size={20} strokeWidth={2} aria-hidden="true" />}
            <span>Menú</span>
          </button>

          <nav id={navId} className={`site-nav${mobileMenuOpen ? ' is-open' : ''}`} aria-label="Navegación principal">
            {links.map(link => (
              <a key={link.href} href={link.href} aria-current={path === link.href ? 'page' : undefined} onClick={() => setMobileMenuOpen(false)}>
                {link.label}
              </a>
            ))}
            <AccountMenu links={accountLinks} signedIn={Boolean(session)} loading={actorLoading} onLogout={logout} />
          </nav>

          <div className="site-header-tools">
            <ThemeSwitcher signedIn={Boolean(session)} profile={profile} />
          </div>
        </div>
      </header>
      <div id="contenido" className="site-content">{children}</div>
      <ChatBubble path={path} />
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div>
            <strong>FarmaFind</strong>
            <p>Información farmacéutica pública y referencial. La disponibilidad se confirma con cada farmacia.</p>
          </div>
          <div className="site-footer-links">
            <a href="/search">Buscar medicamentos</a>
            <a href="/search?vista=mapa">Ver farmacias en el mapa</a>
            <a href="/farmacias/solicitar">Registrar mi farmacia</a>
          </div>
          <p className="footer-caveat">FarmaFind no sustituye una consulta profesional de salud.</p>
        </div>
      </footer>
    </div>
  );
}
