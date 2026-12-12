import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  History,
  LayoutDashboard,
  Package,
  Settings,
  Store,
  Upload,
  Users,
} from 'lucide-react';
import { createSessionClient } from '../identity/session-client.js';
import { createReservationsClient } from '../reservations/reservations-client.js';
import { PharmacyReservations } from '../reservations/PharmacyReservations.jsx';
import { InventoryView } from '../inventory/InventoryView.jsx';
import { StaffAdmin } from '../identity/StaffAdmin.jsx';
import { MyPharmacy } from './MyPharmacy.jsx';
import { PharmacySummary } from './PharmacySummary.jsx';
import { createPharmacySuspensionClient } from './suspension-client.js';
import { panelSections } from '../app/navigation.js';
import { SidebarLayout } from '../design/SidebarLayout.jsx';

const importCapabilities = ['inventory.import.preview', 'inventory.import.confirm'];

const SECTION_ICONS = {
  resumen: LayoutDashboard,
  farmacia: Store,
  inventario: Package,
  importar: Upload,
  reservas: ClipboardCheck,
  historial: History,
  personal: Users,
  configuracion: Settings,
};

function PickupSettings({ client, pharmacyId }) {
  const [hours, setHours] = useState(4);
  const [state, setState] = useState('loading');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true; setState('loading');
    client.settings(pharmacyId).then(value => { if (active) { setHours(value.pickupWindowHours); setState('ready'); } }).catch(() => { if (active) setState('denied'); });
    return () => { active = false; };
  }, [client, pharmacyId]);
  async function save(event) {
    event.preventDefault(); setMessage('');
    try { await client.saveSettings(pharmacyId, Number(hours)); setMessage('Plazo guardado por la farmacia.'); }
    catch { setMessage('No se pudo guardar. Comprueba tus permisos.'); }
  }
  if (state === 'loading') return <p role="status">Cargando configuración…</p>;
  if (state === 'denied') return <p role="status">La configuración no está autorizada para esta sesión.</p>;
  return <section aria-labelledby="settings-title">
    <h2 id="settings-title">Configuración de reservas</h2>
    <form onSubmit={save}>
      <label htmlFor="panel-pickup-hours">Plazo de recogida (1 a 8 horas)</label>
      <input id="panel-pickup-hours" type="number" min="1" max="8" value={hours} onChange={event => setHours(event.target.value)} />
      <button type="submit">Guardar plazo</button>
    </form>
    {message && <p role="status">{message}</p>}
  </section>;
}

/** Historial de la farmacia: reservas, importaciones y movimientos, cada vista solo con su capacidad. */
function PharmacyHistory({ client, pharmacyId, capabilities }) {
  const views = [
    capabilities.includes('reservation.read') && { id: 'atendidas', label: 'Atendidas' },
    capabilities.includes('inventory.history') && { id: 'importaciones', label: 'Importaciones' },
    capabilities.includes('inventory.history') && { id: 'movimientos', label: 'Movimientos' },
  ].filter(Boolean);
  const [chosen, setChosen] = useState(null);
  const active = views.some(view => view.id === chosen) ? chosen : views[0]?.id ?? null;
  return <>
    {views.length > 1 && <div role="group" aria-label="Tipo de historial">{views.map(view =>
      <button type="button" key={view.id} aria-pressed={view.id === active} onClick={() => setChosen(view.id)}>{view.label}</button>)}</div>}
    {active === 'atendidas' && <PharmacyReservations client={client} pharmacyId={pharmacyId} capabilities={capabilities} showSettings={false} showTabs={false} initialTab="history" />}
    {(active === 'importaciones' || active === 'movimientos') &&
      <InventoryView key={active} pharmacyId={pharmacyId} capabilities={capabilities} section={active} />}
  </>;
}

/**
 * Panel de farmacia (F08.1 / Spec 037 Fase 1): menú lateral propio colapsable por capacidades.
 * Es presentación: cada petición la autoriza el servidor y, si una capacidad se revoca, la siguiente lectura falla.
 */
