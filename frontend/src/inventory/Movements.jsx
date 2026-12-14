import React, { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { Pager, dateTime, productName, soles } from './format.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { EmptyState } from '../design/Primitives.jsx';

const pageSize = 25;
const knownReasons = {
  ENTREGA_RESERVA: 'Entrega de una reserva',
  FALTA_FISICA_RESERVA: 'Faltante físico al atender una reserva',
};

const importReason = /^Importación [0-9a-f-]{36}$/i;

/** Traduce los motivos internos; lo que escribió la persona se muestra tal cual. */
export function reasonText(reason) {
  if (importReason.test(reason)) return 'Importación de archivo';
  return knownReasons[reason] ?? reason;
}

export function reasonLabel(reason) {
  const text = reasonText(reason);
  return text === reason ? `Revisión manual: ${reason}` : text;
}

/** Spec 037 (Fase 4 · T031): movimientos recientes en tabla adaptable a tarjetas en celular. */
export function Movements({ items }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages - 1);

  const columns = [
    { key: 'fecha', label: 'Fecha', render: item => (item.occurred_at ? dateTime(item.occurred_at) : '—') },
    {
      key: 'producto',
      label: 'Producto',
      render: item => `${productName(item.nombre)}${item.concentracion ? `, ${item.concentracion}` : ''}`,
    },
    { key: 'motivo', label: 'Motivo', render: item => reasonLabel(item.motivo) },
    { key: 'stock', label: 'Stock', render: item => `${item.cantidad_antes ?? '—'} → ${item.cantidad_despues}` },
    { key: 'precio', label: 'Precio', render: item => `${soles(item.precio_antes_centavos)} → ${soles(item.precio_despues_centavos)}` },
  ];

  return (
    <section className="page-stack" aria-labelledby="movements-title">
      <div className="section-title-row">
        <ArrowLeftRight size={20} strokeWidth={2} aria-hidden="true" />
        <h2 id="movements-title">Movimientos recientes</h2>
      </div>
      {items.length === 0 ? (
        <div role="status">
          <EmptyState title="Sin movimientos registrados.">
            Los cambios de stock y precio por revisiones, importaciones o entregas aparecerán aquí.
          </EmptyState>
        </div>
      ) : (
        <>
          <ResponsiveTable
            caption="Cambios de precio y stock, del más nuevo al más antiguo"
            columns={columns}
            rows={items.slice(current * pageSize, (current + 1) * pageSize)}
            rowKey={item => item.id}
          />
          <Pager label="Páginas de movimientos" page={current} pages={pages} onPage={setPage} />
        </>
      )}
    </section>
  );
}
