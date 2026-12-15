import React, { useEffect, useRef, useState } from 'react';
import { unitSoles } from './offer-view.js';

/**
 * Una barra con dos manijas sobre los precios por unidad presentes en los resultados.
 * El rango visible se actualiza mientras se arrastra; la lista solo al soltar (evento `change` nativo).
 * `null` significa «sin límite» en ese extremo.
 */
export function PriceRange({ values, low, high, onCommit }) {
  const last = values.length - 1;
  const from = low === null ? 0 : Math.max(0, values.findIndex(value => value >= low));
  const found = high === null ? last : values.reduce((index, value, position) => (value <= high ? position : index), 0);
  const to = Math.max(from, found);
  const [draft, setDraft] = useState([from, to]);
  const lowRef = useRef(null);
  const highRef = useRef(null);
  useEffect(() => { setDraft([from, to]); }, [from, to]);

  useEffect(() => {
    const commit = event => {
      let start = Number(lowRef.current.value);
      let end = Number(highRef.current.value);
      if (event.target === lowRef.current) start = Math.min(start, end); else end = Math.max(end, start);
      setDraft([start, end]);
      onCommit(start === 0 ? null : values[start], end === last ? null : values[end]);
    };
    const inputs = [lowRef.current, highRef.current];
    inputs.forEach(input => input.addEventListener('change', commit));
    return () => inputs.forEach(input => input.removeEventListener('change', commit));
  });

  const [start, end] = [Math.min(draft[0], last), Math.min(draft[1], last)];
  const percent = index => (last > 0 ? (index / last) * 100 : 0);

  return (
    <fieldset className="price-range">
      <legend>Precio por unidad</legend>
      <p className="price-range__value">{unitSoles(values[start])} – {unitSoles(values[end])}</p>
      <div className="price-range__bar">
        <span className="price-range__track" aria-hidden="true" />
        <span className="price-range__fill" aria-hidden="true" style={{ left: `${percent(start)}%`, right: `${100 - percent(end)}%` }} />
        <input ref={lowRef} type="range" min="0" max={last} step="1" value={start} aria-label="Precio por unidad mínimo" aria-valuetext={unitSoles(values[start])}
          style={start > last / 2 ? { zIndex: 2 } : undefined}
          onChange={event => setDraft([Math.min(Number(event.target.value), end), end])} />
        <input ref={highRef} type="range" min="0" max={last} step="1" value={end} aria-label="Precio por unidad máximo" aria-valuetext={unitSoles(values[end])}
          onChange={event => setDraft([start, Math.max(Number(event.target.value), start)])} />
      </div>
    </fieldset>
  );
}
