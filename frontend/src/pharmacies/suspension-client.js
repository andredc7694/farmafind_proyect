import { apiFetch } from '../shared/api-fetch.js';
function errorFor(response) {
  if (response.status === 401) return new Error('La sesión terminó. Inicia sesión de nuevo.');
  if (response.status === 403) return new Error('No tienes permiso o falta verificar el segundo factor (2FA).');
  if (response.status === 404) return new Error('La farmacia no está disponible para esta cuenta.');
  if (response.status === 409) return new Error('La farmacia ya cambió de estado. Actualiza la lista.');
  if (response.status === 400) return new Error('El motivo debe tener entre 8 y 500 caracteres.');
  return new Error('No se pudo completar la operación.');
}

export function createPharmacySuspensionClient(fetchImpl = apiFetch) {
  async function get(path) {
    const response = await fetchImpl(`/api/v1${path}`, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw errorFor(response);
    return response.json();
  }

  async function post(path, body) {
    const csrf = await get('/auth/csrf');
    const response = await fetchImpl(`/api/v1${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf.csrfToken,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw errorFor(response);
    return response.json();
  }

  return {
    listPlatformPharmacies: async () => (await get('/platform/pharmacies')).items ?? [],
    canManagePharmacies: async () => {
      try {
        await get('/platform/pharmacies');
        return true;
      } catch {
        return false;
      }
    },
    suspendPharmacy: (pharmacyId, motivo) =>
      post(`/platform/pharmacies/${encodeURIComponent(pharmacyId)}/suspend`, { motivo }),
    reactivatePharmacy: (pharmacyId, motivo) =>
      post(`/platform/pharmacies/${encodeURIComponent(pharmacyId)}/reactivate`, { motivo }),
    platformHistory: async pharmacyId =>
      (await get(`/platform/pharmacies/${encodeURIComponent(pharmacyId)}/status-history`)).items ?? [],
    ownerStatus: pharmacyId => get(`/farmacias/${encodeURIComponent(pharmacyId)}/estado`),
    ownerSuspended: async () => {
      try {
        return (await get('/farmacias/suspendidas')).items ?? [];
      } catch {
        return [];
      }
    },
  };
}
