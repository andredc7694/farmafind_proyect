import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { ManageCatalogProposals, CatalogProposalConflictError, CatalogProposalForbiddenError,
  CatalogProposalNotVisibleError, prepareProposalPayload } from '../../src/modules/medicamentos/application/catalog-proposals.js';
import { createCatalogProposalsRouter } from '../../src/modules/medicamentos/presentation/catalog-proposals-router.js';
import { createAdminMembershipRouter } from '../../src/modules/usuarios/presentation/admin-memberships-router.js';
import type { CatalogProposalsPort } from '../../src/modules/medicamentos/application/catalog-proposals-ports.js';

const ORIGIN = 'http://127.0.0.1:5174';
const CSRF_KEY = Buffer.alloc(32, 7);
const SESSION = 'a'.repeat(64);
const NONCE = 'b'.repeat(64);
const CSRF = createHmac('sha256', CSRF_KEY).update('f01-csrf\0').update(NONCE).update('\0').update(SESSION).digest('hex');
const COOKIE = `ff-session-local=${SESSION}; ff-csrf-local=${NONCE}`;
const PH_ID = '11111111-1111-4111-8111-111111111111';
const PROP_ID = '22222222-2222-4222-8222-222222222222';
const REV_ID = '33333333-3333-4333-8333-333333333333';

function makeApp(overrides: Partial<CatalogProposalsPort> = {}) {
  const port: CatalogProposalsPort = {
    submit: vi.fn().mockResolvedValue({
      loteId: '44444444-4444-4444-8444-444444444444', propuestas: 1, vinculadas: 0, omitidas: 0, excluidas: 1,
      detalle: [{ posicion: 2, fila: 3, motivo: 'FORMA_NO_VALIDA' }],
    }),
    listForPharmacy: vi.fn().mockResolvedValue({
      propuestas: [], paginacion: { pagina: 1, tamano: 50, total: 0, totalPaginas: 0 },
      conteos: { total: 0, propuestas: 0, aprobadas: 0, rechazadas: 0, yaExisten: 0, automaticas: 0 },
    }),
    reviewAccess: vi.fn().mockResolvedValue('FALTA_SEGUNDO_FACTOR'),
    listForReviewer: vi.fn().mockRejectedValue(new CatalogProposalForbiddenError('Falta MFA', 'FALTA_SEGUNDO_FACTOR')),
    startReview: vi.fn().mockResolvedValue({ revisionId: REV_ID, total: 1, expiresAt: new Date(Date.now() + 600_000).toISOString(), muestra: [] }),
    markSample: vi.fn().mockResolvedValue(undefined),
    decide: vi.fn().mockResolvedValue({ aprobadas: 1, rechazadas: 0, vinculadas: 0, automaticas: 0 }),
    ...overrides,
  };
  const app = express();
  app.use('/api/v1', createAdminMembershipRouter(
    { session: vi.fn().mockResolvedValue({ userId: PH_ID }) },
    { list: vi.fn(), grant: vi.fn(), revoke: vi.fn() },
    { allowedOrigin: ORIGIN, csrfKey: CSRF_KEY, cookieSecure: false },
  ));
  app.use('/api/v1', createCatalogProposalsRouter(new ManageCatalogProposals(port), {
    allowedOrigin: ORIGIN, csrfKey: CSRF_KEY, cookieSecure: false,
  }));
  return { app, port };
}

