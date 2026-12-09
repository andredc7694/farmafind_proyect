import type { MatchedOffer, PublicOfferRepository } from '../application/ports.js';
import type { PublicOffer, PublicPharmacy, PublicSaleLevel, PublicSaleOption } from '../contracts/public-search.js';
import type { CanonicalPublicQuery } from '../domain/public-query.js';
import type { SearchTerms } from '../domain/search-terms.js';
import { distanceKm } from '../domain/public-offer.js';
import type { GeoPublicOffer, GeoPublicPharmacy, GeolocationReadPort } from '../application/list-nearby-pharmacies.js';
import { formatDisplayTitle } from '../../medicamentos/contracts/display.js';

interface Queryable { query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>; }

export interface PublicOfferRepositoryOptions {
  /** F03.1: true solo si la composición activa F07 (su versión de search_public_offers devuelve
   *  coordenadas únicamente con ubicación verificada). Apagado: ubicacion siempre null. */
  readonly exposeVerifiedLocation?: boolean;
}

function verifiedLocation(row: Record<string, unknown>, enabled: boolean) {
  if (!enabled || row.farmacia_latitud === null || row.farmacia_latitud === undefined ||
      row.farmacia_longitud === null || row.farmacia_longitud === undefined) return null;
  const latitud = Number(row.farmacia_latitud), longitud = Number(row.farmacia_longitud);
  return Number.isFinite(latitud) && Number.isFinite(longitud) && Math.abs(latitud) <= 90 && Math.abs(longitud) <= 180
    ? { latitud, longitud } : null;
}

function parseSaleOptions(raw: unknown): readonly PublicSaleOption[] {
  const list = Array.isArray(raw) ? raw : [];
  const options: PublicSaleOption[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const nivel = String(rec.nivel ?? '');
    if (nivel !== 'ENVASE' && nivel !== 'FRACCION' && nivel !== 'UNIDAD') continue;
    options.push({
      nivel: nivel as PublicSaleLevel,
      etiqueta: String(rec.etiqueta ?? ''),
      unidadesPorNivel: Number(rec.unidadesPorNivel ?? 1),
      precioCentavos: Number(rec.precioCentavos ?? 0),
      precioUnitarioRefCentavos: Number(rec.precioUnitarioRefCentavos ?? 0),
    });
  }
  return options;
}

export class PgPublicOfferRepository implements PublicOfferRepository, GeolocationReadPort {
  constructor(private readonly database: Queryable, private readonly options: PublicOfferRepositoryOptions = {}) {}

  /** Spec 036c: f03.search_public_offers_fractional (migraciones f03/005 y f07/013). Sin palabras no consulta la base. */
  async search(terms: SearchTerms, query: CanonicalPublicQuery, maximum: number): Promise<readonly MatchedOffer[]> {
    if (terms.words.length === 0) return [];
    const result = await this.database.query('SELECT * FROM f03.search_public_offers_fractional($1,$2,$3,$4,$5)',
      [[...terms.words], [...terms.tokens], query.minimumPrice, query.maximumPrice, maximum]);
    return result.rows.map(row => ({ offer: this.offer(row, query), matches: Number(row.coincidencias) }));
  }

  /** Spec 036c: opciones actualmente publicadas con stock suficiente (solo lectura, sin conteos privados). */
  async offerOptions(pharmacyId: string, medicationId: string): Promise<PublicOffer | null> {
    const result = await this.database.query('SELECT * FROM f03.get_public_offer_options($1,$2)', [pharmacyId, medicationId]);
    const row = result.rows[0];
    if (!row) return null;
    return this.offer(row, null);
  }

  private offer(row: Record<string, unknown>, query: CanonicalPublicQuery | null): PublicOffer {
    const priceCents = Number(row.precio_centavos);
    const hasFractional = row.opciones_venta !== undefined;
    const opcionesVenta = hasFractional ? parseSaleOptions(row.opciones_venta) : undefined;
    const precioUnitarioRefCentavos = row.precio_unitario_ref_centavos !== undefined && row.precio_unitario_ref_centavos !== null
      ? Number(row.precio_unitario_ref_centavos) : undefined;
    const etiquetaUnidadRef = row.etiqueta_unidad_ref !== undefined && row.etiqueta_unidad_ref !== null
      ? String(row.etiqueta_unidad_ref) : undefined;
    return {
      medicamento: {
        id: String(row.medicamento_id), nombreComercial: String(row.nombre_comercial),
        principioActivo: String(row.principio_activo), concentracion: String(row.concentracion),
        presentacion: String(row.presentacion), clasificacion: String(row.clasificacion),
        formaFarmaceutica: String(row.forma_farmaceutica ?? ''),
        laboratorio: formatDisplayTitle(String(row.laboratorio ?? '')),
        marca: formatDisplayTitle(String(row.marca ?? '')),
      },
      farmacia: { id: String(row.farmacia_id), nombre: String(row.farmacia_nombre), direccion: String(row.farmacia_direccion),
        ubicacion: query ? verifiedLocation(row, this.options.exposeVerifiedLocation === true) : null },
      precioReferencialCentavos: priceCents,
      ...(precioUnitarioRefCentavos !== undefined ? { precioUnitarioRefCentavos } : {}),
      ...(etiquetaUnidadRef !== undefined ? { etiquetaUnidadRef } : {}),
      ...(opcionesVenta !== undefined ? { opcionesVenta } : {}),
      disponibilidadReferencial: 'DISPONIBLE' as const,
      ultimaRevision: new Date(String(row.ultima_revision)).toISOString(),
      distanciaKm: !query || query.latitude === null || row.farmacia_latitud === null || row.farmacia_latitud === undefined ||
        row.farmacia_longitud === null || row.farmacia_longitud === undefined ? null :
        distanceKm(query.latitude, query.longitude!, Number(row.farmacia_latitud), Number(row.farmacia_longitud)),
    };
  }

  async pharmacy(id: string): Promise<PublicPharmacy | null> {
    const result = await this.database.query('SELECT * FROM f03.get_public_pharmacy($1)', [id]);
    const row = result.rows[0];
    return row ? { id: String(row.farmacia_id), nombre: String(row.farmacia_nombre), direccion: String(row.farmacia_direccion) } : null;
  }

  async listPharmacies(city: string | null): Promise<readonly GeoPublicPharmacy[]> {
    const result=await this.database.query('SELECT * FROM f07.list_public_pharmacies($1)',[city]);
    return result.rows.map(row=>({id:String(row.farmacia_id),name:String(row.farmacia_nombre),
      address:String(row.farmacia_direccion),city:String(row.ciudad),
      latitude:row.farmacia_latitud===null?null:Number(row.farmacia_latitud),
      longitude:row.farmacia_longitud===null?null:Number(row.farmacia_longitud),
      verified:row.ubicacion_verificada===true,updatedAt:new Date(String(row.actualizado_en)).toISOString()}));
  }

  async listOffers(term:string|null,minimumPrice:number|null,maximumPrice:number|null):Promise<readonly GeoPublicOffer[]> {
    const result=await this.database.query('SELECT * FROM f03.search_public_offers($1,$2,$3,$4)',
      [term ?? '',minimumPrice,maximumPrice,200]);
    return result.rows.map(row=>({pharmacyId:String(row.farmacia_id),productId:String(row.medicamento_id),
      priceCents:Number(row.precio_centavos),reviewedAt:new Date(String(row.ultima_revision)).toISOString()}));
  }
}
