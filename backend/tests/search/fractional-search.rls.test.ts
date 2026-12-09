import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import request from 'supertest';
import { PgPublicOfferRepository } from '../../src/modules/busqueda/infrastructure/public-offer-repository.js';
import { SearchPublicOffers, searchCacheKey } from '../../src/modules/busqueda/application/search-public-offers.js';
import { parsePublicQuery } from '../../src/modules/busqueda/domain/public-query.js';
import { createPublicSearchRouter } from '../../src/modules/busqueda/presentation/public-search-router.js';
import type { SearchCache } from '../../src/modules/busqueda/application/ports.js';

const FORBIDDEN = new Set(['farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60']);
const baseUrlText = process.env.F036C_CLUSTER_ADMIN_URL ?? process.env.F01_TEST_DATABASE_URL;
const group = baseUrlText ? describe : describe.skip;
const hex = (size: number) => randomBytes(size).toString('hex');
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

class MemoryCache implements SearchCache {
  readonly store = new Map<string, string>();
  gen = '1';
  async generation() { return this.gen; }
  async get(k: string) { return this.store.get(k) ?? null; }
  async set(k: string, payload: string) { this.store.set(k, payload); }
}

group('Spec 036c · T024 búsqueda pública fraccionada, /opciones, mínimo de farmacia, D-03 y caché v4 (PG efímero)', () => {
  let admin: Client;
  let db: Client;
  let pool: Pool;
  let dbName = '';
  let runtimeRole = '';

  let phA = '';
  let phB = '';
  let userOwner = '';
  let medCaja100 = '';
  let medCaja20 = '';
  let medResiduo = '';
  let medPorCompletar = '';

  async function connect(url: string) {
    const c = new Client({ connectionString: url });
    await c.connect();
    return c;
  }

  beforeAll(async () => {
    const url = new URL(baseUrlText!);
    if (url.hostname !== '127.0.0.1' || url.port !== '55431' || FORBIDDEN.has(url.pathname.slice(1))) {
      throw new Error('T024: solo clúster local TEST');
    }
    admin = await connect(baseUrlText!);
    const suffix = hex(6);
    dbName = `farmafind_f01_test_${suffix}`;
    runtimeRole = `f036c_f03_rt_${suffix}`;
    await admin.query(`CREATE DATABASE "${dbName}"`);
    await admin.query(`COMMENT ON DATABASE "${dbName}" IS 'FarmaFind F07 TEST efimera'`);

    const epUrl = new URL(baseUrlText!);
    epUrl.pathname = `/${dbName}`;
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/db/migrate-all.mjs'), '--env=test'], {
      cwd: repoRoot,
      env: { ...process.env, DATABASE_MIGRATE_URL: epUrl.toString() },
      stdio: 'pipe',
    });

    db = await connect(epUrl.toString());
    const rtPass = hex(24);
    await db.query(`CREATE ROLE "${runtimeRole}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${rtPass}'`);
    await db.query(`GRANT f01_runtime TO "${runtimeRole}"`);
    await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${runtimeRole}"`);

    const rtUrl = new URL(epUrl.toString()); rtUrl.username = runtimeRole; rtUrl.password = rtPass;
    pool = new Pool({ connectionString: rtUrl.toString(), max: 5 });
    pool.on('error', () => {});

    phA = randomUUID(); phB = randomUUID(); userOwner = randomUUID();
    await db.query(
      `INSERT INTO f01.usuario(id, email_canonico, alias_canonico, password_hash, estado)
       VALUES ($1, 'owner_t024@example.invalid', 'owner_t024', '$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'ACTIVO')`,
      [userOwner],
    );
    await db.query(
      `INSERT INTO f01.farmacia_referencia(id, nombre_publico, estado) VALUES ($1, 'Botica Alfa F03', 'ACTIVA'), ($2, 'Botica Beta F03', 'ACTIVA')`,
      [phA, phB],
    );
    await db.query(
      `INSERT INTO f03.farmacia_publica(farmacia_id, direccion_texto, latitud, longitud) VALUES
       ($1, 'Jr. Lima 101, Ayacucho', -13.1631, -74.2236),
       ($2, 'Av. Mariscal Cáceres 202, Ayacucho', -13.1600, -74.2200)`,
      [phA, phB],
    );

    medCaja100 = randomUUID(); medCaja20 = randomUUID(); medResiduo = randomUUID(); medPorCompletar = randomUUID();
    await db.query(
      `INSERT INTO f02.medicamento(id, nombre, principio_activo, concentracion, presentacion, forma_farmaceutica, clasificacion, laboratorio, marca, estado) VALUES
       ($1, 'paracetamol grande', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'venta libre', '', '', 'ACTIVO'),
       ($2, 'paracetamol chico', 'paracetamol', '500 mg', 'tableta x 20', 'tableta', 'venta libre', '', '', 'ACTIVO'),
       ($3, 'paracetamol residuo', 'paracetamol', '500 mg', 'tableta x 100', 'tableta', 'venta libre', '', '', 'ACTIVO'),
       ($4, 'paracetamol incompleto', NULL, '500 mg', 'tableta x 100', 'tableta', 'venta libre', '', '', 'ACTIVO')`,
      [medCaja100, medCaja20, medResiduo, medPorCompletar],
    );

    // phA vende caja x 100 a S/ 40.00 (ref 40 céntimos/tab), blíster x 10 a S/ 5.00 (50 c/u) y unidad a S/ 1.50 (BAJO mínimo 250 -> oculta!)
    // phB vende caja x 20 a S/ 16.00 (ref 80 céntimos/tab) y unidad a S/ 2.50 (publicada!)
    // medResiduo en phA tiene solo 50 tabletas (< 100 envase), sin fracción y sin unidad -> DEBE OCULTARSE!
    // medPorCompletar sin principio activo -> DEBE OCULTARSE!
    await db.query(
      `INSERT INTO f02.inventario(farmacia_id, medicamento_id, precio_centavos, unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos, cantidad_fisica, cantidad_comprometida, ultima_revision_at) VALUES
       ($1, $3, 4000, 100, 10, 500, 150, 200, 0, now()),
       ($2, $4, 1600, 20, NULL, NULL, 250, 40, 0, now()),
       ($1, $5, 5000, 100, NULL, NULL, NULL, 50, 0, now()),
       ($1, $6, 3000, 100, NULL, NULL, NULL, 300, 0, now())`,
      [phA, phB, medCaja100, medCaja20, medResiduo, medPorCompletar],
    );
  }, 90_000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (db) await db.end();
    if (admin && dbName) {
      await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [dbName]);
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`);
      if (runtimeRole) await admin.query(`DROP ROLE IF EXISTS "${runtimeRole}"`);
    }
    if (admin) await admin.end();
  });

  it('muestra solo opciones publicadas con stock, oculta residuo insuficiente y Por completar, aplica mínimo de farmacia, ordena por precioUnitarioRefCentavos y no filtra stock privado', async () => {
    const repo = new PgPublicOfferRepository(pool, { exposeVerifiedLocation: false });
    const cache = new MemoryCache();
    const metrics: string[] = [];
    const search = new SearchPublicOffers(repo, cache, { ttlSeconds: 60, candidateLimit: 50 }, { record: e => metrics.push(e) });

    const query = parsePublicQuery({ q: 'paracetamol', orden: 'precio_asc' });
    expect(searchCacheKey('1', query)).toMatch(/^farmafind:f03:v4:g1:search:/);

    const res = await search.execute(query);
    expect(res.ofertas).toHaveLength(2);
    // Orden por precio unitario de referencia: caja x 100 (40 céntimos/tab) gana a caja x 20 (80 céntimos/tab)
    expect(res.ofertas[0].medicamento.id).toBe(medCaja100);
    expect(res.ofertas[0].precioUnitarioRefCentavos).toBe(40);
    expect(res.ofertas[0].etiquetaUnidadRef).toBe('tableta');
    // En phA la unidad (150 < 250) NO se publica -> solo ENVASE y FRACCION
    expect(res.ofertas[0].opcionesVenta?.map(o => o.nivel)).toEqual(['ENVASE', 'FRACCION']);

    expect(res.ofertas[1].medicamento.id).toBe(medCaja20);
    expect(res.ofertas[1].precioUnitarioRefCentavos).toBe(80);
    expect(res.ofertas[1].opcionesVenta?.map(o => o.nivel)).toEqual(['ENVASE', 'UNIDAD']);

    // Cero conteos de stock privado en toda la respuesta JSON
    const serialized = JSON.stringify(res);
    expect(serialized).not.toMatch(/cantidadFisica|cantidadComprometida|cantidad_fisica|cantidad_comprometida|stockFisico/i);

    // Segunda llamada acierta caché v4
    await search.execute(query);
    expect(metrics).toEqual(['miss', 'hit']);

    // Entrada contaminada en caché v4 (campo extra privado) se descarta como invalid y recalcula
    const key = searchCacheKey('1', query);
    cache.store.set(key, JSON.stringify({ ...res, ofertas: [{ ...res.ofertas[0], cantidadFisica: 200 }] }));
    await search.execute(query);
    expect(metrics).toContain('invalid');
  });

  it('aplica filtro de precio D-03 sobre cualquier opción publicada con stock y expone GET /busquedas/ofertas/:pharmacyId/:medicationId/opciones', async () => {
    const repo = new PgPublicOfferRepository(pool, { exposeVerifiedLocation: false });
    const search = new SearchPublicOffers(repo, null, { ttlSeconds: 60, candidateLimit: 50 });

    // Filtro precioMax = S/ 6.00 (600 céntimos): phA coincide por su blíster de S/ 5.00, phB coincide por su tableta de S/ 2.50!
    const filtered = await search.execute(parsePublicQuery({ q: 'paracetamol', precioMaxCentavos: '600', orden: 'precio_asc' }));
    expect(filtered.ofertas).toHaveLength(2);

    // Filtro precioMin = S/ 3.00 (300) y precioMax = S/ 6.00 (600): solo phA (blíster S/ 5.00), NO phB (S/ 16.00 y S/ 2.50)
    const mid = await search.execute(parsePublicQuery({ q: 'paracetamol', precioMinCentavos: '300', precioMaxCentavos: '600' }));
    expect(mid.ofertas).toHaveLength(1);
    expect(mid.ofertas[0].farmacia.id).toBe(phA);

    // Endpoint HTTP /busquedas/ofertas/:pharmacyId/:medicationId/opciones
    const app = express();
    app.use('/api/v1', createPublicSearchRouter(search));
    const ok = await request(app).get(`/api/v1/busquedas/ofertas/${phA}/${medCaja100}/opciones`).expect(200);
    expect(ok.body.opcionesVenta).toHaveLength(2);
    expect(JSON.stringify(ok.body)).not.toMatch(/cantidadFisica|cantidadComprometida/i);

    // Residuo sin opciones disponibles -> 404
    await request(app).get(`/api/v1/busquedas/ofertas/${phA}/${medResiduo}/opciones`).expect(404);
    // UUID inválido -> 400
    await request(app).get(`/api/v1/busquedas/ofertas/no-uuid/${medCaja100}/opciones`).expect(400);

    // Si phA baja su mínimo a S/ 1.00, ahora /opciones incluye UNIDAD (S/ 1.50)
    await db.query(
      `INSERT INTO f02.configuracion_venta_farmacia(farmacia_id, precio_minimo_unidad_centavos, actualizado_por)
       VALUES ($1, 100, $2) ON CONFLICT (farmacia_id) DO UPDATE SET precio_minimo_unidad_centavos = 100`,
      [phA, userOwner],
    );
    const updated = await request(app).get(`/api/v1/busquedas/ofertas/${phA}/${medCaja100}/opciones`).expect(200);
    expect(updated.body.opcionesVenta.map((o: { nivel: string }) => o.nivel)).toEqual(['ENVASE', 'FRACCION', 'UNIDAD']);
  });
});