describe('F02.2 · rutas HTTP de propuestas, revisión por lotes y acceso del revisor (T013, T015, T024, T025)', () => {
  it('acepta un lote de ~60 KB tras un router de 8 KB y conserva su límite propio', async () => {
    const { app, port } = makeApp();
    const items = Array.from({ length: 180 }, (_, index) => ({
      fila: index + 2, nombre: `Producto ${index} ${'x'.repeat(170)}`,
      principioActivo: 'sustancia', concentracion: '1 mg', presentacion: 'caja x 1',
      formaFarmaceutica: 'tableta', clasificacion: 'venta libre',
    }));
    const size = Buffer.byteLength(JSON.stringify({ items }));
    expect(size).toBeGreaterThan(55 * 1024);
    expect(size).toBeLessThan(75 * 1024);

    const proposal = await request(app).post(`/api/v1/farmacias/${PH_ID}/catalogo/propuestas`)
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF).send({ items });
    expect(proposal.status).toBe(201);
    expect(port.submit).toHaveBeenCalledOnce();

    const membership = await request(app).post(`/api/v1/pharmacies/${PH_ID}/memberships`)
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF)
      .send({ padding: 'x'.repeat(9 * 1024) });
    expect(membership.status).toBe(400);
    expect(membership.body).toMatchObject({ code: 'BAD_REQUEST', message: 'Entrada no valida' });
  });

  it('D-13 A · prepareProposalPayload normaliza Vial a inyectable y deja pasar formas inválidas para exclusión fila por fila', () => {
    const out = prepareProposalPayload([
      { fila: 2, nombre: 'Ceftriaxona', principioActivo: 'ceftriaxona', concentracion: '1 g', presentacion: 'Caja x 1', formaFarmaceutica: 'Vial', clasificacion: 'Venta con receta', laboratorio: 'Portugal', marca: '—' },
      { fila: 3, nombre: 'Raro', principioActivo: 'raro', concentracion: '10 mg', presentacion: 'Caja x 1', formaFarmaceutica: 'pastilla', clasificacion: 'Venta libre', laboratorio: 'Lab', marca: '' },
    ]);
    expect(out[0]).toMatchObject({ forma: 'inyectable', laboratorio: 'Portugal', marca: '' });
    expect(out[1]).toMatchObject({ forma: 'pastilla' });
  });

  it('T025 · POST /farmacias/:id/catalogo/propuestas devuelve 201 incluso con filas excluidas y motivo por fila', async () => {
    const { app, port } = makeApp({
      submit: vi.fn().mockResolvedValue({
        loteId: '44444444-4444-4444-8444-444444444444', propuestas: 0, vinculadas: 0, omitidas: 0, excluidas: 2,
        detalle: [{ posicion: 1, fila: 2, motivo: 'FORMA_NO_VALIDA' }, { posicion: 2, fila: 3, motivo: 'PRINCIPIO_ACTIVO_REQUERIDO' }],
      }),
    });
    const res = await request(app)
      .post(`/api/v1/farmacias/${PH_ID}/catalogo/propuestas`)
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF)
      .send({ items: [
        { fila: 2, nombre: 'A', principioActivo: 'aa', concentracion: '1 mg', presentacion: 'caja x 1', formaFarmaceutica: 'pastilla', clasificacion: 'venta libre' },
        { fila: 3, nombre: 'B', principioActivo: '', concentracion: '1 mg', presentacion: 'caja x 1', formaFarmaceutica: 'tableta', clasificacion: 'venta libre' },
      ] });
    expect(res.status).toBe(201);
    expect(res.body.excluidas).toBe(2);
    expect(res.body.detalle).toHaveLength(2);
    expect(port.submit).toHaveBeenCalledOnce();
  });

  it('T024 · GET /plataforma/catalogo/acceso devuelve FALTA_SEGUNDO_FACTOR; el resto de rutas responde 403 sin segundo factor', async () => {
    const { app } = makeApp();
    const access = await request(app).get('/api/v1/plataforma/catalogo/acceso').set('Cookie', COOKIE);
    expect(access.status).toBe(200);
    expect(access.body).toEqual({ estado: 'FALTA_SEGUNDO_FACTOR' });

    const list = await request(app).get('/api/v1/plataforma/catalogo/propuestas').set('Cookie', COOKIE);
    expect(list.status).toBe(403);
    expect(list.body).toMatchObject({ code: 'MFA_REQUIRED', acceso: 'FALTA_SEGUNDO_FACTOR' });

    const unauth = await request(app).get('/api/v1/plataforma/catalogo/acceso');
    expect(unauth.status).toBe(401);
  });

  it('T015 · abrir revisión (201), marcar muestra (204) y decidir (200); 409 ante conflicto y 404 para farmacia ajena', async () => {
    const { app } = makeApp({
      listForPharmacy: vi.fn().mockRejectedValue(new CatalogProposalNotVisibleError('no visible')),
      decide: vi.fn()
        .mockResolvedValueOnce({ aprobadas: 1, rechazadas: 0, vinculadas: 0, automaticas: 2 })
        .mockRejectedValueOnce(new CatalogProposalConflictError('Muestra incompleta')),
    });
    const rev = await request(app).post('/api/v1/plataforma/catalogo/revisiones')
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF).send({ propuestaIds: [PROP_ID] });
    expect(rev.status).toBe(201);
    const mark = await request(app).put(`/api/v1/plataforma/catalogo/revisiones/${REV_ID}/muestra/${PROP_ID}`)
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF).send({ resultado: 'CORRECTA' });
    expect(mark.status).toBe(204);
    const dec = await request(app).post('/api/v1/plataforma/catalogo/decisiones')
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF).send({ propuestaIds: [PROP_ID], accion: 'APROBAR', revisionId: REV_ID });
    expect(dec.status).toBe(200);
    expect(dec.body).toEqual({ aprobadas: 1, rechazadas: 0, vinculadas: 0, automaticas: 2 });
    const conflict = await request(app).post('/api/v1/plataforma/catalogo/decisiones')
      .set('Origin', ORIGIN).set('Cookie', COOKIE).set('X-CSRF-Token', CSRF).send({ propuestaIds: [PROP_ID], accion: 'APROBAR', revisionId: REV_ID });
    expect(conflict.status).toBe(409);
    const foreign = await request(app).get(`/api/v1/farmacias/${PH_ID}/catalogo/propuestas`).set('Cookie', COOKIE);
    expect(foreign.status).toBe(404);
  });
});
