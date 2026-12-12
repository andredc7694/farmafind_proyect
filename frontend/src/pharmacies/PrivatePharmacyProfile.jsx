import React, { useEffect, useState } from 'react';
import { Phone, Store } from 'lucide-react';
import { createPharmacyApplicationClient } from './application-client.js';
import { StatusNotice } from '../design/Primitives.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';

const client = createPharmacyApplicationClient();

/** Spec 037 (Fase 4 · T028): perfil privado de la farmacia con edición optimista de contacto operativo. */
export function PrivatePharmacyProfile({ pharmacyId, capabilities = [], onLoaded }) {
  const [profile, setProfile] = useState(null);
  const [contact, setContact] = useState('');
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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
          setStatus('ready');
          onLoaded?.(value);
        }
      })
      .catch(() => {
        if (current) {
          setProfile(null);
          setStatus('error');
          onLoaded?.(null);
        }
      });
    return () => { current = false; };
  }, [pharmacyId, canRead, onLoaded]);

  if (!canRead) return null;

  async function save(event) {
    event.preventDefault();
    if (!canWrite || !profile || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const updated = await client.updateProfile(pharmacyId, contact, profile.version);
      setProfile(updated);
      setContact(updated.contacto);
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
      {status === 'error' && <StatusNotice kind="error">No se pudo consultar el perfil autorizado.</StatusNotice>}
      {profile && (
        <>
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
              <div className="card-actions">
                <button type="submit" disabled={busy || contact.trim().length < 1 || contact.trim().length > 160}>
                  {busy ? 'Guardando…' : 'Guardar contacto'}
                </button>
              </div>
            </form>
          ) : (
            <p>Contacto: {profile.contacto}</p>
          )}
        </>
      )}
      {message && (
        <StatusNotice kind={message.startsWith('Contacto actualizado') ? 'ok' : 'error'}>
          {message}
        </StatusNotice>
      )}
    </section>
  );
}
