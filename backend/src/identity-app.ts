import { createApp } from './app.js';
import { Argon2PasswordHasher } from './modules/usuarios/infrastructure/argon2-password.js';
import { PgAuthUnitOfWork } from './modules/usuarios/infrastructure/db/auth-transaction.js';
import { PgIdentityUnitOfWork } from './modules/usuarios/infrastructure/db/tenant-transaction.js';
import { IdentityUseCases } from './modules/usuarios/application/identity-use-cases.js';
import { ActivePharmacyService } from './modules/usuarios/application/active-pharmacy.js';
import { ManageMemberships } from './modules/usuarios/application/manage-memberships.js';
import { createIdentityRouter } from './modules/usuarios/presentation/auth-router.js';
import { createMembershipRouter } from './modules/usuarios/presentation/membership-router.js';
import { createAdminMembershipRouter } from './modules/usuarios/presentation/admin-memberships-router.js';
import { createRestrictedSessionGuard } from './modules/usuarios/presentation/auth-middleware.js';
import { MfaUseCases } from './modules/usuarios/application/mfa.js';
import { OwnProfileUseCases } from './modules/usuarios/application/profile.js';
import { createProfileRouter } from './modules/usuarios/presentation/profile-router.js';
import { createMfaRouter } from './modules/usuarios/presentation/mfa-router.js';
import { SecretBox } from './modules/usuarios/infrastructure/secret-box.js';
import { createStaffRouter } from './modules/usuarios/presentation/staff-router.js';
import { ManageStaff } from './modules/usuarios/application/manage-staff.js';
import { ManageStaffAccess } from './modules/usuarios/application/manage-staff-access.js';
import { AccountRecovery } from './modules/usuarios/application/account-recovery.js';
import type { AccountMessageDelivery } from './modules/usuarios/application/account-messages.js';
import { createStaffAccessRouter } from './modules/usuarios/presentation/staff-access-router.js';
import { PgStaffUnitOfWork } from './modules/usuarios/infrastructure/staff-unit-of-work.js';
import { ManagePlatformAuthorizations } from './modules/usuarios/application/manage-platform-authorizations.js';
import { PgPlatformAuthorizationUnitOfWork } from './modules/usuarios/infrastructure/platform-authorization-repository.js';
import { createPlatformAuthorizationRouter } from './modules/usuarios/presentation/platform-authorization-router.js';
import { ListCatalog } from './modules/medicamentos/application/list-catalog.js';
import { createCatalogRouter } from './modules/medicamentos/presentation/catalog-router.js';
import { AuthorizedCatalogReader } from './modules/medicamentos/infrastructure/authorized-catalog.js';
import { ManageCatalogProposals } from './modules/medicamentos/application/catalog-proposals.js';
import { PgCatalogProposalsRepository } from './modules/medicamentos/infrastructure/catalog-proposals-repository.js';
import { createCatalogProposalsRouter } from './modules/medicamentos/presentation/catalog-proposals-router.js';
import { PgInventoryTenantRunner } from './modules/inventario/infrastructure/tenant-unit-of-work.js';
import { ManualInventory } from './modules/inventario/application/manual-review.js';
import { PharmacySaleSettingsService } from './modules/inventario/application/sale-settings.js';
import { createInventoryRouter } from './modules/inventario/presentation/inventory-router.js';
import { PreviewImport } from './modules/inventario/application/preview-import.js';
import { ConfirmImport } from './modules/inventario/application/confirm-import.js';
import { createImportRouter } from './modules/inventario/presentation/import-router.js';
import { ImportProfiles } from './modules/inventario/application/import-profiles.js';
import { InspectImport } from './modules/inventario/application/inspect-import.js';
import { DirectImportUseCase } from './modules/inventario/application/direct-import.js';
import { PgDirectImportRepository } from './modules/inventario/infrastructure/direct-import-repository.js';
import { AdminCatalogImports } from './modules/inventario/application/admin-catalog-imports.js';
import { PgAdminImportsRepository } from './modules/inventario/infrastructure/admin-imports-repository.js';
import { createAdminImportsRouter } from './modules/inventario/presentation/admin-imports-router.js';
import { inspectInventoryFile, parseInventoryFile, selectInventoryFile } from './modules/inventario/infrastructure/file-parser.js';
import { selectColumnMappingAdvisor } from './modules/inventario/infrastructure/gemini-column-advisor.js';
import { createClient, type RedisClientType } from 'redis';
import type { SearchRuntimeConfig } from './config/search.js';
import { PgPublicOfferRepository } from './modules/busqueda/infrastructure/public-offer-repository.js';
import { RedisSearchCache } from './modules/busqueda/infrastructure/redis-search-cache.js';
import { RedisSearchInvalidator } from './modules/busqueda/infrastructure/search-invalidator.js';
import { SearchPublicOffers } from './modules/busqueda/application/search-public-offers.js';
import { SuggestPublicOffers } from './modules/busqueda/application/suggest-public.js';
import { createPublicSuggestRouter } from './modules/busqueda/presentation/public-suggest-router.js';
import { createPublicSearchRouter } from './modules/busqueda/presentation/public-search-router.js';
import { InMemoryPublicRateLimit, RedisPublicRateLimit, type PublicRateLimit, type RedisRateLimitClient } from './modules/busqueda/presentation/public-rate-limit.js';
import { applyProductionHttpSecurity } from './config/production-runtime.js';
import { resolvePublicRateLimit } from './config/load-test-limit.js';
import { createPublicPharmacyRouter } from './modules/busqueda/presentation/public-pharmacy-router.js';
import { InMemorySearchMetrics } from './modules/busqueda/infrastructure/in-memory-search-metrics.js';
import { PgReservationUnitOfWork } from './modules/reservas/infrastructure/reservation-unit-of-work.js';
import { CreateReservation } from './modules/reservas/application/create-reservation.js';
import { ListOwnReservations } from './modules/reservas/application/list-own-reservations.js';
import { CancelReservation } from './modules/reservas/application/cancel-reservation.js';
import { ManagePickupWindow } from './modules/reservas/application/manage-pickup-window.js';
import { ConfirmReservation } from './modules/reservas/application/confirm-reservation.js';
import { ReportPhysicalShortage } from './modules/reservas/application/report-physical-shortage.js';
import { DeliverReservation } from './modules/reservas/application/deliver-reservation.js';
import { createCustomerReservationsRouter } from './modules/reservas/presentation/customer-reservations-router.js';
import { AttentionCenter } from './modules/reservas/application/attention-center.js';
import { createPharmacyReservationsRouter } from './modules/reservas/presentation/pharmacy-reservations-router.js';
import type { ReservationRuntimeConfig } from './config/reservations.js';
import { MockAIProvider } from './modules/asistente-ia/infrastructure/mock-ai-provider.js';
import { F03PublicKnowledgeTools } from './modules/asistente-ia/infrastructure/public-knowledge-tools.js';
import { InMemoryAssistantMetrics } from './modules/asistente-ia/infrastructure/assistant-metrics.js';
import { QueryAssistant } from './modules/asistente-ia/application/query-assistant.js';
import { createAssistantRouter } from './modules/asistente-ia/presentation/assistant-router.js';
import { F03PublicAssistantGateway } from './modules/busqueda/infrastructure/public-assistant-gateway.js';
import { ConverseAssistant } from './modules/asistente-ia/application/converse-assistant.js';
import { selectConversationProvider } from './modules/asistente-ia/infrastructure/select-conversation-provider.js';
import { LoggedNoopEmailDelivery, selectEmailDelivery } from './modules/usuarios/infrastructure/ses-email-delivery.js';
import { selectGeocoder } from './modules/farmacias/infrastructure/configurable-geocoder.js';
import { loadExternalServicesConfig } from './shared/external-services/config.js';
import { RedisDailyQuotaStore, type RedisLikeClient } from './shared/external-services/daily-quota.js';
import { InMemoryReviewedSourceCatalog } from './modules/asistente-ia/infrastructure/reviewed-source-catalog.js';
import { loadApprovedFichasCatalog } from './modules/asistente-ia/infrastructure/reviewed-ficha-catalog.js';
import type { ReviewedFichaCatalog } from './modules/asistente-ia/application/conversation-ports.js';
import { createConversationRouter } from './modules/asistente-ia/presentation/conversation-router.js';
import { F03ConversationPublicTools } from './modules/asistente-ia/infrastructure/conversation-public-tools.js';
import { ListNearbyPharmacies } from './modules/busqueda/application/list-nearby-pharmacies.js';
import { createGeolocationRouter } from './modules/busqueda/presentation/geolocation-router.js';
import { PgLocationUnitOfWork } from './modules/farmacias/infrastructure/location-unit-of-work.js';
import { ManagePharmacyLocation } from './modules/farmacias/application/manage-pharmacy-location.js';
import { createLocationRouter } from './modules/farmacias/presentation/location-router.js';
import { PlatformLocationReview } from './modules/farmacias/application/platform-location-review.js';
import { PgPlatformLocationUnitOfWork } from './modules/farmacias/infrastructure/platform-location-repository.js';
import { createPlatformLocationsRouter } from './modules/farmacias/presentation/platform-locations-router.js';
import { ManageOpeningHours, ReadPublicOpeningHours } from './modules/farmacias/application/manage-opening-hours.js';
import { PgOpeningHoursUnitOfWork, PgPublicOpeningHours } from './modules/farmacias/infrastructure/opening-hours-repository.js';
import { RedisOpeningHoursCache } from './modules/busqueda/infrastructure/redis-opening-hours-cache.js';
import { createOpeningHoursRouter } from './modules/farmacias/presentation/opening-hours-router.js';
import { AddressSuggestions } from './modules/farmacias/application/address-suggestions.js';
import { NominatimGeocoder } from './modules/farmacias/infrastructure/nominatim-geocoder.js';
import { createAddressSuggestionsRouter } from './modules/farmacias/presentation/address-suggestions-router.js';
import { PgPharmacyUnitOfWork } from './modules/farmacias/infrastructure/pharmacy-unit-of-work.js';
import { ManageApplications } from './modules/farmacias/application/manage-applications.js';
import { createPharmacyApplicationRouter } from './modules/farmacias/presentation/application-router.js';
import { ReviewApplications } from './modules/farmacias/application/review-applications.js';
import { createPlatformApplicationsRouter } from './modules/farmacias/presentation/platform-applications-router.js';
import { TestDocumentService } from './modules/farmacias/infrastructure/test-document-service.js';
import { createTestDocumentRouter } from './modules/farmacias/presentation/test-document-router.js';
import { PharmacyPublicationInvalidator } from './modules/farmacias/infrastructure/publication-invalidator.js';
import { ManagePharmacyProfile } from './modules/farmacias/application/manage-pharmacy-profile.js';
import { createPharmacyProfileRouter } from './modules/farmacias/presentation/pharmacy-profile-router.js';
import { ManagePharmacySuspension } from './modules/farmacias/application/manage-pharmacy-suspension.js';
import { PgPharmacySuspensionRepository } from './modules/farmacias/infrastructure/pg-pharmacy-suspension-repository.js';
import { createPharmacySuspensionRouter } from './modules/farmacias/presentation/pharmacy-suspension-router.js';