export function PharmacyPanel({
  sessionClient: injectedSession,
  reservationsClient: injectedReservations,
  suspensionClient: injectedSuspension,
}) {
  const sessionClient = useMemo(() => injectedSession ?? createSessionClient(), [injectedSession]);
  const reservationsClient = useMemo(() => injectedReservations ?? createReservationsClient(), [injectedReservations]);
  const suspensionClient = useMemo(() => injectedSuspension ?? createPharmacySuspensionClient(), [injectedSuspension]);
  const [status, setStatus] = useState('loading');
  const [memberships, setMemberships] = useState([]);
  const [pharmacyId, setPharmacyId] = useState(null);
  const [sectionId, setSectionId] = useState(null);
  const [pharmacyStatus, setPharmacyStatus] = useState(null);
  const [suspendedPharmacies, setSuspendedPharmacies] = useState([]);

  const refresh = useCallback(async () => {
    try {
      const session = await sessionClient.session();
      if (!session) { setMemberships([]); setSuspendedPharmacies([]); setStatus('anonymous'); return; }
      const own = (await sessionClient.memberships()).filter(item => panelSections(item.delegationCodes ?? []).length > 0);
      const suspended = typeof suspensionClient.ownerSuspended === 'function'
        ? await suspensionClient.ownerSuspended()
        : [];
      setMemberships(own);
      setSuspendedPharmacies(suspended);
      setStatus(own.length || suspended.length ? 'ready' : 'none');
      setPharmacyId(current => own.some(item => item.pharmacyId === current) ? current : own[0]?.pharmacyId ?? null);
    } catch { setStatus('error'); }
  }, [sessionClient, suspensionClient]);

  useEffect(() => {
    void refresh();
    const again = () => { void refresh(); };
    window.addEventListener('focus', again); window.addEventListener('farmafind:session-changed', again);
    return () => { window.removeEventListener('focus', again); window.removeEventListener('farmafind:session-changed', again); };
  }, [refresh]);

  const current = memberships.find(item => item.pharmacyId === pharmacyId) ?? null;
  const codes = current?.delegationCodes ?? [];
  const sections = panelSections(codes);
  const activeSection = sections.some(item => item.id === sectionId) ? sectionId : sections[0]?.id ?? null;
  useEffect(() => { setSectionId(null); }, [pharmacyId]);
  useEffect(() => {
    if (!pharmacyId) { setPharmacyStatus(null); return undefined; }
    let active = true;
    suspensionClient.ownerStatus(pharmacyId)
      .then(value => { if (active) setPharmacyStatus(value); })
      .catch(() => { if (active) setPharmacyStatus(null); });
    return () => { active = false; };
  }, [pharmacyId, suspensionClient]);

  if (status === 'loading') return <p role="status">Cargando tu panel…</p>;
  if (status === 'anonymous') return <p role="status">Inicia sesión para ver el panel de tu farmacia. <a href="/identity">Ir a Mi cuenta</a></p>;
  if (status === 'error') return <p role="alert">No se pudo cargar el panel. Inténtalo de nuevo.</p>;

  const suspendedOnly = pharmacyStatus?.estado === 'INACTIVA'
    ? pharmacyStatus
    : (!current && suspendedPharmacies.length > 0 ? suspendedPharmacies[0] : null);

  if (suspendedOnly) {
    return (
      <div className="page-stack pharmacy-panel">
        <header>
          <h1>Panel de farmacia</h1>
          <p>{suspendedOnly.nombrePublico || current?.pharmacyName}</p>
        </header>
        <section className="card" aria-labelledby="pharmacy-suspended-title">
          <h2 id="pharmacy-suspended-title">Farmacia suspendida</h2>
          <p role="alert">
            Esta farmacia se encuentra suspendida. No aparece en búsquedas ni en el mapa, no recibe reservas nuevas y la
            operación privada está bloqueada hasta su reactivación por un administrador de plataforma.
          </p>
          <h3>Historial de auditoría</h3>
          {suspendedOnly.historial?.length ? (
            <ul>
              {suspendedOnly.historial.map(entry => (
                <li key={entry.id}>
                  <strong>{entry.accion === 'SUSPENDER' ? 'Suspendida' : 'Reactivada'}</strong> — {entry.motivo}
                  {entry.accion === 'SUSPENDER' ? ` (reservas canceladas: ${entry.reservasCanceladas})` : ''} ·{' '}
                  <time dateTime={entry.ocurridoEn}>{new Date(entry.ocurridoEn).toLocaleString('es-PE')}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p>Sin eventos de auditoría registrados.</p>
          )}
        </section>
      </div>
    );
  }

  if (status === 'none' || !current) return <p role="status">Tu cuenta no tiene tareas asignadas en ninguna farmacia.</p>;

  const sidebarItems = sections.map(item => ({
    ...item,
    icon: SECTION_ICONS[item.id] ?? LayoutDashboard,
  }));

  const switcherSlot = memberships.length > 1 ? (
    <div role="group" aria-label="Farmacia activa" className="action-row">
      {memberships.map(item => (
        <button
          type="button"
          key={item.pharmacyId}
          aria-pressed={item.pharmacyId === pharmacyId}
          className="secondary-button"
          onClick={() => setPharmacyId(item.pharmacyId)}
        >
          {item.pharmacyName}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div className="pharmacy-panel">
      <SidebarLayout
        title="Panel de farmacia"
        subtitle={current.pharmacyName}
        navLabel="Secciones de la farmacia"
        items={sidebarItems}
        activeId={activeSection}
        onSelect={setSectionId}
        headerSlot={switcherSlot}
      >
        <header className="page-intro">
          <h1>Panel de farmacia</h1>
          <p>{current.pharmacyName}</p>
        </header>
        <div key={`${pharmacyId}:${activeSection}`}>
          {activeSection === 'resumen' && <PharmacySummary pharmacyId={pharmacyId} capabilities={codes} />}
          {activeSection === 'farmacia' && <MyPharmacy pharmacyId={pharmacyId} codes={codes} />}
          {activeSection === 'inventario' && <InventoryView pharmacyId={pharmacyId} section="inventario" capabilities={codes.filter(code => !importCapabilities.includes(code))} />}
          {activeSection === 'importar' && <InventoryView pharmacyId={pharmacyId} section="importar" capabilities={codes.filter(code => code === 'inventory.read' || importCapabilities.includes(code))} />}
          {activeSection === 'reservas' && <PharmacyReservations client={reservationsClient} pharmacyId={pharmacyId} capabilities={codes} showSettings={false} showTabs={false} />}
          {activeSection === 'historial' && <PharmacyHistory client={reservationsClient} pharmacyId={pharmacyId} capabilities={codes} />}
          {activeSection === 'personal' && <StaffAdmin pharmacyId={pharmacyId} />}
          {activeSection === 'configuracion' && <PickupSettings client={reservationsClient} pharmacyId={pharmacyId} />}
        </div>
      </SidebarLayout>
    </div>
  );
}
