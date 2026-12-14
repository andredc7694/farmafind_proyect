import React, { useCallback, useEffect, useState } from 'react';
import { dateTime, productName } from './format.jsx';
import { ConfirmDialog } from '../design/Primitives.jsx';
import { ResponsiveTable } from '../design/ResponsiveTable.jsx';
import { StatusBadge } from '../design/StatusBadge.jsx';
import { SkeletonCard } from '../design/Skeleton.jsx';
import { LazyChartCanvas } from '../design/charts/LazyChartCanvas.jsx';
import { mapAdminImportsActivity } from '../design/charts/chart-mappers.js';

const shortDate = value => new Date(value).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });

/**
 * Spec 034b (T024): Panel administrativo de importaciones de farmacias.
 * Muestra farmacia, fecha, usuario, conteos y productos nuevos creados (nunca precios ni stock)
 * y permite desactivar productos erróneos con motivo auditado.
 */
export function AdminImportsPanel({ client }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(null); // { id, nombre }
  const [reason, setReason] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async (targetPage = page) => {
    setError('');
    try {
      const res = await client.listAdminImports({ pagina: targetPage, tamano: 50 });
      setData(res);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar las importaciones.');
    }
  }, [client, page]);

  useEffect(() => {
    void load(page);
  }, [load, page]);

  async function confirmDeactivate() {
    if (!target || reason.trim().length < 5) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await client.deactivateProduct(target.id, reason.trim());
      setNotice(
        res.yaDesactivado
          ? `El producto «${productName(target.nombre)}» ya estaba desactivado.`
          : `Producto «${productName(target.nombre)}» desactivado el ${dateTime(res.desactivadoAt)}. Ya no aparecerá en búsqueda ni admitirá nuevas reservas.`
      );
      setTarget(null);
      setReason('');
      await load(page);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo desactivar el producto.');
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const detail = items.find(imp => imp.importacionId === detailId) ?? null;
  const activity = mapAdminImportsActivity(items);
  // Mismo orden que el transformador (8 más recientes, de antigua a nueva); la fecha distingue farmacias repetidas.
  const activityLabels = items.slice(0, 8).reverse().map(imp => `${imp.farmaciaNombre} · ${shortDate(imp.fecha)}`);

  const resetTarget = () => { setTarget(null); setReason(''); };
  const closeDetail = () => { setDetailId(null); resetTarget(); };
  const goToPage = next => { closeDetail(); setPage(next); };

  const columns = [
    { key: 'farmacia', label: 'Farmacia', render: imp => <span className="catalog-cell">
      <strong>{imp.farmaciaNombre}</strong><small>{imp.usuarioEtiqueta}</small>
    </span> },
    { key: 'fecha', label: 'Fecha', render: imp => dateTime(imp.fecha) },
    { key: 'agregados', label: 'Agregados', align: 'right' },
    { key: 'actualizados', label: 'Actualizados', align: 'right' },
    { key: 'excluidas', label: 'Excluidas', align: 'right' },
    { key: 'nuevos', label: 'Productos nuevos', align: 'right', render: imp => imp.productosNuevos.length },
    { key: 'detalle', label: 'Detalle', render: imp => <button type="button" className="secondary-button"
      aria-label={`Ver detalle de ${imp.farmaciaNombre} del ${dateTime(imp.fecha)}`} aria-pressed={imp.importacionId === detailId}
      onClick={() => { resetTarget(); setDetailId(imp.importacionId); }}>Ver detalle</button> },
  ];

  return <section className="admin-imports" aria-labelledby="admin-imports-title">
    <h2 id="admin-imports-title">Importaciones de farmacias</h2>
    <p>Supervisión de actividad de importación y productos nuevos agregados al catálogo. Nunca se muestran precios ni stock de las farmacias.</p>

    {error && <p className="notice-error" role="alert">{error}</p>}
    {notice && <p className="notice-ok" role="status">{notice}</p>}

    {data && <LazyChartCanvas type="bar" horizontal stacked title="Actividad de importaciones"
      subtitle="Hasta 8 importaciones más recientes de esta página" labels={activityLabels} datasets={activity.datasets}
      height={Math.max(220, activityLabels.length * 36 + 70)} emptyText="Sin actividad para graficar." />}

    {!data ? <><SkeletonCard lines={4} /><p role="status" className="visually-hidden">Cargando importaciones…</p></> : items.length === 0 ? (
      <p role="status">No hay importaciones confirmadas registradas.</p>
    ) : (
      <div className={`review-layout${detail ? ' has-detail' : ''}`}>
        <section className="review-list" aria-label="Lista de importaciones">
          <ResponsiveTable caption="Actividad reciente de importaciones (sin precios ni existencias)"
            rows={items} rowKey={imp => imp.importacionId} columns={columns} />
        </section>
        {detail && <aside className="card review-detail" aria-labelledby="import-detail-title">
          <div className="detail-head">
            <h3 id="import-detail-title">Importación de {detail.farmaciaNombre}</h3>
            <button type="button" className="secondary-button" onClick={closeDetail}>Cerrar</button>
          </div>
          <p className="card-hint">{dateTime(detail.fecha)}</p>
          <h4>Productos nuevos en catálogo</h4>
          {detail.productosNuevos.length === 0 ? <p className="card-hint">Esta importación no creó productos nuevos.</p> : (
            <ul className="admin-imports__products">
              {detail.productosNuevos.map(prod => (
                <li key={prod.id}>
                  <strong>{productName(prod.nombre)}</strong>
                  {(prod.concentracion || prod.presentacion) && (
                    <small>{[prod.concentracion, prod.presentacion].filter(Boolean).join(' · ')}</small>
                  )}
                  {prod.porCompletar && <StatusBadge status="POR_COMPLETAR">Por completar</StatusBadge>}
                  {prod.estado === 'INACTIVO'
                    ? <StatusBadge status="DESACTIVADO">Desactivado</StatusBadge>
                    : <button type="button" className="action-danger" disabled={busy}
                        onClick={() => { setTarget({ id: prod.id, nombre: prod.nombre }); setReason(''); }}>
                        Desactivar producto
                      </button>}
                </li>
              ))}
            </ul>
          )}
          {target && <div className="catalog-reject">
            <h4>Desactivar producto: {productName(target.nombre)}</h4>
            <p>Un producto desactivado sale de la búsqueda pública, no admite nuevas reservas y no se reactiva al reimportar.</p>
            <label htmlFor="deactivate-product-reason">Motivo de desactivación (5 a 500 caracteres)</label>
            <textarea id="deactivate-product-reason" rows={3} minLength={5} maxLength={500} value={reason}
              onChange={event => setReason(event.target.value)} placeholder="Describe el error detectado en el producto…" />
            <div className="action-row">
              <button type="button" className="action-danger" disabled={busy || reason.trim().length < 5} onClick={() => setConfirming(true)}>
                Confirmar desactivación
              </button>
              <button type="button" className="secondary-button" disabled={busy} onClick={resetTarget}>
                Cancelar
              </button>
            </div>
          </div>}
        </aside>}
      </div>
    )}

    <div className="action-row">
      <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => goToPage(Math.max(1, page - 1))}>
        Anterior
      </button>
      <button type="button" className="secondary-button" disabled={items.length < 50} onClick={() => goToPage(page + 1)}>
        Siguiente
      </button>
    </div>

    <ConfirmDialog open={confirming} variant="danger" busy={busy} title="Desactivar producto"
      description={target ? `«${productName(target.nombre)}» saldrá de la búsqueda pública y no admitirá nuevas reservas.` : ''}
      confirmLabel="Sí, desactivar"
      onCancel={() => setConfirming(false)}
      onConfirm={() => { setConfirming(false); void confirmDeactivate(); }} />
  </section>;
}