export interface LocalIdentityRuntimeConfig {
  authDatabaseUrl: string;
  tenantDatabaseUrl: string;
  csrfKey: Buffer;
  abuseKey: Buffer;
  allowedOrigin: string;
  cookieSecure: boolean;
  /** F01.1: entrega de mensajes de cuenta. En TEST, el simulador local; sin él no se envía nada. */
  accountMessages?: AccountMessageDelivery;
  /** F01.1 US4: clave de cifrado del secreto TOTP (32 bytes). Sin ella no se montan las rutas del segundo factor. */
  mfaKey?: Buffer;
  search?: SearchRuntimeConfig;
  reservations?: ReservationRuntimeConfig;
  /** F07 is limited to isolated local TEST databases until persistent migration is authorized. */
  geolocationTest?: true;
  /** F071-FR-016: sugerencia de dirección del formulario F07.1. Apagada salvo que la composición TEST/DEMO la pida. */
  addressSuggestions?: 'nominatim';
  /** F02.5 routes are never mounted on persistent or production databases. */
  pharmaciesTest?: true;
  /** Spec 031 (F09.2): modo producción real (cookieSecure=true, trust proxy=1, CORS estricto, Redis rate limit, sin flags TEST). */
  productionMode?: boolean;
  /** Spec 035 (D-04 A): catálogo opcional TEST_ONLY solo fuera de producción. */
  reviewedFichas?: ReviewedFichaCatalog;
  /** Sprint 2 (k6): límite público por IP y minuto SOLO para una copia temporal de carga en base TEST aislada.
   *  La DEMO y cualquier otro arranque no lo definen: siguen con 60/min (búsqueda y cercanas) y 120/min (sugerencias). */
  loadTestRateLimitPerMinute?: number;
}

