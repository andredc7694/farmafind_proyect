import React, { useState } from 'react';
import { PreviewResults } from './PreviewResults.jsx';
import { DirectPreviewResults } from './DirectPreviewResults.jsx';
import { ExclusionConfirm } from './ExclusionConfirm.jsx';
import { ProposePending } from './ProposePending.jsx';

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `direct-${crypto.randomUUID()}`;
  }
  return `direct-${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

export const fieldLabels = {
  nombre: 'Producto', precioReferencial: 'Precio', cantidadFisica: 'Stock',
};
export const optionalFieldLabels = {
  concentracion: 'Concentración (opcional)',
  presentacion: 'Presentación (opcional)',
  clasificacion: 'Clasificación / condición de venta (opcional)',
  formaFarmaceutica: 'Forma farmacéutica (opcional)',
  unidadesPorEnvase: 'Unidades por envase (opcional)',
  unidadesPorFraccion: 'Unidades por fracción (opcional)',
  precioFraccion: 'Precio fracción (opcional)',
  precioUnidad: 'Precio unidad (opcional)',
  unidadesSueltas: 'Unidades sueltas en stock (opcional)',
  principioActivo: 'Principio activo (opcional)',
  codigo: 'Código (opcional)',
  laboratorio: 'Laboratorio (opcional)',
  marca: 'Marca / Nombre comercial (opcional)',
  moneda: 'Moneda (metadato, opcional)',
};
const allFieldLabels = { ...fieldLabels, ...optionalFieldLabels };
const fields = Object.keys(fieldLabels);
const optionalFields = Object.keys(optionalFieldLabels);

/**
 * Importación en un paso (F02.1 + F02.2 + Spec 034a):
 * - Solo son obligatorios Producto, Precio y Stock; el resto es opcional.
 * - Muestra claramente qué columna se entendió como qué, con opción de corregir y reutilizar perfiles guardados.
 */
export function ImportPreview({ pharmacyId = null, onInspect, onProfiles, onSaveProfile, onPreview, onConfirm,
  onDirectPreview, onDirectExecute, directPreview = null, onReset,
  preview, busy, canConfirm = true, error = '' }) {
  const [file, setFile] = useState(null);
  const [inspection, setInspection] = useState(null);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [mapping, setMapping] = useState({});
  const [adjusting, setAdjusting] = useState(false);
  const [working, setWorking] = useState(false);
  const [profiles, setProfiles] = useState([]);
  const [profileName, setProfileName] = useState('');
  const [profileError, setProfileError] = useState('');
  const [confirmExclusions, setConfirmExclusions] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());

  const isDirectMode = Boolean(onDirectPreview && onDirectExecute);
  const activePreview = isDirectMode ? directPreview : preview;
  const candidate = inspection?.candidatos[candidateIndex] ?? null;
  const questions = candidate ? candidate.preguntas : [];
  const complete = fields.every(field => mapping[field]);
  const selectionFor = (analysis, item) => ({ sheet: item.sheet, headerRow: item.headerRow, digest: analysis.huella });
  const compatibleProfiles = candidate ? profiles.filter(profile => profile.version === 1 &&
    profile.headerDigest === candidate.headerDigest && profile.sheet === candidate.sheet && profile.headerRow === candidate.headerRow) : [];

  async function runPreview(nextFile, nextMapping, selection) {
    setConfirmExclusions(false);
    setIdempotencyKey(makeIdempotencyKey());
    if (isDirectMode) {
      await onDirectPreview(nextFile, nextMapping, selection);
    } else if (onPreview) {
      await onPreview(nextFile, nextMapping, selection);
    }
  }

  async function choose(next) {
    setFile(next); setInspection(null); setMapping({}); setAdjusting(false); setCandidateIndex(0); setProfileError('');
    setConfirmExclusions(false); setIdempotencyKey(makeIdempotencyKey());
    onReset?.();
    if (!next || !onInspect) return;
    setWorking(true);
    try {
      const analysis = await onInspect(next);
      if (!analysis) return;
      setInspection(analysis);
      const first = analysis.candidatos[0];
      if (!first) return;
      let loadedProfiles = [];
      if (onProfiles) {
        try { loadedProfiles = await onProfiles(); setProfiles(loadedProfiles); }
        catch { setProfiles([]); }
      }
      const matchedProfile = loadedProfiles.find(profile => profile.version === 1 &&
        profile.headerDigest === first.headerDigest && profile.sheet === first.sheet && profile.headerRow === first.headerRow);
      const effectiveMapping = matchedProfile ? matchedProfile.mapping : first.mapping;
      setMapping(effectiveMapping);
      if (matchedProfile || first.preguntas.length === 0) {
        await runPreview(next, effectiveMapping, selectionFor(analysis, first));
      }
    } finally { setWorking(false); }
  }
  async function revalidate(nextMapping = mapping) {
    if (!file || !candidate) return;
    setWorking(true);
    try { await runPreview(file, nextMapping, selectionFor(inspection, candidate)); }
    finally { setWorking(false); }
  }
  function chooseSheet(index) {
    setCandidateIndex(index); setMapping(inspection.candidatos[index].mapping);
    setConfirmExclusions(false); setIdempotencyKey(makeIdempotencyKey());
    onReset?.();
  }
  async function saveProfile() {
    if (!preview?.importacionId || !onSaveProfile || !profileName.trim()) return;
    setProfileError('');
    try {
      const saved = await onSaveProfile(preview.importacionId, profileName.trim());
      setProfiles(current => [...current, saved]); setProfileName('');
    } catch (err) { setProfileError(err.message || 'No se pudo guardar el perfil.'); }
  }
  const columnSelect = (field, label, optional = false) => <label key={field}>{label}
    <select aria-label={label} value={mapping[field] ?? ''} onChange={event => {
      const value = event.target.value;
      setMapping(current => {
        const next = { ...current };
        if (optional && !value) delete next[field]; else next[field] = value;
        return next;
      });
    }}>
      <option value="">{optional ? 'Sin columna' : 'Elegir columna…'}</option>
      {candidate.headers.map(header => <option key={header} value={header}>{header}</option>)}
    </select>
  </label>;

  const detectedSummary = candidate
    ? [...fields, ...optionalFields].filter(field => mapping[field]).map(field => `${allFieldLabels[field]}: ${mapping[field]}`)
    : [];
  const pending = preview ? preview.filas.filter(row => row.errorCode === 'REFERENCIA_NO_CONCILIADA').length : 0;

  return <section aria-labelledby="import-title">
    <h2 id="import-title">Importar inventario</h2>
    <p>Elige tu archivo: lo analizamos solos y te mostramos qué columna entendimos como cada dato antes de guardar nada.</p>
    <label htmlFor="inventory-file">Archivo CSV o XLSX</label>
    <input id="inventory-file" type="file" accept=".csv,.xlsx" disabled={busy}
      onChange={event => void choose(event.target.files?.[0] ?? null)} />
    {working && <p role="status">Analizando el archivo…</p>}
    {!working && error && <p role="status" className="import-error">{error}</p>}

    {inspection && !candidate && <p role="alert">No encontramos columnas de inventario en ninguna hoja
      ({inspection.hojasIgnoradas?.join(', ')}). La hoja debe tener al menos una fila de encabezados con producto (o principio activo),
      precio y stock.</p>}

    {candidate && detectedSummary.length > 0 && <div className="surface-card" aria-label="Columnas detectadas">
      <p><strong>Columnas detectadas en «{candidate.sheet}» (fila {candidate.headerRow}):</strong> {detectedSummary.join(' · ')}
        {!mapping.clasificacion && ' · Clasificación: No especificada (por defecto)'}
        {candidate.origenDeteccion === 'GEMINI_ASISTIDO' && ' · Sugerencia asistida por IA (revisable)'}</p>
    </div>}

    {candidate && questions.length > 0 && !activePreview && <fieldset>
      <legend>Solo falta esto para continuar</legend>
      {questions.map(({ campo, motivo }) => <div key={campo}>
        <p>{motivo === 'AMBIGUO' ? `Hay más de una columna posible para «${allFieldLabels[campo] ?? campo}».`
          : `No encontramos la columna de «${allFieldLabels[campo] ?? campo}» en la hoja «${candidate.sheet}».`}</p>
        {motivo === 'FALTA' && campo === 'cantidadFisica' && inspection.hojasConStock?.length > 0 && <p>
          Hay stock en otra hoja: {inspection.hojasConStock.map(item => `«${item.hoja}», columna «${item.columna}»`).join('; ')}.
          No lo combinamos automáticamente.</p>}
        {columnSelect(campo, allFieldLabels[campo] ?? campo, optionalFields.includes(campo))}
      </div>)}
      <button type="button" disabled={busy || working || !complete} onClick={() => void revalidate()}>Continuar</button>
    </fieldset>}

    {candidate && <p><button type="button" aria-expanded={adjusting} onClick={() => setAdjusting(open => !open)}>Ajustar columnas</button></p>}
    {candidate && adjusting && <fieldset>
      <legend>Ajuste manual</legend>
      {inspection.candidatos.length > 1 && <label>Hoja
        <select value={candidateIndex} onChange={event => chooseSheet(Number(event.target.value))}>
          {inspection.candidatos.map((item, index) => <option key={`${item.sheet}-${item.headerRow}`} value={index}>{item.sheet}, fila {item.headerRow}</option>)}
        </select></label>}
      {compatibleProfiles.length > 0 && <label>Perfil compatible de esta farmacia
        <select defaultValue="" onChange={event => {
          const profile = compatibleProfiles.find(item => item.id === event.target.value);
          if (profile) setMapping(profile.mapping);
        }}>
          <option value="">Elegir…</option>
          {compatibleProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
        </select></label>}
      {fields.map(field => columnSelect(field, fieldLabels[field]))}
      {optionalFields.map(field => columnSelect(field, optionalFieldLabels[field], true))}
      <button type="button" disabled={busy || working || !complete} onClick={() => void revalidate()}>Actualizar vista previa</button>
    </fieldset>}

    {isDirectMode && directPreview && (() => {
      const resumen = directPreview.resumen;
      const validCount = resumen.nuevos + resumen.actualizaran + resumen.sinCambios;
      const needsConfirm = directPreview.requiereConfirmacionExclusiones && resumen.excluidas > 0;
      const canSubmit = canConfirm && !busy && !working && validCount > 0 && (!needsConfirm || confirmExclusions);
      return <div>
        <h3>Vista previa directa (sin cambios guardados todavía)</h3>
        {candidate && <p>Hoja «{candidate.sheet}» · {fields.map(field => `${fieldLabels[field]}: ${mapping[field]}`).join(' · ')}</p>}
        <DirectPreviewResults key={directPreview.huella} preview={directPreview} />
        {needsConfirm && <div className="surface-card" role="region" aria-label="Confirmación de exclusiones">
          <p><strong>Hay {resumen.excluidas} fila(s) excluida(s)</strong> (inválidas, repetidas, desactivadas o con conflicto de reservas). No frenan el resto del archivo, pero debes confirmar su exclusión antes de importar.</p>
          <label>
            <input type="checkbox" checked={confirmExclusions}
              onChange={event => setConfirmExclusions(event.target.checked)} />
            {' '}Confirmo excluir {resumen.excluidas} fila(s) observada(s) e importar las {validCount} fila(s) válidas.
          </label>
        </div>}
        {canConfirm && <p>
          <button type="button" disabled={!canSubmit} onClick={() => void onDirectExecute(
            file,
            mapping,
            candidate ? selectionFor(inspection, candidate) : undefined,
            idempotencyKey,
            needsConfirm ? { totalExcluidas: resumen.excluidas, confirmar: true } : undefined
          )}>
            Importar al inventario
          </button>
        </p>}
      </div>;
    })()}

    {!isDirectMode && preview && <div>
      <h3>Vista previa: {preview.estado}</h3>
      {candidate && <p>Hoja «{candidate.sheet}» · {fields.map(field => `${fieldLabels[field]}: ${mapping[field]}`).join(' · ')}</p>}
      <p>Caduca: {new Date(preview.caducaEn).toLocaleString('es-PE')}</p>
      <p>{preview.filas.length} filas; {preview.incidencias?.length ?? preview.errores.length} incidencias.</p>
      {preview.errores.length > 0 && <p>Un error bloquea el archivo completo: no se guarda nada hasta que todas las filas estén listas.
        {pending > 0 && ' Los pendientes de catálogo no existen todavía en el catálogo de FarmaFind; no se descartan ni se equiparan a otros.'}</p>}
      {preview.reemplazos && (preview.reemplazos.reemplazables > 0 || preview.reemplazos.bloqueadosPorReservas > 0) && <div role="status" className="surface-card">
        {preview.reemplazos.reemplazables > 0 && <p><strong>Se reemplazarán {preview.reemplazos.reemplazables} productos sin laboratorio</strong> al confirmar (pasarán a 0 unidades conservando su historial y reservas, para que no salgan duplicados en la búsqueda).</p>}
        {preview.reemplazos.bloqueadosPorReservas > 0 && <p><strong>{preview.reemplazos.bloqueadosPorReservas} productos sin laboratorio no podrán reemplazarse todavía</strong> porque tienen reservas abiertas; vuelve a importar cuando se cierren.</p>}
      </div>}
      <PreviewResults key={preview.importacionId} preview={preview} />
      {canConfirm && pharmacyId && pending > 0 && <ProposePending key={`propose-${preview.importacionId}`}
        pharmacyId={pharmacyId} importacionId={preview.importacionId} rows={preview.filas} />}
      {canConfirm && <button type="button" disabled={busy || preview.errores.length > 0}
        onClick={() => void onConfirm(preview.importacionId)}>Confirmar archivo completo</button>}
      {canConfirm && preview.errores.length > 0 && <ExclusionConfirm key={`excluir-${preview.importacionId}`} rows={preview.filas}
        busy={busy} onConfirm={exclusion => onConfirm(preview.importacionId, exclusion)} />}
      {canConfirm && onSaveProfile && candidate && preview.errores.length === 0 && <div>
        <label htmlFor="import-profile-name">Nombre del perfil de columnas</label>
        <input id="import-profile-name" maxLength={80} value={profileName} onChange={event => setProfileName(event.target.value)} />
        <button type="button" disabled={busy || !profileName.trim()} onClick={() => void saveProfile()}>Guardar perfil para esta farmacia</button>
        {profileError && <p role="alert">{profileError}</p>}
      </div>}
    </div>}
  </section>;
}
