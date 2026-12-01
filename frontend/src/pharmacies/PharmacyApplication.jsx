import React, { useEffect, useState } from 'react';
import { createSessionClient } from '../identity/session-client.js';
import { createPharmacyApplicationClient } from './application-client.js';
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
  BORRADOR: { label: 'Borrador', tone: 'state-neutral', help: 'Aún no se envió. Puedes editarla y enviarla cuando estés listo.' },
  PENDIENTE: { label: 'Pendiente', tone: 'state-pending', help: 'Ya fue enviada y espera que FarmaFind empiece a revisarla.' },
  EN_REVISION: { label: 'En revisión', tone: 'state-review', help: 'FarmaFind está revisando tus datos.' },
  OBSERVADA: { label: 'Observada', tone: 'state-observed', help: 'FarmaFind te pidió corregir algo. Edítala y vuelve a enviarla.' },
  APROBADA: { label: 'Aprobada', tone: 'state-approved', help: 'Tu farmacia fue aprobada y ya está activa en FarmaFind.' },
  RECHAZADA: { label: 'Rechazada', tone: 'state-rejected', help: 'La solicitud no fue aprobada. Puedes crear una nueva si corresponde.' },
  CANCELADA: { label: 'Cancelada', tone: 'state-neutral', help: 'Cancelaste esta solicitud.' },
});

function hasExtraOption(value, options) {
  return Boolean(value) && !options.includes(value);
}

