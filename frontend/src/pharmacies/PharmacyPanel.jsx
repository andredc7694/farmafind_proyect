import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Clock,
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
import { EmptyState, StatusNotice } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';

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

function readInitialSection(propSection) {
  if (propSection) return propSection;
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('seccion') || null;
}

function PickupSettings({ client, pharmacyId }) {
  const [hours, setHours] = useState(4);
  const [savedHours, setSavedHours] = useState(4);
  const [state, setState] = useState('loading');
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState('ok');

  useEffect(() => {
    let active = true;
    setState('loading');
    client.settings(pharmacyId)
      .then(value => { if (active) { setHours(value.pickupWindowHours); setSavedHours(value.pickupWindowHours); setState('ready'); } })
      .catch(() => { if (active) setState('denied'); });
    return () => { active = false; };
  }, [client, pharmacyId]);

  async function save(event) {
    event.preventDefault();
    setMessage('');
    try {
      await client.saveSettings(pharmacyId, Number(hours));
      setSavedHours(Number(hours));
      setMessageKind('ok');
      setMessage('Plazo guardado por la farmacia.');
    } catch {
      setMessageKind('error');
      setMessage('No se pudo guardar. Comprueba tus permisos.');
    }
  }

  if (state === 'loading') return <><SkeletonCard lines={2} /><p role="status" className="visually-hidden">Cargando configuración…</p></>;
  if (state === 'denied') return <StatusNotice kind="warning">La configuración no está autorizada para esta sesión.</StatusNotice>;
  return (
    <section className="surface-card panel-section-card" aria-labelledby="settings-title">
      <div className="section-title-row">
        <Clock size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="settings-title">Configuración de reservas</h2>
      </div>
      <form className="stacked-form form-pattern-layout" onSubmit={save}>
        <div className="form-pattern-aside"><Clock size={24} aria-hidden="true"/><h3>Reservas</h3><p>Define cuántas horas tiene el cliente para recoger una reserva confirmada antes de que expire automáticamente.</p></div>
        <div className="form-pattern-fields">
        <div className="form-field">
          <label htmlFor="panel-pickup-hours">Plazo de recogida (1 a 8 horas)</label>
          <input
            id="panel-pickup-hours"
            type="number"
            min="1"
            max="8"
            value={hours}
            onChange={event => setHours(event.target.value)}
          />
        </div>
        {Number(hours) !== Number(savedHours) && <div className="unsaved-bar"><strong>Tienes cambios sin guardar</strong><div><button type="button" className="secondary-button" onClick={() => setHours(savedHours)}>Descartar</button><button type="submit">Guardar cambios</button></div></div>}
        </div>
      </form>
      {message && <StatusNotice kind={messageKind}>{message}</StatusNotice>}
    </section>
  );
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

  return (
    <div className="page-stack">
      {views.length > 1 && (
        <div role="group" aria-label="Tipo de historial" className="panel-pill-group">
          {views.map(view => (
            <button
              type="button"
              key={view.id}
              className="secondary-button"
              aria-pressed={view.id === active}
              onClick={() => setChosen(view.id)}
            >
              {view.label}
            </button>
          ))}
        </div>
      )}
      {active === 'atendidas' && (
        <PharmacyReservations
          client={client}
          pharmacyId={pharmacyId}
          capabilities={capabilities}
          showSettings={false}
          showTabs={false}
          initialTab="history"
        />
      )}
      {(active === 'importaciones' || active === 'movimientos') && (
        <InventoryView key={active} pharmacyId={pharmacyId} capabilities={capabilities} section={active} />
      )}
    </div>
  );
}

/**
 * Panel de farmacia (F08.1 / Spec 037 Fase 4 · T026): menú lateral propio colapsable por capacidades,
 * soporte de ?seccion= para redirecciones desde /inventory y /ubicacion, y vista de farmacia suspendida.
 */
