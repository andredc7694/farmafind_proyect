import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPharmacySuspensionClient } from './suspension-client.js';

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString('es-PE');
  } catch {
    return iso;
  }
}

export function PlatformPharmacies({ client: injectedClient }) {
  const client = useMemo(() => injectedClient ?? createPharmacySuspensionClient(), [injectedClient]);
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [history, setHistory] = useState([]);
  const [motivo, setMotivo] = useState('');
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const reload = useCallback(async () => {
    setStatus('loading');
    try {
      const list = await client.listPlatformPharmacies();
      setItems(list);
      setStatus('ready');
    } catch (error) {
      setItems([]);
      setStatus(error?.message?.includes('permiso') || error?.message?.includes('2FA') ? 'denied' : 'error');
      setMessage({ kind: 'error', text: error?.message || 'No se pudo cargar la lista de farmacias.' });
    }
  }, [client]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selected = items.find(item => item.id === selectedId) ?? null;

  const loadHistory = useCallback(async pharmacyId => {
    if (!pharmacyId) {
      setHistory([]);
      return;
    }
    try {
      setHistory(await client.platformHistory(pharmacyId));
    } catch {
      setHistory([]);
    }
  }, [client]);

  useEffect(() => {
    void loadHistory(selectedId);
  }, [selectedId, loadHistory]);

  async function handleAction(kind) {
    if (!selected || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      if (kind === 'suspend') {
        const res = await client.suspendPharmacy(selected.id, motivo);
        setMessage({
          kind: 'ok',
          text: `Farmacia suspendida. Reservas abiertas canceladas: ${res.reservasCanceladas}.`,
        });
      } else {
        await client.reactivatePharmacy(selected.id, motivo);
        setMessage({ kind: 'ok', text: 'Farmacia reactivada correctamente.' });
      }
      setMotivo('');
      await reload();
      await loadHistory(selected.id);
    } catch (error) {
      setMessage({ kind: 'error', text: error?.message || 'No se pudo cambiar el estado de la farmacia.' });
    } finally {
      setBusy(false);
    }
  }

  const reasonValid = motivo.trim().length >= 8 && motivo.trim().length <= 500;

  return (
    <main className="page-stack review-page">
      <header className="page-intro">
        <h1>Gestión de estado de farmacias</h1>
        <p>
          Solo administradores de plataforma con segundo factor (2FA) verificado y capacidad explícita pueden suspender
          o reactivar farmacias ajenas. Toda acción queda auditada.
        </p>
      </header>

      {message && (
        <p className={message.kind === 'ok' ? 'notice-ok' : 'notice-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>
          {message.text}
        </p>
      )}

      {status === 'loading' && <p role="status">Cargando farmacias autorizadas…</p>}
      {status === 'denied' && (
        <p role="alert">Acceso restringido: requiere rol de administrador de plataforma, segundo factor (2FA) y capacidad explícita.</p>
      )}
      {status === 'ready' && (
        <div className={`review-layout${selected ? ' has-detail' : ''}`}>
          <section className="card review-list" aria-labelledby="platform-pharmacies-list-title">
            <h2 id="platform-pharmacies-list-title">Farmacias ({items.length})</h2>
            {items.length === 0 ? (
              <p>No hay farmacias disponibles para gestionar.</p>
            ) : (
              <ul>
                {items.map(item => (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={item.id === selectedId}
                      onClick={() => {
                        setSelectedId(item.id);
                        setMotivo('');
                        setMessage(null);
                      }}
                    >
                      <strong>{item.nombrePublico}</strong>{' '}
                      <span className={`state-badge state-${item.estado === 'ACTIVA' ? 'approved' : 'rejected'}`}>
                        {item.estado === 'ACTIVA' ? 'Activa' : 'Suspendida'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected && (
            <section className="card" aria-labelledby="platform-pharmacy-detail-title">
              <h2 id="platform-pharmacy-detail-title">{selected.nombrePublico}</h2>
              <p>
                Estado actual:{' '}
                <strong>{selected.estado === 'ACTIVA' ? 'Activa' : 'Suspendida'}</strong>
              </p>

              <label htmlFor="suspension-reason">Motivo obligatorio (8 a 500 caracteres)</label>
              <textarea
                id="suspension-reason"
                rows={3}
                minLength={8}
                maxLength={500}
                value={motivo}
                onChange={event => setMotivo(event.target.value)}
                placeholder="Describe el motivo auditable de la suspensión o reactivación…"
              />

              <div className="action-row">
                {selected.estado === 'ACTIVA' && selected.canSuspend && (
                  <button
                    type="button"
                    disabled={busy || !reasonValid}
                    onClick={() => handleAction('suspend')}
                  >
                    {busy ? 'Procesando…' : 'Suspender farmacia'}
                  </button>
                )}
                {selected.estado === 'INACTIVA' && selected.canReactivate && (
                  <button
                    type="button"
                    disabled={busy || !reasonValid}
                    onClick={() => handleAction('reactivate')}
                  >
                    {busy ? 'Procesando…' : 'Reactivar farmacia'}
                  </button>
                )}
              </div>

              <h3>Historial de auditoría</h3>
              {history.length === 0 ? (
                <p>Sin cambios de estado registrados.</p>
              ) : (
                <ul>
                  {history.map(entry => (
                    <li key={entry.id}>
                      <strong>{entry.accion === 'SUSPENDER' ? 'Suspendida' : 'Reactivada'}</strong> — {entry.motivo}
                      {entry.accion === 'SUSPENDER' ? ` (reservas canceladas: ${entry.reservasCanceladas})` : ''} ·{' '}
                      <time dateTime={entry.ocurridoEn}>{formatDate(entry.ocurridoEn)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
