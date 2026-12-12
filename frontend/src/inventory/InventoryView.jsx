import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, Send } from 'lucide-react';
import { createInventoryClient } from './inventory-client.js';
import { createStaffClient } from '../identity/staff-client.js';
import { ImportPreview } from './ImportPreview.jsx';
import { ImportHistory } from './ImportHistory.jsx';
import { InventoryTable } from './InventoryTable.jsx';
import { Movements } from './Movements.jsx';
import { MyProposals } from './MyProposals.jsx';
import { StatusNotice } from '../design/Primitives.jsx';
import { SkeletonTable } from '../design/Skeleton.jsx';

const client = createInventoryClient();
const staffClient = createStaffClient();

/** Cada sección lee solo lo que muestra. Sin sección (ruta de inventario) se muestran todas. */
const sectionReads = { inventario: ['inventory'], importar: [], importaciones: ['imports'], movimientos: ['movements'] };
const allReads = ['inventory', 'movements', 'imports'];
const requiredCapability = {
  inventario: 'inventory.read',
  importar: 'inventory.read',
  importaciones: 'inventory.history',
  movimientos: 'inventory.history',
};
const titles = { inventario: 'Inventario de la farmacia', importar: null, importaciones: null, movimientos: null };

export function InventoryView({ pharmacyId, capabilities = null, section = null }) {
  const [data, setData] = useState(null);
  const [names, setNames] = useState({});
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(null);
  const [directPreview, setDirectPreview] = useState(null);
  const [importTab, setImportTab] = useState('archivo');
  const [busy, setBusy] = useState(false);
  const reads = section ? sectionReads[section] : allReads;
  const shows = id => section === null || section === id;
  const holds = code => capabilities === null || capabilities.includes(code);

  async function load() {
    const results = await Promise.allSettled(reads.map(key => client[key](pharmacyId)));
    return Object.fromEntries(reads.map((key, index) => [key,
      results[index].status === 'fulfilled' ? { ok: true, value: results[index].value } : { ok: false, value: [] }]));
  }

  useEffect(() => {
    let active = true;
    setData(null); setPreview(null); setDirectPreview(null); setMessage(''); setNotice(''); setNames({});
    void load().then(next => { if (active) setData(next); });
    if (shows('importaciones') && capabilities?.includes('membership.manage')) {
      staffClient.list(pharmacyId).then(rows => {
        if (active) setNames(Object.fromEntries(rows.map(row => [row.userId, row.displayName || row.alias])));
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [pharmacyId, section]);

  async function action(work) {
    setBusy(true); setMessage(''); setNotice('');
    try { await work(); setData(await load()); return true; }
    catch (error) { setMessage(error.message || 'No se pudo completar la operación.'); return false; }
    finally { setBusy(false); }
  }

  async function inspectFile(file) {
    setBusy(true); setMessage(''); setNotice('');
    try { return await client.inspect(pharmacyId, file); }
    catch (error) { setMessage(error.message || 'No se pudo analizar el archivo.'); return null; }
    finally { setBusy(false); }
  }

  if (data === null) return <SkeletonTable rows={5} cols={5} label="Cargando inventario autorizado…" />;
  const denied = <StatusNotice kind="error">No tienes acceso al inventario de esta farmacia.</StatusNotice>;
  if (reads.length > 0 && reads.every(key => !data[key].ok)) return denied;
  if (!holds(section ? requiredCapability[section] : 'inventory.read')
      && !(section === 'importar' && (holds('inventory.import.confirm') || holds('inventory.import.preview')))) return denied;
  if (section === null && !data.inventory.ok && capabilities !== null) return denied;

  const canDirectImport = holds('inventory.import.confirm');
  const useDirectImport = canDirectImport && typeof client.directPreview === 'function' && typeof client.directExecute === 'function';
  const canImport = canDirectImport || holds('inventory.import.preview');
  const title = section ? titles[section] : 'Catálogo e inventario de la farmacia';

  return (
    <section
      className="page-stack"
      aria-label={title ? undefined : 'Inventario de la farmacia'}
      aria-labelledby={title ? 'inventory-title' : undefined}
    >
      {title && <h2 id="inventory-title">{title}</h2>}
      {message && <StatusNotice kind="error">{message}</StatusNotice>}
      {notice && <StatusNotice kind="ok">{notice}</StatusNotice>}
      {shows('inventario') && (data.inventory.ok ? (
        <InventoryTable
          items={data.inventory.value}
          pharmacyId={pharmacyId}
          client={client}
          busy={busy}
          canWrite={holds('inventory.write')}
          canReadMovements={holds('inventory.history')}
          onSettingsUpdated={() => void load().then(next => setData(next))}
          onSave={(medicationId, body) => action(async () => {
            const saved = await client.review(pharmacyId, medicationId, body);
            if (Array.isArray(saved?.avisos) && saved.avisos.length > 0) {
              setNotice(`Revisión guardada con ${saved.avisos.length} aviso(s): ${saved.avisos.map(a => a.mensaje).join(' ')}`);
            }
          })}
        />
      ) : (
        <StatusNotice kind="warning">Consulta de existencias no disponible para esta sesión.</StatusNotice>
      ))}
      {shows('importar') && canImport && (
        <div className="page-stack">
          <div role="group" aria-label="Vistas de importación" className="panel-pill-group">
            <button
              type="button"
              className="secondary-button"
              aria-pressed={importTab === 'archivo'}
              onClick={() => setImportTab('archivo')}
            >
              <FileSpreadsheet size={16} strokeWidth={2} aria-hidden="true" />
              <span>Subir archivo</span>
            </button>
            <button
              type="button"
              className="secondary-button"
              aria-pressed={importTab === 'propuestas'}
              onClick={() => setImportTab('propuestas')}
            >
              <Send size={16} strokeWidth={2} aria-hidden="true" />
              <span>Mis propuestas</span>
            </button>
          </div>
          {importTab === 'propuestas' ? (
            <MyProposals pharmacyId={pharmacyId} />
          ) : (
            <ImportPreview
              pharmacyId={pharmacyId}
              preview={preview}
              directPreview={directPreview}
              busy={busy}
              error={message}
              onReset={() => { setPreview(null); setDirectPreview(null); setNotice(''); }}
              canConfirm={canDirectImport}
              onInspect={inspectFile}
              onProfiles={() => client.profiles(pharmacyId)}
              onSaveProfile={(importId, name) => client.saveProfile(pharmacyId, importId, name)}
              onDirectPreview={useDirectImport ? ((file, mapping, selection) => action(async () => {
                setDirectPreview(await client.directPreview(pharmacyId, file, mapping, selection));
              })) : undefined}
              onDirectExecute={useDirectImport ? ((file, mapping, selection, idempotencyKey, confirmarExclusiones) => action(async () => {
                const result = await client.directExecute(pharmacyId, file, mapping, selection, idempotencyKey, confirmarExclusiones);
                setDirectPreview(null);
                setNotice(
                  `Importación directa completada: ${result.agregados} agregado(s), ${result.actualizados} actualizado(s), `
                  + `${result.sinCambios} sin cambios, ${result.excluidas} excluida(s)`
                  + `${result.conflictosReserva ? ` (${result.conflictosReserva} conflicto(s) de reserva intacto(s))` : ''}.`,
                );
              })) : undefined}
              onPreview={(file, mapping, selection) => action(async () => {
                setPreview(await (selection ? client.previewSelected(pharmacyId, file, mapping, selection)
                  : client.preview(pharmacyId, file, mapping)));
              })}
              onConfirm={(importId, exclusion) => action(async () => {
                const total = preview?.filas.length ?? 0;
                const confirmed = await (exclusion ? client.confirm(pharmacyId, importId, exclusion) : client.confirm(pharmacyId, importId));
                setPreview(null);
                const left = exclusion ? exclusion.duplicadas + exclusion.pendientes : 0;
                const rep = confirmed?.reemplazos;
                const repMsg = rep
                  ? `${rep.reemplazados ? ` Reemplazados sin laboratorio: ${rep.reemplazados}.` : ''}${rep.noReemplazadosPorReservas ? ` ${rep.noReemplazadosPorReservas} no reemplazados por reservas abiertas; vuelve a importar cuando se cierren.` : ''}`
                  : '';
                setNotice(`Importación confirmada. ${left ? `Filas importadas: ${total - left}; excluidas por tu decisión: ${left}. ` : ''}${repMsg} `
                  + 'Revisa los productos en «Inventario» y lo que cambió en «Historial».');
              })}
            />
          )}
        </div>
      )}
      {shows('importaciones') && (data.imports.ok ? (
        <ImportHistory
          records={data.imports.value}
          authorName={id => names[id] ?? null}
          onDetail={importId => client.importStatus(pharmacyId, importId)}
        />
      ) : (
        <StatusNotice kind="warning">Historial de importaciones no disponible para esta sesión.</StatusNotice>
      ))}
      {shows('movimientos') && data.movements.ok && <Movements items={data.movements.value} />}
    </section>
  );
}
