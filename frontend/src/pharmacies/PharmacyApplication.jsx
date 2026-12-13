import React, { useEffect, useState } from 'react';
import { Building2, CalendarCheck, FileSpreadsheet, Package, Users } from 'lucide-react';
import { createSessionClient } from '../identity/session-client.js';
import { createPharmacyApplicationClient } from './application-client.js';
import { ConfirmDialog, EmptyState } from '../design/Primitives.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { Stepper } from '../design/Stepper.jsx';

const APPLICATION_STEPS = [
  { id: 'datos', label: 'Completa tus datos', description: 'Nombre, contacto y dirección' },
  { id: 'borrador', label: 'Guarda el borrador', description: 'Revisa antes de enviar' },
  { id: 'revision', label: 'Envía a revisión', description: 'Activación por FarmaFind' },
];
import {
  AYACUCHO_PROVINCES, HUAMANGA_DISTRICT_NAMES, PERU_DEPARTMENTS,
  isAyacuchoDepartment, isHuamangaProvince, matchAddressOption, normalizeAddressForForm,
} from './peru-address-options.js';

const sessionClient = createSessionClient();
const client = createPharmacyApplicationClient();

const initial = {
  nombreComercial: '', contacto: '', direccion: '', departamento: '', provincia: '', distrito: '', representante: '',
};

export const APPLICATION_STATUS_INFO = Object.freeze({
  BORRADOR: { label: 'Borrador', tone: 'neutral', help: 'Aún no se envió. Puedes editarla y enviarla cuando estés listo.' },
  PENDIENTE: { label: 'Pendiente', tone: 'warning', help: 'Ya fue enviada y espera que FarmaFind empiece a revisarla.' },
  EN_REVISION: { label: 'En revisión', tone: 'info', help: 'FarmaFind está revisando tus datos.' },
  OBSERVADA: { label: 'Observada', tone: 'warning', help: 'FarmaFind te pidió corregir algo. Edítala y vuelve a enviarla.' },
  APROBADA: { label: 'Aprobada', tone: 'success', help: 'Tu farmacia fue aprobada y ya está activa en FarmaFind.' },
  RECHAZADA: { label: 'Rechazada', tone: 'danger', help: 'La solicitud no fue aprobada. Puedes crear una nueva si corresponde.' },
  CANCELADA: { label: 'Cancelada', tone: 'neutral', help: 'Cancelaste esta solicitud.' },
});

const ACCOUNT_HREF = '/identity?return=%2Ffarmacias%2Fsolicitar';
const BENEFITS = [
  { icon: FileSpreadsheet, title: 'Publica tu inventario con tu Excel', text: 'Carga tus productos desde el archivo que ya usas.' },
  { icon: CalendarCheck, title: 'Recibe reservas', text: 'Tus clientes reservan y tú las atiendes desde tu panel.' },
  { icon: Package, title: 'Vende por caja, blíster o unidad', text: 'Muestra cada forma de venta con su precio.' },
  { icon: Users, title: 'Panel propio con tu personal', text: 'Administra tu farmacia y da acceso a tus trabajadores.' },
];
const HOW_IT_WORKS = [
  { title: 'Crea tu cuenta y envía la solicitud', text: 'Completa los datos básicos de tu farmacia.' },
  { title: 'FarmaFind la revisa', text: 'Si falta corregir algo, te lo indicamos en tu solicitud.' },
  { title: 'Se activa y publicas tu inventario', text: 'La solicitud no otorga permisos de farmacia hasta su aprobación.' },
];
/** Exactamente los campos que pide el formulario. */
const REQUIRED_DATA = ['Nombre comercial', 'Teléfono o correo de contacto', 'Dirección del local', 'Departamento, provincia y distrito', 'Nombre de la persona responsable'];

