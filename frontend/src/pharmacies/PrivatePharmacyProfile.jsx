import React, { useEffect, useState } from 'react';
import { Phone, Store, RefreshCw } from 'lucide-react';
import { createPharmacyApplicationClient } from './application-client.js';
import { StatusNotice } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';

const client = createPharmacyApplicationClient();

/** Spec 037 (Fase 4 · T028): perfil privado de la farmacia con edición optimista de contacto operativo. */
export function PrivatePharmacyProfile({ pharmacyId, capabilities = [], onLoaded }) {
  const [profile, setProfile] = useState(null);
  const [contact, setContact] = useState('');
  const [savedContact, setSavedContact] = useState('');
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const canRead = capabilities.includes('pharmacy.profile.read');
  const canWrite = capabilities.includes('pharmacy.profile.write');

  useEffect(() => {
    if (!pharmacyId || !canRead) {
      setProfile(null);
      setStatus('denied');
      onLoaded?.(null);
      return undefined;
    }
    let current = true;
    setStatus('loading');
    setMessage('');
    client.profile(pharmacyId)
      .then(value => {
        if (current) {
          setProfile(value);
          setContact(value.contacto);
          setSavedContact(value.contacto);
          setStatus('ready');
          onLoaded?.(value);
        }
      })
      .catch(failure => {
        if (current) {
          setProfile(null);
          setStatus(failure?.status === 404 ? 'unavailable'
            : failure?.status && failure.status < 500 ? 'denied' : 'error');
          onLoaded?.(null);
        }
      });
    return () => { current = false; };
  }, [pharmacyId, canRead, onLoaded, retry]);

  if (!canRead || status === 'unavailable' || status === 'denied') return null;

  async function save(event) {
    event.preventDefault();
    if (!canWrite || !profile || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const updated = await client.updateProfile(pharmacyId, contact, profile.version);
      setProfile(updated);
      setContact(updated.contacto);
      setSavedContact(updated.contacto);
      setMessage('Contacto actualizado.');
    } catch (error) {
      setMessage(error?.message || 'No se pudo actualizar el contacto.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface-card panel-section-card" aria-labelledby="private-pharmacy-profile-title">
      <div className="section-title-row">
        <Store size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="private-pharmacy-profile-title">Perfil privado de la farmacia</h2>
      </div>
      {status === 'loading' && (
        <>
          <SkeletonCard lines={2} />
          <p role="status" className="visually-hidden">Cargando perfil autorizado…</p>
        </>
      )}
      {status === 'error' && (
        <div className="private-profile-error" role="alert">
          <div className="private-profile-error__illustration" aria-hidden="true"><Store size={48} /></div>
          <h3>No pudimos cargar los datos de tu farmacia.</h3>
          <p>Revisa tu conexión e inténtalo de nuevo</p>
          <button type="button" onClick={() => setRetry(value => value + 1)}><RefreshCw size={18} aria-hidden="true" /> Reintentar</button>
        </div>
      )}
      {profile && (
        <div className="form-pattern-layout">
          <div className="form-pattern-aside"><Store size={26} aria-hidden="true"/><h3>Datos de contacto</h3><p>Información privada para coordinar la operación de tu farmacia.</p></div>
          <div className="form-pattern-fields">
          <dl className="detail-grid">
            <div>
              <dt>Dirección</dt>
              <dd>Dirección: {profile.direccion}, {profile.distrito}, {profile.provincia}.</dd>
            </div>
            <div>
              <dt>Versión</dt>
              <dd>Versión: {profile.version}</dd>
            </div>
          </dl>
          {canWrite ? (
            <form className="stacked-form" onSubmit={save}>
              <div className="form-field">
                <label htmlFor="private-profile-contact">
                  <Phone size={15} strokeWidth={2} aria-hidden="true" /> Contacto operativo
                </label>
                <input
                  id="private-profile-contact"
                  value={contact}
                  minLength={1}
                  maxLength={160}
                  required
                  onChange={event => setContact(event.target.value)}
                />
              </div>
              {contact !== savedContact && <div className="unsaved-bar"><strong>Tienes cambios sin guardar</strong><div><button type="button" className="secondary-button" onClick={() => setContact(savedContact)}>Descartar</button><button type="submit" disabled={busy || contact.trim().length < 1 || contact.trim().length > 160}>{busy ? 'Guardando…' : 'Guardar cambios'}</button></div></div>}
            </form>
          ) : (
            <p>Contacto: {profile.contacto}</p>
          )}
          </div>
        </div>
      )}
      {message && (
        <StatusNotice kind={message.startsWith('Contacto actualizado') ? 'ok' : 'error'}>
          {message}
        </StatusNotice>
      )}
    </section>
  );
}
