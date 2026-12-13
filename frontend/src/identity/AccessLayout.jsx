import React from 'react';
import { Cross, Package, ShoppingBag, Store } from 'lucide-react';

export function AccessLayout({ children }) {
  return (
    <div className="access-layout">
      <div className="access-brand">
        <div className="access-brand-name"><Cross size={21} aria-hidden="true" /> FarmaFind</div>
        <h2>Encuentra, compara y reserva tus medicamentos</h2>
        <ul className="access-benefits">
          <li><Package size={20} aria-hidden="true" /> Precios por caja, blíster o unidad</li>
          <li><ShoppingBag size={20} aria-hidden="true" /> Reserva y recoge en la farmacia</li>
          <li><Store size={20} aria-hidden="true" /> Panel propio para farmacias</li>
        </ul>
      </div>
      <div className="access-panel">{children}</div>
    </div>
  );
}