export function PharmacyPanel({
  sessionClient: injectedSession,
  reservationsClient: injectedReservations,
  suspensionClient: injectedSuspension,
  initialSection = null,
}) {
  const sessionClient = useMemo(() => injectedSession ?? createSessionClient(), [injectedSession]);
  const reservationsClient = useMemo(() => injectedReservations ?? createReservationsClient(), [injectedReservations]);
  const suspensionClient = useMemo(() => injectedSuspension ?? createPharmacySuspensionClient(), [injectedSuspension]);
  const [status, setStatus] = useState('loading');
  const [memberships, setMemberships] = useState([]);
  const [pharmacyId, setPharmacyId] = useState(null);
  const [sectionId, setSectionId] = useState(() => readInitialSection(initialSection));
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
      setPharmacyId(current => (own.some(item => item.pharmacyId === current) ? current : own[0]?.pharmacyId ?? null));
    } catch { setStatus('error'); }
  }, [sessionClient, suspensionClient]);

  useEffect(() => {
    void refresh();
    const again = () => { void refresh(); };
    window.addEventListener('focus', again);
    window.addEventListener('farmafind:session-changed', again);
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener('farmafind:session-changed', again);
    };
  }, [refresh]);

  const current = memberships.find(item => item.pharmacyId === pharmacyId) ?? null;
  const codes = current?.delegationCodes ?? [];
  const sections = panelSections(codes);
  const activeSection = sections.some(item => item.id === sectionId) ? sectionId : sections[0]?.id ?? null;

  useEffect(() => {
    if (!pharmacyId) { setPharmacyStatus(null); return undefined; }
    let active = true;
    suspensionClient.ownerStatus(pharmacyId)
      .then(value => { if (active) setPharmacyStatus(value); })
      .catch(() => { if (active) setPharmacyStatus(null); });
    return () => { active = false; };
  }, [pharmacyId, suspensionClient]);

  if (status === 'loading') {
    return (
      <div className="page-stack pharmacy-panel" aria-busy="true" aria-label="Cargando tu panel…">
        <SkeletonCard lines={3} />
      </div>
    );
  }
  if (status === 'anonymous') {
    return (
      <section className="surface-card panel-empty-card">
        <p role="status">
          Inicia sesión para ver el panel de tu farmacia. <a href="/identity">Ir a Mi cuenta</a>
        </p>
      </section>
    );
  }
  if (status === 'error') {
    return <StatusNotice kind="error">No se pudo cargar el panel. Inténtalo de nuevo.</StatusNotice>;
  }

  const suspendedOnly = pharmacyStatus?.estado === 'INACTIVA'
    ? pharmacyStatus
    : (!current && suspendedPharmacies.length > 0 ? suspendedPharmacies[0] : null);

  if (suspendedOnly) {
    return (
      <div className="page-stack pharmacy-panel">
        <header className="page-intro">
          <p className="eyebrow">FarmaFind para farmacias</p>
          <h1>Panel de farmacia</h1>
          <p>{suspendedOnly.nombrePublico || current?.pharmacyName}</p>
        </header>
        <section className="surface-card panel-suspended-card" aria-labelledby="pharmacy-suspended-title">
          <div className="panel-suspended-card__head">
            <div className="section-title-row">
              <AlertTriangle size={22} strokeWidth={2} aria-hidden="true" className="panel-danger-icon" />
              <h2 id="pharmacy-suspended-title">Farmacia suspendida</h2>
            </div>
            <StatusBadge tone="danger">Suspendida</StatusBadge>
          </div>
          <p role="alert" className="panel-suspended-card__alert">
            Esta farmacia se encuentra suspendida. No aparece en búsquedas ni en el mapa, no recibe reservas nuevas y la
            operación privada está bloqueada hasta su reactivación por un administrador de plataforma.
          </p>
          <h3>Historial de auditoría</h3>
          {suspendedOnly.historial?.length ? (
            <ul className="panel-timeline">
              {suspendedOnly.historial.map(entry => (
                <li key={entry.id} className="panel-timeline__item">
                  <StatusBadge tone={entry.accion === 'SUSPENDER' ? 'danger' : 'success'}>
                    {entry.accion === 'SUSPENDER' ? 'Suspendida' : 'Reactivada'}
                  </StatusBadge>
                  <div className="panel-timeline__body">
                    <p>
                      <strong>{entry.accion === 'SUSPENDER' ? 'Suspendida' : 'Reactivada'}</strong> — {entry.motivo}
                      {entry.accion === 'SUSPENDER' ? ` (reservas canceladas: ${entry.reservasCanceladas})` : ''}
                    </p>
                    <time dateTime={entry.ocurridoEn}>{new Date(entry.ocurridoEn).toLocaleString('es-PE')}</time>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="card-hint">Sin eventos de auditoría registrados.</p>
          )}
        </section>
      </div>
    );
  }

  if (status === 'none' || !current) {
    return (
      <div role="status">
        <EmptyState title="Tu cuenta no tiene tareas asignadas en ninguna farmacia.">
          Si eres dueño de una farmacia, puedes solicitar su registro desde <a href="/farmacias/solicitar">Registrar mi farmacia</a>.
        </EmptyState>
      </div>
    );
  }

  const sidebarItems = sections.map(item => ({
    ...item,
    icon: SECTION_ICONS[item.id] ?? LayoutDashboard,
  }));

  const switcherSlot = (
    <div className="pharmacy-identity-card">
      <span className="pharmacy-identity-card__initials" aria-hidden="true">{current.pharmacyName.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>
      <div><strong>{current.pharmacyName}</strong><StatusBadge tone="success">Activa</StatusBadge></div>
    </div>
  );
  const pharmacySwitcher = memberships.length > 1 ? (
    <div role="group" aria-label="Farmacia activa" className="panel-switcher">
      {memberships.map(item => (
        <button
          type="button"
          key={item.pharmacyId}
          aria-pressed={item.pharmacyId === pharmacyId}
          className="secondary-button panel-switcher__btn"
          onClick={() => { setPharmacyId(item.pharmacyId); setSectionId(null); }}
        >
          {item.pharmacyName}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div className="pharmacy-panel">
      <SidebarLayout
        title={current.pharmacyName}
        subtitle="Panel de farmacia"
        navLabel="Secciones de la farmacia"
        items={sidebarItems}
        activeId={activeSection}
        onSelect={setSectionId}
        headerSlot={<>{switcherSlot}{pharmacySwitcher}</>}
      >
        <header className="page-intro">
          <p className="eyebrow">Panel operativo</p>
          <h1>Panel de farmacia</h1>
          <p>{current.pharmacyName}</p>
        </header>
        <div key={`${pharmacyId}:${activeSection}`} className="page-stack">
          {activeSection === 'resumen' && <PharmacySummary pharmacyId={pharmacyId} capabilities={codes} />}
          {activeSection === 'farmacia' && <MyPharmacy pharmacyId={pharmacyId} codes={codes} />}
          {activeSection === 'inventario' && (
            <InventoryView
              pharmacyId={pharmacyId}
              section="inventario"
              capabilities={codes.filter(code => !importCapabilities.includes(code))}
            />
          )}
          {activeSection === 'importar' && (
            <InventoryView
              pharmacyId={pharmacyId}
              section="importar"
              capabilities={codes.filter(code => code === 'inventory.read' || importCapabilities.includes(code))}
            />
          )}
          {activeSection === 'reservas' && (
            <PharmacyReservations
              client={reservationsClient}
              pharmacyId={pharmacyId}
              capabilities={codes}
              showSettings={false}
              showTabs={false}
            />
          )}
          {activeSection === 'historial' && (
            <PharmacyHistory client={reservationsClient} pharmacyId={pharmacyId} capabilities={codes} />
          )}
          {activeSection === 'personal' && <StaffAdmin pharmacyId={pharmacyId} />}
          {activeSection === 'configuracion' && <PickupSettings client={reservationsClient} pharmacyId={pharmacyId} />}
        </div>
      </SidebarLayout>
    </div>
  );
}
