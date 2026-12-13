import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './design/index.css';
import { Bootstrap } from './Bootstrap.jsx';
import { AppShell } from './app/AppShell.jsx';
import { Home } from './app/Home.jsx';
import { redirectLegacyMapPath, redirectLegacyPanelPath } from './app/routes.js';
import { IdentityApp } from './identity/IdentityApp.jsx';
import { PublicSearch } from './search/PublicSearch.jsx';
import { ReservationsView } from './reservations/ReservationsView.jsx';
import { AssistantView } from './assistant/AssistantView.jsx';
import { ConversationView } from './assistant/ConversationView.jsx';
import { PharmacyApplication } from './pharmacies/PharmacyApplication.jsx';
import { PlatformApplications } from './pharmacies/PlatformApplications.jsx';
import { PlatformPharmacies } from './pharmacies/PlatformPharmacies.jsx';
import { CatalogReview } from './inventory/CatalogReview.jsx';
import { LocationReview } from './geolocation/LocationReview.jsx';
import { PharmacyPanel } from './pharmacies/PharmacyPanel.jsx';
import { ProfilePage } from './identity/ProfilePage.jsx';
import { applyTheme, readStoredTheme } from './app/theme.js';

// Spec 037: aplica el tema preferido o del dispositivo antes de montar React.
applyTheme(readStoredTheme());

// Spec 037 (Opción A + Opción 2): rutas legadas de mapa y panel redirigen sin romper enlaces previos.
const legacyRedirect = redirectLegacyMapPath(window.location.pathname, window.location.search, window.location.hash)
  ?? redirectLegacyPanelPath(window.location.pathname, window.location.search, window.location.hash);
if (legacyRedirect) window.history.replaceState(null, '', legacyRedirect);

const view = window.location.pathname === '/bootstrap' ? <Bootstrap />
  : window.location.pathname === '/identity' ? <IdentityApp />
  : window.location.pathname === '/mi-perfil' ? <ProfilePage />
  : window.location.pathname === '/search' ? <PublicSearch />
  : window.location.pathname === '/reservations' ? <main className="page-stack reservations-page"><ReservationsView /></main>
  : window.location.pathname === '/assistant' ? <AssistantView />
  : window.location.pathname === '/assistant/conversation' ? <ConversationView />
  : window.location.pathname === '/farmacias/solicitar' ? <PharmacyApplication />
  : window.location.pathname === '/farmacias/panel' ? <PharmacyPanel />
  : window.location.pathname === '/admin/farmacias/solicitudes' ? <PlatformApplications />
  : window.location.pathname === '/admin/farmacias/estado' ? <PlatformPharmacies />
  : window.location.pathname === '/admin/farmacias/ubicaciones' ? <LocationReview />
  : window.location.pathname === '/admin/catalogo/propuestas' ? <CatalogReview />
  : <Home />;

createRoot(document.getElementById('root')).render(<AppShell path={window.location.pathname}>{view}</AppShell>);
