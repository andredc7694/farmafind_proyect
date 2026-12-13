import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createSessionClient } from '../identity/session-client.js';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { createReservationsClient } from './reservations-client.js';
import { CreateReservation, RESERVATION_OFFER_ID } from './CreateReservation.jsx';
import { OwnReservations } from './OwnReservations.jsx';

const identity = createSessionClient();

export function ReservationsView({ capabilities = null }) {
  const client = useMemo(() => createReservationsClient(), []);
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [hasPharmacyReservations, setHasPharmacyReservations] = useState(false);
  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const pharmacyId = params.get('pharmacyId');
  const medicationId = params.get('medicationId');
  const hasOffer = RESERVATION_OFFER_ID.test(pharmacyId) && RESERVATION_OFFER_ID.test(medicationId);
  const loadOfferOptions = useCallback((pharmacy, medication) => client.offerOptions(pharmacy, medication), [client]);

  useEffect(() => {
    let active = true;
    client.own().then(result => { if (active) setItems(result); })
      .catch(() => { if (active) setMessage('No se pudieron consultar las reservas.'); });
    identity.memberships().then(memberships => {
      if (active) setHasPharmacyReservations(memberships.some(item => item.delegationCodes?.includes('reservation.read')));
    }).catch(() => {});
    return () => { active = false; };
  }, [client]);

  async function action(work) {
    setBusy(true); setMessage('');
    try { await work(); setItems(await client.own()); }
    catch { setMessage('No se pudo completar la operación. Comprueba tu sesión y el estado de la reserva.'); }
    finally { setBusy(false); }
  }

  return (
    <section className="reservations-shell" aria-labelledby="reservations-title">
      <header className="page-intro">
        <h1 id="reservations-title">{hasOffer ? 'Solicitar reserva' : 'Mis reservas'}</h1>
      </header>
      {message && <p className="notice-error" role="alert">{message}</p>}
      {hasOffer && (
        <CreateReservation
          pharmacyId={pharmacyId}
          medicationId={medicationId}
          initialSaleLevel={params.get('saleLevel')}
          busy={busy}
          loadOfferOptions={loadOfferOptions}
          onCreate={(productId, quantity, preference, saleLevel) => action(() => client.create(pharmacyId, productId, quantity, preference, saleLevel))}
        />
      )}
      {items ? <OwnReservations items={items} busy={busy} showHeading={hasOffer} onCancel={id => action(() => client.cancel(id))} />
        : !message && <><SkeletonCard lines={3} /><p role="status" className="visually-hidden">Cargando reservas…</p></>}
      {(hasPharmacyReservations || capabilities?.includes('reservation.read')) && (
        <div className="card-actions">
          <a className="button-link secondary-button" href="/farmacias/panel?seccion=reservas">Gestionar reservas de mi farmacia</a>
        </div>
      )}
    </section>
  );
}
