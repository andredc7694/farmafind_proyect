import React, { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { StatusNotice } from '../design/Primitives.jsx';

/** Spec 036 / Spec 037 (Fase 4 · T029): configuración del precio mínimo por unidad (tabletas y cápsulas). */
export function SaleSettings({ pharmacyId, client, busy = false, onUpdated }) {
  const [value, setValue] = useState('2.50');
  const [savedValue, setSavedValue] = useState('2.50');
  const [isDefault, setIsDefault] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!pharmacyId || typeof client?.saleSettings !== 'function') {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true); setError(''); setStatus('');
    client.saleSettings(pharmacyId)
      .then(cfg => {
        if (!active) return;
        setValue(Number(cfg.precioMinimoUnidad ?? 2.5).toFixed(2));
        setSavedValue(Number(cfg.precioMinimoUnidad ?? 2.5).toFixed(2));
        setIsDefault(Boolean(cfg.esDefecto));
      })
      .catch(() => { if (active) setError('No se pudo cargar el mínimo por unidad.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [pharmacyId, client]);

  if (!pharmacyId || typeof client?.saleSettings !== 'function') return null;

  async function submit(event) {
    event.preventDefault();
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100000) {
      setError('Ingresa un monto válido en soles (0 a 100 000).');
      return;
    }
    setSaving(true); setError(''); setStatus('');
    try {
      const saved = await client.saveSaleSettings(pharmacyId, Number(numeric.toFixed(2)));
      setValue(Number(saved.precioMinimoUnidad).toFixed(2));
      setSavedValue(Number(saved.precioMinimoUnidad).toFixed(2));
      setIsDefault(Boolean(saved.esDefecto));
      setStatus(`Mínimo por unidad guardado: S/ ${Number(saved.precioMinimoUnidad).toFixed(2)}.`);
      onUpdated?.(saved);
    } catch (err) {
      setError(err?.message || 'Solo el dueño o un administrador con permiso puede cambiar el mínimo por unidad.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="surface-card panel-section-card stacked-form" onSubmit={submit} aria-label="Precio mínimo por unidad">
      <div className="form-pattern-layout"><div className="form-pattern-aside"><SlidersHorizontal size={24} strokeWidth={2} aria-hidden="true" /><h3>Precio mínimo por unidad</h3><p>Define el límite de publicación y reserva de tabletas y cápsulas.</p></div><div className="form-pattern-fields">
      <p className="card-hint">Si una tableta o cápsula tiene un precio menor a este mínimo, se guarda en tu inventario pero no se publica ni se reserva por unidad.</p>
      <div className="form-field">
        <label htmlFor="sale-min-unit-price">Mínimo por unidad (S/)</label>
        <div className="input-with-action">
          <input
            id="sale-min-unit-price"
            type="number"
            min="0"
            max="100000"
            step="0.01"
            required
            disabled={loading || saving || busy}
            value={value}
            onChange={event => setValue(event.target.value)}
          />
        </div>
        {isDefault && !loading && <p className="field-hint"><small>Valor por defecto del sistema (S/ 2.50).</small></p>}
      </div>
      {value !== savedValue && <div className="unsaved-bar"><strong>Tienes cambios sin guardar</strong><div><button type="button" className="secondary-button" onClick={() => setValue(savedValue)}>Descartar</button><button type="submit" disabled={loading || saving || busy}>{saving ? 'Guardando…' : 'Guardar cambios'}</button></div></div>}
      {status && <StatusNotice kind="ok">{status}</StatusNotice>}
      {error && <StatusNotice kind="error">{error}</StatusNotice>}
      </div></div>
    </form>
  );
}