interface SqlClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  release(discard?: boolean): void;
}

interface SqlPool {
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  connect(): Promise<SqlClient>;
  end(): Promise<void>;
}

async function verifyPool(pool: SqlPool, required: 'f01_auth' | 'f01_runtime', forbidden: 'f01_auth' | 'f01_runtime'): Promise<void> {
  const result = await pool.query(`SELECT rolsuper, rolbypassrls,
    pg_has_role(session_user,$1,'member') AS permitted,
    pg_has_role(session_user,$2,'member') AS forbidden
    FROM pg_roles WHERE rolname=session_user`, [required, forbidden]);
  const row = result.rows[0];
  if (result.rows.length !== 1 || row.rolsuper !== false || row.rolbypassrls !== false ||
      row.permitted !== true || row.forbidden !== false) {
    throw new Error('F01: credenciales locales sin separación de roles o con privilegios excesivos');
  }
}

/** Compose identity, own memberships and EXC-01/ROL-01 local worker routes only. */
export async function createLocalIdentityApp(config: LocalIdentityRuntimeConfig, createPool: (url: string) => SqlPool) {
  const authPool = createPool(config.authDatabaseUrl);
  const tenantPool = createPool(config.tenantDatabaseUrl);
  let redisClient: RedisClientType | null = null;
  try {
    await verifyPool(authPool, 'f01_auth', 'f01_runtime');
    await verifyPool(tenantPool, 'f01_runtime', 'f01_auth');
    const hasher = new Argon2PasswordHasher();
    const dummyHash = await hasher.hash('f01-dummy-password-never-used-for-login');
    const identity = new IdentityUseCases(new PgAuthUnitOfWork(authPool, config.abuseKey),
      hasher, { now: () => new Date() }, dummyHash);
    const tenantTransactions = new PgIdentityUnitOfWork(tenantPool);
    const memberships = new ActivePharmacyService(tenantTransactions);
    const management = new ManageMemberships(tenantTransactions);
    const isProduction = config.productionMode === true;
    const http = {
      allowedOrigin: config.allowedOrigin,
      csrfKey: config.csrfKey,
      cookieSecure: isProduction ? true : config.cookieSecure,
    };
    const effectiveGeoTest = isProduction ? false : config.geolocationTest === true;
    const effectivePharmaciesTest = isProduction ? false : config.pharmaciesTest === true;
    if (effectiveGeoTest && (!config.search ||
        !/^\/farmafind_f01_test_[a-f0-9]{12}$/.test(new URL(config.tenantDatabaseUrl).pathname) ||
        new URL(config.authDatabaseUrl).pathname !== new URL(config.tenantDatabaseUrl).pathname)) {
      throw new Error('F07: solo base TEST aislada con búsqueda pública F03');
    }
    const isolatedTest = effectiveGeoTest;
    resolvePublicRateLimit(60, config.loadTestRateLimitPerMinute, isolatedTest); // falla al arrancar si el valor no es válido
    if (config.search) {
      redisClient = createClient({ url: config.search.redisUrl, socket: { connectTimeout: config.search.cacheTimeoutMs,
        reconnectStrategy: false } });
      redisClient.on('error', () => undefined);
      if (isProduction) {
        await redisClient.connect().catch(() => undefined);
      }
    }
    const publicLimit = (standard: number, prefix = 'public'): PublicRateLimit => {
      const limitValue = resolvePublicRateLimit(standard, config.loadTestRateLimitPerMinute, isolatedTest);
      return isProduction && redisClient
        ? new RedisPublicRateLimit(redisClient as unknown as RedisRateLimitClient, prefix, limitValue)
        : new InMemoryPublicRateLimit(limitValue);
    };
    const geoRepository = (effectiveGeoTest || isProduction) ? new PgPublicOfferRepository(tenantPool) : null;
    const geoRouter = geoRepository ? createGeolocationRouter(new ListNearbyPharmacies(geoRepository), publicLimit(60, 'geo')) : undefined;
    const externalMailCfg = loadExternalServicesConfig(process.env).mail;
    const mailDelivery = selectEmailDelivery(externalMailCfg,
      new RedisDailyQuotaStore(redisClient as unknown as RedisLikeClient | null),
      config.accountMessages ?? new LoggedNoopEmailDelivery(), undefined,
      reason => console.warn(`Correo SES no entregado: ${reason}`));
    // F01.1: la guardia de sesión restringida se monta antes que cualquier ruta de negocio.
    const restrictedGuard = createRestrictedSessionGuard({ ...http, prefix: '/api/v1', restrictionOf: secret => identity.restrictionOf(secret) });
    const app = createApp(
      createIdentityRouter(identity, http, new AccountRecovery(new PgAuthUnitOfWork(authPool, config.abuseKey), hasher,
        { now: () => new Date() }, mailDelivery)),
      createMembershipRouter(identity, memberships, http),
      geoRouter,
      restrictedGuard,
      isProduction ? target => applyProductionHttpSecurity(target, config.allowedOrigin) : undefined
    );
    let invalidator: RedisSearchInvalidator | undefined;
    if (effectivePharmaciesTest || isProduction) {
      if (effectivePharmaciesTest) {
        const authUrl=new URL(config.authDatabaseUrl),tenantUrl=new URL(config.tenantDatabaseUrl);
        if(!/^\/farmafind_f01_test_[a-f0-9]{12}$/.test(tenantUrl.pathname)||
          authUrl.pathname!==tenantUrl.pathname||authUrl.hostname!=='127.0.0.1'||
          tenantUrl.hostname!=='127.0.0.1'||authUrl.port!=='55431'||tenantUrl.port!=='55431')
          throw new Error('F02.5: solo base TEST efímera local');
        const result=await tenantPool.query(`SELECT current_setting('cluster_name') AS cluster,
          (SELECT description FROM pg_shdescription WHERE objoid=(SELECT oid FROM pg_database
            WHERE datname=current_database())) AS marker`);
        if(result.rows[0]?.cluster!=='farmafind-f025-test'||
          result.rows[0]?.marker!=='FarmaFind F07 TEST efimera')
          throw new Error('F02.5: clúster TEST no autorizado');
      }
      const pharmacyWork=new PgPharmacyUnitOfWork(tenantTransactions);
      app.use('/api/v1',createPharmacyApplicationRouter(identity,
        new ManageApplications(pharmacyWork),http));
      app.use('/api/v1',createPlatformApplicationsRouter(identity,
        new ReviewApplications(pharmacyWork,new PharmacyPublicationInvalidator(()=>invalidator)),http));
      if (effectivePharmaciesTest) {
        app.use('/api/v1',createTestDocumentRouter(new TestDocumentService(pharmacyWork),http));
        app.use('/api/v1',createPharmacyProfileRouter(new ManagePharmacyProfile(tenantTransactions),http));
      }
      app.use('/api/v1',createPharmacySuspensionRouter(identity,
        new ManagePharmacySuspension(new PgPharmacySuspensionRepository(tenantTransactions),
          new PharmacyPublicationInvalidator(()=>invalidator)),http));
    }
    app.use('/api/v1', createAdminMembershipRouter(identity, management, http));
    const staffTransactions = new PgStaffUnitOfWork(tenantTransactions);
    app.use('/api/v1', createStaffRouter(identity, new ManageStaff(staffTransactions, hasher), http));
    app.use('/api/v1', createStaffAccessRouter(identity, new ManageStaffAccess(staffTransactions, mailDelivery, config.allowedOrigin), http));
    const platformManagement = new ManagePlatformAuthorizations(new PgPlatformAuthorizationUnitOfWork(tenantTransactions));
    app.use('/api/v1', createProfileRouter(new OwnProfileUseCases(new PgAuthUnitOfWork(authPool, config.abuseKey), hasher,
      { now: () => new Date() }, mailDelivery), http));
    if (config.mfaKey) {
      app.use('/api/v1', createMfaRouter(new MfaUseCases(new PgAuthUnitOfWork(authPool, config.abuseKey),
        new SecretBox(config.mfaKey), { now: () => new Date() }), http));
    }
    app.use('/api/v1', createPlatformAuthorizationRouter(identity, platformManagement, http));
    app.use('/api/v1', createCatalogRouter(new ListCatalog(new AuthorizedCatalogReader(tenantTransactions)), http));
    app.use('/api/v1', createCatalogProposalsRouter(
      new ManageCatalogProposals(new PgCatalogProposalsRepository(tenantTransactions)), http));
    const inventoryTransactions = new PgInventoryTenantRunner(tenantTransactions);
    if (config.search && redisClient) {
      // F03.1: coordenadas en la búsqueda con F07 activo o en modo producción.
      const repository = new PgPublicOfferRepository(tenantPool, { exposeVerifiedLocation: effectiveGeoTest || isProduction });
      const cache = new RedisSearchCache(redisClient, config.search.cacheTimeoutMs);
      invalidator = new RedisSearchInvalidator(redisClient);
      const search = new SearchPublicOffers(repository, cache, { ttlSeconds: config.search.cacheTtlSeconds,
        candidateLimit: config.search.candidateLimit }, new InMemorySearchMetrics());
      app.use('/api/v1', createPublicSearchRouter(search, publicLimit(60, 'search')));
      app.use('/api/v1', createPublicSuggestRouter(new SuggestPublicOffers(repository), publicLimit(120, 'suggest')));
      app.use('/api/v1', createPublicPharmacyRouter(repository));
      const publicGateway = new F03PublicAssistantGateway(search, repository);
      const publicTools = new F03PublicKnowledgeTools(publicGateway);
      const assistant = new QueryAssistant(new MockAIProvider(), publicTools, new InMemoryAssistantMetrics());
      app.use('/api/v1', createAssistantRouter(assistant));
      // Spec 030 (F09.1): en TEST/DEMO el proveedor externo queda bloqueado (US$0) salvo FARMAFIND_EXTERNAL_SERVICES_ENABLED=true.
      const externalCfg = loadExternalServicesConfig(process.env);
      const sharedQuota = new RedisDailyQuotaStore(redisClient as unknown as RedisLikeClient);
      const allowExternal = process.env.FARMAFIND_EXTERNAL_SERVICES_ENABLED === 'true';
      let conversationProvider;
      if (allowExternal) {
        conversationProvider = selectConversationProvider(externalCfg.ai, sharedQuota).provider;
      } else {
        if (externalCfg.ai.provider !== 'mock') {
          console.warn('F06.1: proveedor externo deshabilitado; modo DEMO determinista activo');
        }
        conversationProvider = selectConversationProvider({ ...externalCfg.ai, provider: 'mock' }, sharedQuota).provider;
      }
      const approvedFichas = !isProduction && config.reviewedFichas
        ? config.reviewedFichas
        : loadApprovedFichasCatalog({ productionMode: isProduction });
      if (approvedFichas.counts) {
        const total = approvedFichas.counts.medicamentos + approvedFichas.counts.sintomas;
        console.log(`FarmaIA fichas cargadas: total=${total} medicamentos=${approvedFichas.counts.medicamentos} sintomas=${approvedFichas.counts.sintomas}`);
      }
      app.use('/api/v1', createConversationRouter(new ConverseAssistant(conversationProvider,
        new InMemoryReviewedSourceCatalog([]), new F03ConversationPublicTools(publicGateway,
          // F06.2: lugar (F07) y horario público (F07.1) solo con F07 activo; siempre lectura pública.
          geoRepository ? new ListNearbyPharmacies(geoRepository) : undefined,
          (effectiveGeoTest || isProduction) ? new ReadPublicOpeningHours(new PgPublicOpeningHours(tenantPool), new RedisOpeningHoursCache(redisClient)) : undefined),
        () => new Date(), approvedFichas, Math.min(10_000, externalCfg.ai.timeoutMs + 500))));
    }
    if (effectiveGeoTest || isProduction) {
      const locationManagement = new ManagePharmacyLocation(new PgLocationUnitOfWork(tenantTransactions), invalidator);
      const externalCfg = loadExternalServicesConfig(process.env);
      const sharedQuota = new RedisDailyQuotaStore(redisClient as unknown as RedisLikeClient | null);
      const geocoder = config.addressSuggestions === 'nominatim'
        ? (redisClient ? selectGeocoder({ ...externalCfg.maps, provider: process.env.FARMAFIND_MAPS_PROVIDER ? externalCfg.maps.provider : 'osm' }, sharedQuota) : new NominatimGeocoder(undefined, externalCfg.maps.timeoutMs, externalCfg.maps.contactEmail))
        : (process.env.FARMAFIND_MAPS_PROVIDER ? selectGeocoder(externalCfg.maps, sharedQuota) : null);
      // F071-FR-013/016: la sugerencia se monta antes que el router F07 (que analiza JSON en todas sus rutas).
      app.use('/api/v1', createAddressSuggestionsRouter(identity, locationManagement,
        new AddressSuggestions(geocoder), http));
      app.use('/api/v1', createLocationRouter(identity, locationManagement, http));
      // F07.1: revisión de plataforma (solo datos públicos) y horario de atención.
      app.use('/api/v1', createPlatformLocationsRouter(identity,
        new PlatformLocationReview(new PgPlatformLocationUnitOfWork(tenantTransactions), invalidator), http));
      const hoursCache = redisClient ? new RedisOpeningHoursCache(redisClient) : undefined;
      app.use('/api/v1', createOpeningHoursRouter(identity,
        new ManageOpeningHours(new PgOpeningHoursUnitOfWork(tenantTransactions), hoursCache),
        new ReadPublicOpeningHours(new PgPublicOpeningHours(tenantPool), hoursCache), http));
    }
    app.use('/api/v1', createInventoryRouter(
      new ManualInventory(inventoryTransactions, invalidator),
      http,
      new PharmacySaleSettingsService(inventoryTransactions, invalidator),
    ));
    const importExternalCfg = loadExternalServicesConfig(process.env).importAi;
    const importQuota = new RedisDailyQuotaStore(redisClient as unknown as RedisLikeClient | null);
    const allowExternalImportAi = process.env.FARMAFIND_EXTERNAL_SERVICES_ENABLED === 'true';
    const columnAdvisor = allowExternalImportAi
      ? selectColumnMappingAdvisor(importExternalCfg, importQuota).advisor
      : selectColumnMappingAdvisor({ ...importExternalCfg, provider: 'mock' }, importQuota).advisor;
    const previewImport = new PreviewImport(inventoryTransactions);
    const directImport = new DirectImportUseCase(
      new PgDirectImportRepository(tenantTransactions),
      { parseFile: parseInventoryFile, inspectFile: inspectInventoryFile, selectFile: selectInventoryFile },
      invalidator
    );
    const inspectAuthorizer = {
      authorize: async (secret: string, pharmacyId: string) => {
        try { await previewImport.authorize(secret, pharmacyId); }
        catch { await directImport.authorize(secret, pharmacyId); }
      },
    };
    app.use('/api/v1', createImportRouter(previewImport,
      new ConfirmImport(inventoryTransactions, invalidator), http, new ImportProfiles(inventoryTransactions),
      new InspectImport(inspectAuthorizer, { inspect: inspectInventoryFile, select: selectInventoryFile }, columnAdvisor),
      directImport));
    app.use('/api/v1', createAdminImportsRouter(
      new AdminCatalogImports(new PgAdminImportsRepository(tenantTransactions), invalidator), http));
    if (config.reservations) {
      const reservationTransactions = new PgReservationUnitOfWork(tenantTransactions);
      const clock = { now: () => new Date() };
      const create = new CreateReservation(reservationTransactions, clock, config.reservations.pendingMinutes);
      const own = new ListOwnReservations(reservationTransactions);
      const cancel = new CancelReservation(reservationTransactions, clock);
      const settings = new ManagePickupWindow(reservationTransactions);
      const confirm = new ConfirmReservation(reservationTransactions, clock);
      const shortage = new ReportPhysicalShortage(reservationTransactions, clock);
      const deliver = new DeliverReservation(reservationTransactions, clock);
      app.use('/api/v1', createCustomerReservationsRouter({ create, own, cancel }, http));
      app.use('/api/v1', createPharmacyReservationsRouter({ confirm, settings, shortage, deliver, center: new AttentionCenter(reservationTransactions, clock) }, http));
    }
    return {
      app,
      close: async () => {
        if (redisClient?.isOpen) await redisClient.quit();
        await Promise.all([authPool.end(), tenantPool.end()]);
      },
    };
  } catch {
    if (redisClient?.isOpen) await redisClient.quit();
    await Promise.all([authPool.end(), tenantPool.end()]);
    throw new Error('F01: no se pudo iniciar la composición local; revisar configuración y roles');
  }
}
