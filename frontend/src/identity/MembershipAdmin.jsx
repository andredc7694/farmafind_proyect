import React, { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { createMembershipAdminClient } from './membership-admin-client.js';
import { ConfirmDialog, StatusNotice } from '../design/Primitives.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';

const client = createMembershipAdminClient();

/** Only a successful server response reveals this view; the browser grants nothing. */
export function MembershipAdmin({ pharmacyId }) {
  const [status, setStatus] = useState('loading');
  const [workers, setWorkers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setWorkers([]);
    client.list(pharmacyId).then(rows => {
      if (active) { setWorkers(rows); setStatus('ready'); }
    }).catch(() => { if (active) setStatus('denied'); });
    return () => { active = false; };
  }, [pharmacyId]);

  async function change(action) {
    setBusy(true);
    try {
      await action();
      setWorkers(await client.list(pharmacyId));
      setStatus('ready');
    } catch { setStatus('error'); }
    finally { setBusy(false); }
  }

  if (status === 'loading') return <><SkeletonCard lines={2} /><p role="status" className="visually-hidden">Comprobando acceso a trabajadores…</p></>;
  if (status === 'denied') return null;

  return (
    <section className="surface-card panel-section-card page-stack" aria-labelledby="worker-admin-title">
      <div className="section-title-row">
        <Users size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="worker-admin-title">Trabajadores de la farmacia seleccionada</h2>
      </div>
      {status === 'error' && <StatusNotice kind="error">No se pudo completar la operación.</StatusNotice>}
      <p className="card-hint">
        Para sumar personal usa «Personal de la farmacia»: crear una cuenta o invitar a una cuenta existente.
      </p>
      <ul className="reservation-queue">
        {workers.map(worker => (
          <li key={worker.id} className="invitation-item">
            <div className="panel-card-head">
              <span>{worker.userId}</span>
              <StatusBadge status={worker.status}>{worker.status}</StatusBadge>
            </div>
            {worker.status === 'ACTIVA' && (
              <div className="card-actions">
                <button
                  type="button"
                  className="ff-btn ff-btn--danger"
                  disabled={busy}
                  onClick={() => setRevokeTarget(worker)}
                >
                  Revocar TRABAJADOR
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {revokeTarget && (
        <ConfirmDialog
          title="Revocar membresía de trabajador"
          description="¿Seguro que deseas revocar el acceso de este trabajador? Dejará de poder operar en tu farmacia."
          variant="danger"
          confirmLabel="Confirmar revocación"
          cancelLabel="Cancelar"
          busy={busy}
          onCancel={() => setRevokeTarget(null)}
          onConfirm={() => {
            const target = revokeTarget;
            setRevokeTarget(null);
            void change(() => client.revoke(pharmacyId, target.id));
          }}
        />
      )}
    </section>
  );
}
