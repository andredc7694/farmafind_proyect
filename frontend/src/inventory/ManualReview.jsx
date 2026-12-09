import React, { useEffect, useState } from 'react';

const label = item => `${item.nombre} — ${item.concentracion} — ${item.presentacion}`;

/** Revisión física manual de un producto: admite modo heredado y venta por envase/fracción/unidad. */
export function ManualReview({ client, product = null, busy, onSave }) {
  const initialPack = Number(product?.unidadesPorEnvase ?? 1);
  const initialBase = product ? Number(product.cantidadFisica ?? 0) : 0;
  const initialPacks = product ? Math.floor(initialBase / Math.max(1, initialPack)) : '';
  const initialLoose = product ? initialBase % Math.max(1, initialPack) : '';

  const [catalog, setCatalog] = useState([]);
  const [available, setAvailable] = useState(true);
  const [query, setQuery] = useState('');
  const [medicationId, setMedicationId] = useState(product?.medicamentoId ?? '');
  const [price, setPrice] = useState(product ? String(product.precioReferencial) : '');
  const [quantity, setQuantity] = useState(product ? String(product.cantidadFisica) : '');
  const [envases, setEnvases] = useState(product && initialPack > 1 ? String(initialPacks) : '');
  const [sueltas, setSueltas] = useState(product && initialPack > 1 ? String(initialLoose) : '');
  const [unidadesPorEnvase, setUnidadesPorEnvase] = useState(product && initialPack > 1 ? String(initialPack) : '');
  const [unidadesPorFraccion, setUnidadesPorFraccion] = useState(
    product?.unidadesPorFraccion !== null && product?.unidadesPorFraccion !== undefined ? String(product.unidadesPorFraccion) : '',
  );
  const [precioFraccion, setPrecioFraccion] = useState(
    product?.precioFraccion !== null && product?.precioFraccion !== undefined ? String(product.precioFraccion) : '',
  );
  const [precioUnidad, setPrecioUnidad] = useState(
    product?.precioUnidad !== null && product?.precioUnidad !== undefined ? String(product.precioUnidad) : '',
  );
  const [reason, setReason] = useState('');

  async function search(text) {
    try { setCatalog(await client.catalog(text)); setAvailable(true); }
    catch { setCatalog([]); setAvailable(false); }
  }
  useEffect(() => { void search(''); }, [client]);

  const options = product && !catalog.some(item => item.id === product.medicamentoId)
    ? [{ ...product, id: product.medicamentoId }, ...catalog] : catalog;

  const useBreakdown = envases !== '' || sueltas !== '' || unidadesPorEnvase !== '' ||
    unidadesPorFraccion !== '' || precioFraccion !== '' || precioUnidad !== '';

  function buildPayload() {
    if (!useBreakdown) {
      return {
        precioReferencial: Number(price),
        cantidadFisica: Number(quantity),
        motivo: reason,
      };
    }
    const payload = {
      precioReferencial: Number(price),
      motivo: reason,
    };
    if (envases !== '') {
      payload.envasesCompletos = Number(envases);
      payload.unidadesSueltas = sueltas === '' ? 0 : Number(sueltas);
    } else {
      payload.cantidadFisica = Number(quantity);
    }
    if (unidadesPorEnvase !== '') payload.unidadesPorEnvase = Number(unidadesPorEnvase);
    payload.unidadesPorFraccion = unidadesPorFraccion === '' ? null : Number(unidadesPorFraccion);
    payload.precioFraccion = precioFraccion === '' ? null : Number(precioFraccion);
    payload.precioUnidad = precioUnidad === '' ? null : Number(precioUnidad);
    return payload;
  }

  return <div className="surface-card">
    {!available && <p role="status">Catálogo no disponible para esta sesión.</p>}
    <form onSubmit={event => { event.preventDefault(); void search(query); }}>
      <label htmlFor="catalog-query">Buscar referencia del catálogo</label>
      <input id="catalog-query" value={query} onChange={event => setQuery(event.target.value)} maxLength={120} />
      <button type="submit" disabled={busy}>Buscar</button>
    </form>
    <form onSubmit={event => {
      event.preventDefault();
      void onSave(medicationId, buildPayload()).then(saved => { if (saved) setReason(''); });
    }}>
      <h3>Revisión física manual</h3>
      <label htmlFor="inventory-medication">Medicamento</label>
      <select id="inventory-medication" required value={medicationId} onChange={event => setMedicationId(event.target.value)}>
        <option value="">Selecciona una referencia</option>
        {options.map(item => <option key={item.id} value={item.id}>{label(item)}</option>)}
      </select>
      <label htmlFor="inventory-price">Precio referencial (S/)</label>
      <input id="inventory-price" type="number" min="0" step="0.01" required value={price}
        onChange={event => setPrice(event.target.value)} />
      <label htmlFor="inventory-quantity">Cantidad física revisada</label>
      <input id="inventory-quantity" type="number" min="0" step="1" required={envases === ''} value={quantity}
        onChange={event => setQuantity(event.target.value)} />
      <details open={useBreakdown}>
        <summary>Venta por envase, fracción y unidad (opcional)</summary>
        <label htmlFor="inventory-packs">Envases completos</label>
        <input id="inventory-packs" type="number" min="0" step="1" value={envases}
          onChange={event => setEnvases(event.target.value)} />
        <label htmlFor="inventory-loose">Unidades sueltas</label>
        <input id="inventory-loose" type="number" min="0" step="1" value={sueltas}
          onChange={event => setSueltas(event.target.value)} />
        <label htmlFor="inventory-pack-units">Unidades por envase</label>
        <input id="inventory-pack-units" type="number" min="1" max="100000" step="1" value={unidadesPorEnvase}
          onChange={event => setUnidadesPorEnvase(event.target.value)} />
        <label htmlFor="inventory-frac-units">Unidades por fracción (blíster o tira)</label>
        <input id="inventory-frac-units" type="number" min="2" max="100000" step="1" value={unidadesPorFraccion}
          onChange={event => setUnidadesPorFraccion(event.target.value)} />
        <label htmlFor="inventory-frac-price">Precio fracción (S/)</label>
        <input id="inventory-frac-price" type="number" min="0" step="0.01" value={precioFraccion}
          onChange={event => setPrecioFraccion(event.target.value)} />
        <label htmlFor="inventory-unit-price">Precio unidad (S/)</label>
        <input id="inventory-unit-price" type="number" min="0" step="0.01" value={precioUnidad}
          onChange={event => setPrecioUnidad(event.target.value)} />
      </details>
      <label htmlFor="inventory-reason">Motivo de revisión</label>
      <input id="inventory-reason" required maxLength={240} value={reason} onChange={event => setReason(event.target.value)} />
      <button type="submit" disabled={busy}>Guardar revisión</button>
    </form>
  </div>;
}
