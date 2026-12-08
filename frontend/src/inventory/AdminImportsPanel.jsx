import React, { useCallback, useEffect, useState } from 'react';
import { dateTime, productName } from './format.jsx';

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

  return <section aria-labelledby="admin-imports-title">
    <h2 id="admin-imports-title">Importaciones de farmacias</h2>
    <p>Supervisión de actividad de importación y productos nuevos agregados al catálogo. Nunca se muestran precios ni stock de las farmacias.</p>

    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}

    {target && <section className="surface-card" aria-labelledby="deactivate-product-title">
      <h3 id="deactivate-product-title">Desactivar producto: {productName(target.nombre)}</h3>
      <p>Un producto desactivado sale de la búsqueda pública, no admite nuevas reservas y no se reactiva al reimportar.</p>
      <label htmlFor="deactivate-product-reason">Motivo de desactivación (5 a 500 caracteres)</label>
      <textarea
        id="deactivate-product-reason"
        rows={3}
        minLength={5}
        maxLength={500}
        value={reason}
        onChange={event => setReason(event.target.value)}
        placeholder="Describe el error detectado en el producto…"
      />
      <div className="action-row">
        <button type="button" disabled={busy || reason.trim().length < 5} onClick={() => void confirmDeactivate()}>
          Confirmar desactivación
        </button>
        <button type="button" className="secondary-button" disabled={busy}
          onClick={() => { setTarget(null); setReason(''); }}>
          Cancelar
        </button>
      </div>
    </section>}

    {!data ? <p role="status">Cargando importaciones…</p> : items.length === 0 ? (
      <p role="status">No hay importaciones confirmadas registradas.</p>
    ) : (
      <div className="table-scroll">
        <table className="data-table">
          <caption>Actividad reciente de importaciones (sin precios ni existencias)</caption>
          <thead>
            <tr>
              <th>Farmacia</th>
              <th>Fecha</th>
              <th>Usuario</th>
              <th>Agregados</th>
              <th>Actualizados</th>
              <th>Excluidas</th>
              <th>Productos nuevos en catálogo</th>
            </tr>
          </thead>
          <tbody>
            {items.map(imp => (
              <tr key={imp.importacionId}>
                <td><strong>{imp.farmaciaNombre}</strong></td>
                <td>{dateTime(imp.fecha)}</td>
                <td>{imp.usuarioEtiqueta}</td>
                <td>{imp.agregados}</td>
                <td>{imp.actualizados}</td>
                <td>{imp.excluidas}</td>
                <td>
                  {imp.productosNuevos.length === 0 ? '—' : (
                    <ul>
                      {imp.productosNuevos.map(prod => (
                        <li key={prod.id}>
                          <strong>{productName(prod.nombre)}</strong>
                          {(prod.concentracion || prod.presentacion) && (
                            <> ({[prod.concentracion, prod.presentacion].filter(Boolean).join(' · ')})</>
                          )}
                          {prod.porCompletar && <> · <span className="status-badge">Por completar</span></>}
                          {prod.estado === 'INACTIVO' ? (
                            <> · <span className="status-badge">Desactivado</span></>
                          ) : (
                            <> {' '}
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={busy}
                                onClick={() => { setTarget({ id: prod.id, nombre: prod.nombre }); setReason(''); }}
                              >
                                Desactivar producto
                              </button>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    <div className="action-row">
      <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
        Anterior
      </button>
      <button type="button" className="secondary-button" disabled={items.length < 50} onClick={() => setPage(p => p + 1)}>
        Siguiente
      </button>
    </div>
  </section>;
}
