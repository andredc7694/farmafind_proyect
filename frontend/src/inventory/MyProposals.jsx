import React, { useCallback, useEffect, useState } from 'react';
import {
  createCatalogProposalsClient, DOSAGE_FORM_LABELS, PROPOSAL_STATE_LABELS, PROPOSAL_WARNING_LABELS,
} from './catalog-proposals-client.js';
import { Pager, dateTime, productName } from './format.jsx';

const defaultClient = createCatalogProposalsClient();
const PAGE_SIZE = 50;

/** F02.2 (T014): «Mis propuestas» de la farmacia activa con estado, filtros, búsqueda y conteos. */
export function MyProposals({ pharmacyId, client = defaultClient }) {
  const [estado, setEstado] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await client.listOwn(pharmacyId, { estado, q: q.trim(), pagina: page + 1, tamano: PAGE_SIZE });
      setData(res);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar tus propuestas.');
    } finally {
      setLoading(false);
    }
  }, [client, pharmacyId, estado, q, page]);

  useEffect(() => { void load(); }, [load]);

  const counts = data?.conteos ?? { total: 0, propuestas: 0, aprobadas: 0, rechazadas: 0, yaExisten: 0, automaticas: 0 };
  const rows = data?.propuestas ?? [];
  const totalPages = Math.max(1, data?.paginacion?.totalPaginas ?? 1);

  return <section aria-labelledby="my-proposals-title" className="page-stack">
    <h3 id="my-proposals-title">Mis propuestas de catálogo</h3>
    <p role="status">
      Total: <strong>{counts.total}</strong> · Pendientes: <strong>{counts.propuestas}</strong> · Aprobadas: <strong>{counts.aprobadas}</strong> · Ya existen: <strong>{counts.yaExisten}</strong> (automáticas: {counts.automaticas}) · Rechazadas: <strong>{counts.rechazadas}</strong>.
    </p>
    <div className="filter-bar">
      <div role="group" aria-label="Filtrar por estado">
        {[['', 'Todas'], ['PROPUESTA', 'Pendientes'], ['APROBADA', 'Aprobadas'], ['YA_EXISTE', 'Ya existen'], ['RECHAZADA', 'Rechazadas']].map(([val, label]) =>
          <button key={val || 'all'} type="button" aria-pressed={estado === val} onClick={() => { setEstado(val); setPage(0); }}>{label}</button>)}
      </div>
      <label htmlFor="my-proposals-search">Buscar producto, laboratorio o marca</label>
      <input id="my-proposals-search" type="search" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} placeholder="Ej. paracetamol, Genfar, Panadol" />
      <button type="button" className="secondary-button" onClick={() => void load()}>Actualizar</button>
    </div>
    {loading && <p role="status">Cargando propuestas…</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && !error && rows.length === 0 && <p role="status">No hay propuestas que coincidan con este filtro.</p>}
    {!loading && !error && rows.length > 0 && <>
      <div className="table-scroll"><table className="data-table">
        <caption>Propuestas enviadas por esta farmacia</caption>
        <thead>
          <tr><th>Producto</th><th>Principio activo</th><th>Forma</th><th>Laboratorio</th><th>Marca</th><th>Estado</th><th>Detalle</th><th>Fecha</th></tr>
        </thead>
        <tbody>{rows.map(item => <tr key={item.id}>
          <td><strong>{productName(item.nombre)}</strong><br /><small>{item.concentracion} · {item.presentacion}</small></td>
          <td>{productName(item.principioActivo)}</td>
          <td>{DOSAGE_FORM_LABELS[item.formaFarmaceutica] ?? 'Sin forma'}</td>
          <td>{item.laboratorio || 'Sin laboratorio'}</td>
          <td>{item.marca || 'Genérico'}</td>
          <td>
            <strong>{PROPOSAL_STATE_LABELS[item.estado] ?? item.estado}</strong>
            {item.automatica && <small> (vinculada sola)</small>}
          </td>
          <td>
            {item.motivo ? item.motivo : item.aviso ? (PROPOSAL_WARNING_LABELS[item.aviso] ?? item.aviso) : item.medicamentoId ? 'Listo para reimportar' : 'En cola de revisión'}
          </td>
          <td>{dateTime(item.decididoAt || item.createdAt)}</td>
        </tr>)}</tbody>
      </table></div>
      <Pager label="Páginas de mis propuestas" page={page} pages={totalPages} onPage={setPage} />
    </>}
  </section>;
}