export function PharmacyApplication() {
  const [session, setSession] = useState(undefined);
  const [items, setItems] = useState([]);
  const [itemsStatus, setItemsStatus] = useState('loading');
  const [form, setForm] = useState(initial);
  const [editing, setEditing] = useState(null);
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

  if (session === undefined) return <p role="status">Comprobando sesión…</p>;
  if (session === 'unavailable') return <p role="alert">No se pudo comprobar la sesión. Revisa la conexión y vuelve a intentarlo.</p>;
  if (!session) {
    return <main className="page-stack">
      <section className="card">
        <h1>Registrar mi farmacia</h1>
        <p>Inicia sesión o crea una cuenta normal para presentar una solicitud. Enviarla no otorga permisos de farmacia.</p>
        <a href="/identity?return=%2Ffarmacias%2Fsolicitar">Ir a mi cuenta</a>
      </section>
    </main>;
  }

  const useProvinceSelect = isAyacuchoDepartment(form.departamento);
  const useDistrictSelect = isHuamangaProvince(form.departamento, form.provincia);

  const isProdMode = (() => { try { return import.meta.env?.VITE_APP_MODE === 'production'; } catch { return false; } })();

  return <main className="page-stack">
    <header className="page-intro">
      <h1>Registrar mi farmacia</h1>
      <p>{isProdMode
        ? 'Guardar o enviar una solicitud no activa la farmacia hasta que FarmaFind la revise y apruebe.'
        : 'Entorno TEST/DEMO. Usa solo datos ficticios. Guardar o enviar una solicitud no activa la farmacia hasta que FarmaFind la apruebe.'}</p>
    </header>
    {message && <p className={messageKind === 'error' ? 'notice-error' : 'notice-ok'} role={messageKind === 'error' ? 'alert' : 'status'}>{message}</p>}

    <section className="card" aria-labelledby="pharmacy-app-form-title">
      <h2 id="pharmacy-app-form-title">{editing ? 'Editar solicitud' : 'Nueva solicitud'}</h2>
      <p className="card-hint">Completa los datos básicos de tu farmacia. Primero se guarda como borrador y luego puedes enviarla a revisión.</p>
      <form className="stacked-form" onSubmit={event => {
        event.preventDefault();
        void action(async () => {
          if (editing) await client.edit(editing.id, editing.version, form);
          else await client.create(form);
          setForm(initial); setEditing(null);
        }, editing ? 'Cambios guardados en tu solicitud.' : 'Borrador guardado. Cuando quieras, envíalo desde «Mis solicitudes».');
      }}>
        <div className="form-field">
          <label htmlFor="app-nombre">Nombre comercial</label>
          <input id="app-nombre" required maxLength={160} value={form.nombreComercial} placeholder="Ej.: Botica San Juan"
            onChange={event => setForm({ ...form, nombreComercial: event.target.value })} />
          <p className="field-hint">El nombre con el que tus clientes conocen la farmacia.</p>
        </div>

        <div className="form-field">
          <label htmlFor="app-contacto">Contacto ficticio</label>
          <input id="app-contacto" required maxLength={160} value={form.contacto} placeholder="Ej.: 999 000 111 o botica@ejemplo.com"
            onChange={event => setForm({ ...form, contacto: event.target.value })} />
          <p className="field-hint">Teléfono o correo de contacto para coordinar la revisión (solo datos ficticios en TEST/DEMO).</p>
        </div>

        <div className="form-field">
          <label htmlFor="app-direccion">Dirección ficticia</label>
          <input id="app-direccion" required maxLength={240} value={form.direccion} placeholder="Ej.: Av. Los Incas 719"
            onChange={event => setForm({ ...form, direccion: event.target.value })} />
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
          {useProvinceSelect
            ? <select id="app-provincia" required value={form.provincia} onChange={event => changeProvince(event.target.value)}>
                <option value="">Elige una provincia</option>
                {hasExtraOption(form.provincia, AYACUCHO_PROVINCES) && <option value={form.provincia}>{form.provincia} (valor guardado)</option>}
                {AYACUCHO_PROVINCES.map(prov => <option key={prov} value={prov}>{prov}</option>)}
              </select>
            : <input id="app-provincia" required maxLength={100} value={form.provincia} placeholder="Ej.: Lima"
                onChange={event => changeProvince(event.target.value)} />}
          <p className="field-hint">{useProvinceSelect ? 'Elige una de las 11 provincias de Ayacucho.' : 'Escribe el nombre de tu provincia.'}</p>
        </div>

        <div className="form-field">
          <label htmlFor="app-distrito">Distrito</label>
          {useDistrictSelect
            ? <select id="app-distrito" required value={form.distrito} onChange={event => setForm({ ...form, distrito: event.target.value })}>
                <option value="">Elige un distrito</option>
                {hasExtraOption(form.distrito, HUAMANGA_DISTRICT_NAMES) && <option value={form.distrito}>{form.distrito} (valor guardado)</option>}
                {HUAMANGA_DISTRICT_NAMES.map(dist => <option key={dist} value={dist}>{dist}</option>)}
              </select>
            : <input id="app-distrito" required maxLength={100} value={form.distrito} placeholder="Ej.: Miraflores"
                onChange={event => setForm({ ...form, distrito: event.target.value })} />}
          <p className="field-hint">{useDistrictSelect ? 'Elige uno de los 16 distritos de Huamanga.' : 'Escribe el nombre de tu distrito.'}</p>
        </div>

        <div className="form-field">
          <label htmlFor="app-representante">Representante ficticio</label>
          <input id="app-representante" required maxLength={160} value={form.representante} placeholder="Ej.: María Pérez"
            onChange={event => setForm({ ...form, representante: event.target.value })} />
          <p className="field-hint">Nombre de la persona responsable de la solicitud.</p>
        </div>

        <div className="card-actions">
          <button type="submit" disabled={busy}>{editing ? 'Guardar cambios' : 'Guardar borrador'}</button>
          {editing && <button type="button" className="secondary-button" onClick={() => { setEditing(null); setForm(initial); }}>Descartar edición</button>}
        </div>
      </form>
    </section>

    <section className="card" aria-labelledby="my-applications-title">
      <h2 id="my-applications-title">Mis solicitudes</h2>
      {itemsStatus === 'loading' && <p role="status">Cargando tus solicitudes…</p>}
      {itemsStatus === 'error' && <p role="alert">No se pudieron cargar tus solicitudes. Revisa la conexión.</p>}
      {itemsStatus === 'ready' && !items.length && <p>Aún no tienes solicitudes.</p>}
      {items.length > 0 && <ul className="application-list">
        {items.map(item => {
          const info = APPLICATION_STATUS_INFO[item.estado] ?? { label: item.estado, tone: 'state-neutral', help: 'Estado actual de tu solicitud.' };
          return <li key={item.id} className="application-item">
            <div className="application-item-head">
              <strong>{item.nombreComercial}</strong>
              <span className={`state-badge ${info.tone}`}>{info.label}</span>
            </div>
            <p className="application-state-help">{info.help}</p>
            <div className="card-actions">
              {['BORRADOR', 'OBSERVADA'].includes(item.estado) && <button type="button" disabled={busy}
                onClick={() => void action(() => client.submit(item.id, item.version), 'Solicitud enviada a revisión.')}>Enviar solicitud</button>}
              {['BORRADOR', 'OBSERVADA'].includes(item.estado) && <button type="button" className="secondary-button" disabled={busy}
                onClick={() => void client.one(item.id).then(value => {
                  setEditing({ id: item.id, version: item.version });
                  const normalized = normalizeAddressForForm(value);
                  setForm({
                    nombreComercial: value.nombreComercial ?? '', contacto: value.contacto ?? '',
                    direccion: value.direccion ?? '', representante: value.representante ?? '',
                    ...normalized,
                  });
                }).catch(error => { setMessageKind('error'); setMessage(error.message); })}>Editar</button>}
              {['BORRADOR', 'PENDIENTE', 'EN_REVISION', 'OBSERVADA'].includes(item.estado) && <button type="button" className="secondary-button" disabled={busy}
                onClick={() => void action(() => client.cancel(item.id, item.version), 'Solicitud cancelada.')}>Cancelar</button>}
            </div>
          </li>;
        })}
      </ul>}
    </section>
  </main>;
}