function PharmacyLanding() {
  return (
    <main className="page-stack pharmacy-application-page pharmacy-landing">
      <header className="landing-hero">
        <p className="eyebrow">FarmaFind para farmacias</p>
        <h1>Acerca tu farmacia a más personas</h1>
        <p className="landing-lead">Publica tus medicamentos para que quienes buscan cerca puedan encontrarlos y reservarlos.</p>
        <div className="landing-actions">
          <a className="button-link" href={ACCOUNT_HREF}>Crear cuenta y registrar</a>
          <a className="secondary-button" href={ACCOUNT_HREF}>Ya tengo cuenta</a>
        </div>
      </header>

      <section aria-labelledby="landing-benefits">
        <h2 id="landing-benefits">Lo que puedes hacer</h2>
        <ul className="landing-grid">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="landing-card">
              <span className="landing-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.9} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="landing-steps">
        <h2 id="landing-steps">Cómo funciona</h2>
        <ol className="landing-grid">
          {HOW_IT_WORKS.map((step, index) => (
            <li key={step.title} className="landing-card">
              <span className="landing-icon" aria-hidden="true">{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="card landing-needs" aria-labelledby="landing-needs">
        <h2 id="landing-needs">Qué necesitas</h2>
        <ul>{REQUIRED_DATA.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
    </main>
  );
}

function hasExtraOption(value, options) {
  return Boolean(value) && !options.includes(value);
}

/**
 * F02.5 / F08.3 / Spec 037 (Fase 2 · T015): registro de farmacia en español sencillo,
 * sin etiquetas «ficticio» ni «TEST/DEMO», con StatusBadge (máx. 4 colores) y confirmación roja al cancelar.
 */
export function PharmacyApplication() {
  const [session, setSession] = useState(undefined);
  const [items, setItems] = useState([]);
  const [itemsStatus, setItemsStatus] = useState('loading');
  const [form, setForm] = useState(initial);
  const [editing, setEditing] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState('ok');

  useEffect(() => {
    let active = true;
    Promise.allSettled([sessionClient.session(), client.own()]).then(results => {
      if (!active) return;
      if (results[0].status === 'rejected') { setSession('unavailable'); return; }
      setSession(results[0].value);
      if (!results[0].value) return;
      if (results[1].status === 'fulfilled') { setItems(results[1].value); setItemsStatus('ready'); }
      else setItemsStatus('error');
    });
    return () => { active = false; };
  }, []);

  async function action(work, successText = 'Solicitud actualizada correctamente.') {
    setBusy(true); setMessage('');
    try {
      await work();
      setItems(await client.own());
      setItemsStatus('ready');
      setMessageKind('ok');
      setMessage(successText);
    } catch (error) {
      setMessageKind('error');
      setMessage(error.message || 'No se pudo completar la solicitud.');
    } finally { setBusy(false); }
  }

  function changeDepartment(nextDepartment) {
    setForm(current => {
      const wasAyacucho = isAyacuchoDepartment(current.departamento);
      const nextIsAyacucho = isAyacuchoDepartment(nextDepartment);
      let nextProvince = current.provincia;
      let nextDistrict = current.distrito;
      if (wasAyacucho && !nextIsAyacucho) {
        if (matchAddressOption(current.provincia, AYACUCHO_PROVINCES)) nextProvince = '';
        if (matchAddressOption(current.distrito, HUAMANGA_DISTRICT_NAMES)) nextDistrict = '';
      } else if (!wasAyacucho && nextIsAyacucho) {
        nextProvince = matchAddressOption(current.provincia, AYACUCHO_PROVINCES) ?? current.provincia;
        if (isHuamangaProvince(nextDepartment, nextProvince)) {
          nextDistrict = matchAddressOption(current.distrito, HUAMANGA_DISTRICT_NAMES) ?? current.distrito;
        }
      }
      return { ...current, departamento: nextDepartment, provincia: nextProvince, distrito: nextDistrict };
    });
  }

  function changeProvince(nextProvince) {
    setForm(current => {
      const wasHuamanga = isHuamangaProvince(current.departamento, current.provincia);
      const nextIsHuamanga = isHuamangaProvince(current.departamento, nextProvince);
      let nextDistrict = current.distrito;
      if (wasHuamanga && !nextIsHuamanga) {
        if (matchAddressOption(current.distrito, HUAMANGA_DISTRICT_NAMES)) nextDistrict = '';
      } else if (!wasHuamanga && nextIsHuamanga) {
        nextDistrict = matchAddressOption(current.distrito, HUAMANGA_DISTRICT_NAMES) ?? current.distrito;
      }
      return { ...current, provincia: nextProvince, distrito: nextDistrict };
    });
  }

  if (session === undefined) return <main className="page-stack pharmacy-application-page"><SkeletonCard lines={3} /><p role="status" className="visually-hidden">Comprobando sesión…</p></main>;
  if (session === 'unavailable') return <main className="page-stack pharmacy-application-page"><p role="alert">No se pudo comprobar la sesión. Revisa la conexión y vuelve a intentarlo.</p></main>;
  if (!session) return <PharmacyLanding />;

  const useProvinceSelect = isAyacuchoDepartment(form.departamento);
  const useDistrictSelect = isHuamangaProvince(form.departamento, form.provincia);
  const appStep = items.some(item => ['PENDIENTE', 'EN_REVISION', 'APROBADA'].includes(item.estado))
    ? 2
    : (items.some(item => ['BORRADOR', 'OBSERVADA'].includes(item.estado)) && !editing ? 1 : 0);

  return (
    <main className="page-stack pharmacy-application-page">
      <header className="page-intro">
        <p className="eyebrow">FarmaFind para farmacias</p>
        <h1>Registrar mi farmacia</h1>
        <p>Guardar o enviar una solicitud no activa la farmacia hasta que FarmaFind la revise y apruebe.</p>
      </header>

      <Stepper steps={APPLICATION_STEPS} currentStep={appStep} ariaLabel="Pasos para registrar tu farmacia" />

      {message && (
        <p className={messageKind === 'error' ? 'notice-error' : 'notice-ok'} role={messageKind === 'error' ? 'alert' : 'status'}>
          {message}
        </p>
      )}

      <section className="card" aria-labelledby="pharmacy-app-form-title">
        <div className="section-title-row">
          <Building2 size={20} strokeWidth={2} aria-hidden="true" />
          <h2 id="pharmacy-app-form-title">{editing ? 'Editar solicitud' : 'Nueva solicitud'}</h2>
        </div>
        <p className="card-hint">Completa los datos básicos de tu farmacia. Primero se guarda como borrador y luego puedes enviarla a revisión.</p>

        <form
          className="stacked-form"
          onSubmit={event => {
            event.preventDefault();
            void action(async () => {
              if (editing) await client.edit(editing.id, editing.version, form);
              else await client.create(form);
              setForm(initial); setEditing(null);
            }, editing ? 'Cambios guardados en tu solicitud.' : 'Borrador guardado. Cuando quieras, envíalo desde «Mis solicitudes».');
          }}
        >
          <div className="form-field">
            <label htmlFor="app-nombre">Nombre comercial</label>
            <input
              id="app-nombre"
              required
              maxLength={160}
              value={form.nombreComercial}
              placeholder="Ej.: Botica San Juan"
              onChange={event => setForm({ ...form, nombreComercial: event.target.value })}
            />
            <p className="field-hint">El nombre con el que tus clientes conocen la farmacia.</p>
          </div>

          <div className="form-field">
            <label htmlFor="app-contacto">Contacto</label>
            <input
              id="app-contacto"
              required
              maxLength={160}
              value={form.contacto}
              placeholder="Ej.: 999 000 111 o botica@ejemplo.com"
              onChange={event => setForm({ ...form, contacto: event.target.value })}
            />
            <p className="field-hint">Teléfono o correo de contacto para coordinar la revisión de tu farmacia.</p>
          </div>

          <div className="form-field">
            <label htmlFor="app-direccion">Dirección</label>
            <input
              id="app-direccion"
              required
              maxLength={240}
              value={form.direccion}
              placeholder="Ej.: Av. Los Incas 719"
              onChange={event => setForm({ ...form, direccion: event.target.value })}
            />
            <p className="field-hint">Calle o avenida y número del local.</p>
          </div>

          <div className="form-field">
            <label htmlFor="app-departamento">Departamento</label>
            <select id="app-departamento" required value={form.departamento} onChange={event => changeDepartment(event.target.value)}>
              <option value="">Elige un departamento</option>
              {hasExtraOption(form.departamento, PERU_DEPARTMENTS) && <option value={form.departamento}>{form.departamento} (valor guardado)</option>}
              {PERU_DEPARTMENTS.map(dep => <option key={dep} value={dep}>{dep}</option>)}
            </select>
            <p className="field-hint">Los 24 departamentos del Perú y el Callao.</p>
          </div>

          <div className="form-field">
            <label htmlFor="app-provincia">Provincia</label>
            {useProvinceSelect ? (
              <select id="app-provincia" required value={form.provincia} onChange={event => changeProvince(event.target.value)}>
                <option value="">Elige una provincia</option>
                {hasExtraOption(form.provincia, AYACUCHO_PROVINCES) && <option value={form.provincia}>{form.provincia} (valor guardado)</option>}
                {AYACUCHO_PROVINCES.map(prov => <option key={prov} value={prov}>{prov}</option>)}
              </select>
            ) : (
              <input
                id="app-provincia"
                required
                maxLength={100}
                value={form.provincia}
                placeholder="Ej.: Lima"
                onChange={event => changeProvince(event.target.value)}
              />
            )}
            <p className="field-hint">{useProvinceSelect ? 'Elige una de las 11 provincias de Ayacucho.' : 'Escribe el nombre de tu provincia.'}</p>
          </div>

          <div className="form-field">
            <label htmlFor="app-distrito">Distrito</label>
            {useDistrictSelect ? (
              <select id="app-distrito" required value={form.distrito} onChange={event => setForm({ ...form, distrito: event.target.value })}>
                <option value="">Elige un distrito</option>
                {hasExtraOption(form.distrito, HUAMANGA_DISTRICT_NAMES) && <option value={form.distrito}>{form.distrito} (valor guardado)</option>}
                {HUAMANGA_DISTRICT_NAMES.map(dist => <option key={dist} value={dist}>{dist}</option>)}
              </select>
            ) : (
              <input
                id="app-distrito"
                required
                maxLength={100}
                value={form.distrito}
                placeholder="Ej.: Miraflores"
                onChange={event => setForm({ ...form, distrito: event.target.value })}
              />
            )}
            <p className="field-hint">{useDistrictSelect ? 'Elige uno de los 16 distritos de Huamanga.' : 'Escribe el nombre de tu distrito.'}</p>
          </div>

          <div className="form-field">
            <label htmlFor="app-representante">Representante</label>
            <input
              id="app-representante"
              required
              maxLength={160}
              value={form.representante}
              placeholder="Ej.: María Pérez"
              onChange={event => setForm({ ...form, representante: event.target.value })}
            />
            <p className="field-hint">Nombre de la persona responsable de la solicitud.</p>
          </div>

          <div className="card-actions">
            <button type="submit" disabled={busy}>{editing ? 'Guardar cambios' : 'Guardar borrador'}</button>
            {editing && (
              <button type="button" className="secondary-button" onClick={() => { setEditing(null); setForm(initial); }}>
                Descartar edición
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card" aria-labelledby="my-applications-title">
        <h2 id="my-applications-title">Mis solicitudes</h2>
        {itemsStatus === 'loading' && <><SkeletonCard lines={2} /><p role="status" className="visually-hidden">Cargando tus solicitudes…</p></>}
        {itemsStatus === 'error' && <p role="alert">No se pudieron cargar tus solicitudes. Revisa la conexión.</p>}
        {itemsStatus === 'ready' && !items.length && (
          <EmptyState title="Aún no tienes solicitudes.">
            Completa el formulario superior para crear tu primera solicitud de farmacia.
          </EmptyState>
        )}
        {items.length > 0 && (
          <ul className="application-list">
            {items.map(item => {
              const info = APPLICATION_STATUS_INFO[item.estado] ?? { label: item.estado, tone: 'neutral', help: 'Estado actual de tu solicitud.' };
              return (
                <li key={item.id} className="application-item">
                  <div className="application-item-head">
                    <strong>{item.nombreComercial}</strong>
                    <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
                  </div>
                  <p className="application-state-help">{info.help}</p>
                  <div className="card-actions">
                    {['BORRADOR', 'OBSERVADA'].includes(item.estado) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void action(() => client.submit(item.id, item.version), 'Solicitud enviada a revisión.')}
                      >
                        Enviar solicitud
                      </button>
                    )}
                    {['BORRADOR', 'OBSERVADA'].includes(item.estado) && (
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy}
                        onClick={() => void client.one(item.id).then(value => {
                          setEditing({ id: item.id, version: item.version });
                          const normalized = normalizeAddressForForm(value);
                          setForm({
                            nombreComercial: value.nombreComercial ?? '', contacto: value.contacto ?? '',
                            direccion: value.direccion ?? '', representante: value.representante ?? '',
                            ...normalized,
                          });
                        }).catch(error => { setMessageKind('error'); setMessage(error.message); })}
                      >
                        Editar
                      </button>
                    )}
                    {['BORRADOR', 'PENDIENTE', 'EN_REVISION', 'OBSERVADA'].includes(item.estado) && (
                      <button
                        type="button"
                        className="ff-btn ff-btn--danger"
                        disabled={busy}
                        onClick={() => setCancelTarget(item)}
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancelar solicitud"
        description={cancelTarget ? `Si cancelas la solicitud de «${cancelTarget.nombreComercial}», dejará de estar en trámite. Esta acción no se puede deshacer.` : undefined}
        variant="danger"
        confirmLabel="Sí, cancelar solicitud"
        cancelLabel="Volver"
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          if (target) void action(() => client.cancel(target.id, target.version), 'Solicitud cancelada.');
        }}
      />
    </main>
  );
}
