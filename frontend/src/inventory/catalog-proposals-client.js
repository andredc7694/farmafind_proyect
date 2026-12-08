import { apiFetch } from '../shared/api-fetch.js';
export const DOSAGE_FORM_OPTIONS = [
  { value: '', label: 'Sin forma farmacéutica' },
  { value: 'tableta', label: 'Tableta' },
  { value: 'capsula', label: 'Cápsula' },
  { value: 'jarabe', label: 'Jarabe' },
  { value: 'suspension', label: 'Suspensión' },
  { value: 'solucion', label: 'Solución' },
  { value: 'gotas', label: 'Gotas' },
  { value: 'crema', label: 'Crema' },
  { value: 'gel', label: 'Gel' },
  { value: 'unguento', label: 'Ungüento' },
  { value: 'inyectable', label: 'Inyectable (ampolla / vial)' },
  { value: 'supositorio', label: 'Supositorio' },
  { value: 'ovulo', label: 'Óvulo' },
  { value: 'sobre', label: 'Sobre / polvo' },
  { value: 'parche', label: 'Parche' },
  { value: 'spray', label: 'Spray / aerosol' },
  { value: 'inhalador', label: 'Inhalador' },
];

export const DOSAGE_FORM_LABELS = Object.fromEntries(DOSAGE_FORM_OPTIONS.filter(o => o.value).map(o => [o.value, o.label]));

export const EXCLUSION_REASON_LABELS = {
  FORMA_NO_VALIDA: 'Forma farmacéutica no reconocida',
  PRINCIPIO_ACTIVO_REQUERIDO: 'Falta principio activo (mín. 2 caracteres)',
  NOMBRE_NO_VALIDO: 'Nombre inválido',
  CONCENTRACION_NO_VALIDA: 'Concentración inválida',
  PRESENTACION_NO_VALIDA: 'Presentación inválida',
  CLASIFICACION_NO_VALIDA: 'Condición de venta inválida',
  LABORATORIO_NO_VALIDO: 'Laboratorio demasiado largo (máx. 120)',
  MARCA_NO_VALIDA: 'Marca demasiado larga (máx. 120)',
  CODIGO_NO_VALIDO: 'Código demasiado largo (máx. 60)',
  AVISO_NO_VALIDO: 'Aviso inválido',
  SUGERIDO_NO_VALIDO: 'Producto sugerido no existe o inactivo',
  FILA_NO_VALIDA: 'Fila mal formada',
};

export const PROPOSAL_STATE_LABELS = {
  PROPUESTA: 'Pendiente',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
  YA_EXISTE: 'Ya existe',
};

export const PROPOSAL_WARNING_LABELS = {
  SIN_LABORATORIO: 'Sin laboratorio',
  SIN_FORMA: 'Sin forma',
  POSIBLE_DUPLICADO: 'Posible duplicado',
};

/** D-14 A: mayúscula inicial por palabra al mostrar laboratorio o marca. */
export function formatTitleCase(value) {
  const text = String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!text) return '';
  return text.split(' ').map(word => {
    const chars = [...word];
    return chars.length ? chars[0].toLocaleUpperCase('es-PE') + chars.slice(1).join('').toLocaleLowerCase('es-PE') : '';
  }).join(' ');
}

async function failure(response) {
  const body = await response.json?.().catch(() => null);
  const message = typeof body?.message === 'string' && body.message.length > 0 && body.message.length <= 300 ? body.message : null;
  if (response.status === 401) return new Error('La sesión terminó. Inicia sesión de nuevo.');
  if (response.status === 403) {
    const err = new Error(message || 'No tienes permiso para esta acción.');
    err.status = 403;
    err.code = body?.code;
    err.acceso = body?.acceso;
    return err;
  }
  if (response.status === 404) return new Error('Recurso no visible.');
  if (response.status === 409) return new Error(message || 'Los datos cambiaron o no se pueden procesar.');
  if (response.status === 400) return new Error(message || 'Revisa los datos ingresados.');
  return new Error('No se pudo completar la solicitud.');
}

function toQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const text = qs.toString();
  return text ? `?${text}` : '';
}

export function createCatalogProposalsClient(fetchImpl = apiFetch) {
  async function get(path) {
    const response = await fetchImpl(`/api/v1${path}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw await failure(response);
    return response.json();
  }

  async function csrf() {
    const response = await fetchImpl('/api/v1/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw await failure(response);
    const data = await response.json();
    if (typeof data.csrfToken !== 'string') throw new Error('No se pudo verificar la solicitud.');
    return data.csrfToken;
  }

  async function mutate(path, method, body) {
    const token = await csrf();
    const response = await fetchImpl(`/api/v1${path}`, {
      method, credentials: 'same-origin', cache: 'no-store',
      headers: { 'X-CSRF-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await failure(response);
    if (response.status === 204) return null;
    return response.json();
  }

  return {
    listOwn: (pharmacyId, params = {}) =>
      get(`/farmacias/${encodeURIComponent(pharmacyId)}/catalogo/propuestas${toQuery(params)}`),
    submitBatch: (pharmacyId, importacionId, items) =>
      mutate(`/farmacias/${encodeURIComponent(pharmacyId)}/catalogo/propuestas`, 'POST', {
        ...(importacionId ? { importacionId } : {}), items,
      }),
    /** Envía en lotes automáticos de hasta 1000 filas (FR-012 / US3). */
    async submitChunked(pharmacyId, importacionId, items) {
      const summary = { lotes: [], propuestas: 0, vinculadas: 0, omitidas: 0, excluidas: 0, detalle: [] };
      for (let i = 0; i < items.length; i += 1000) {
        const chunk = items.slice(i, i + 1000);
        const res = await this.submitBatch(pharmacyId, importacionId, chunk);
        summary.lotes.push(res.loteId);
        summary.propuestas += res.propuestas ?? 0;
        summary.vinculadas += res.vinculadas ?? 0;
        summary.omitidas += res.omitidas ?? 0;
        summary.excluidas += res.excluidas ?? 0;
        for (const item of res.detalle ?? []) {
          summary.detalle.push({ ...item, posicion: item.posicion + i });
        }
      }
      return summary;
    },
    reviewAccess: () => get('/plataforma/catalogo/acceso'),
    listForReviewer: (params = {}) => get(`/plataforma/catalogo/propuestas${toQuery(params)}`),
    startReview: propuestaIds => mutate('/plataforma/catalogo/revisiones', 'POST', { propuestaIds }),
    markSample: (revisionId, propuestaId, resultado) =>
      mutate(`/plataforma/catalogo/revisiones/${encodeURIComponent(revisionId)}/muestra/${encodeURIComponent(propuestaId)}`, 'PUT', { resultado }),
    decide: body => mutate('/plataforma/catalogo/decisiones', 'POST', body),
    listAdminImports: (params = {}) => get(`/plataforma/catalogo/importaciones${toQuery(params)}`),
    deactivateProduct: (medicamentoId, motivo) =>
      mutate(`/plataforma/catalogo/medicamentos/${encodeURIComponent(medicamentoId)}/desactivar`, 'POST', { motivo }),
  };
}
