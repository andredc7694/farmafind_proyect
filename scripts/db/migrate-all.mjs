/**
 * Spec 029 (F09.0 — Paso 3): Migrador único idempotente para PostgreSQL 16+.
 * Uso:
 *   npm run db:migrate -- [--dry-run] [--env=production|test] [--provision-roles]
 *
 * Conexión: DATABASE_MIGRATE_URL o variables PGHOST / PGPORT / PGDATABASE / PGUSER / PGPASSWORD / PGSSLMODE.
 * Nunca exige 127.0.0.1 ni puerto 55431. Nunca escribe contraseñas en archivos ni logs.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '../..');
export const MIGRATIONS_ROOT = path.join(REPO_ROOT, 'backend/migrations');

export const SCHEMA_ORDER = Object.freeze(['f01', 'f02', 'f03', 'f04', 'f05', 'f07', 'f025']);
export const MIGRATION_ADVISORY_LOCK_KEY = 290902026;

export const F025_PRODUCTION_EXCLUDED = Object.freeze(new Set([
  '010_documents_test.sql',
  '014_private_profile_test.sql',
  '015_application_notifications_test.sql',
  '016_owner_staff_manage_test.sql',
  '017_owner_location_test.sql',
]));

export const ALWAYS_FORBIDDEN_DATABASES = Object.freeze(new Set([
  'postgres',
  'template0',
  'template1',
  'farmafind_f01_test',
  'farmafind_f01_test_d0570879cf41',
  'farmafind_f01_test_0e5a2f669e60',
]));

export const FORBIDDEN_MIGRATOR_ROLES = Object.freeze(new Set([
  'f01_runtime',
  'f01_auth',
  'f01_bootstrap_executor',
  'f04_expiration_worker',
  'f05_outbox_publisher',
  'f05_notifications_runtime',
]));

/** Roles internos NOLOGIN que en PG 18 requieren CREATE temporal sobre su esquema cuando un migrador NOSUPERUSER ejecuta ALTER FUNCTION ... OWNER TO en migraciones históricas inmutables. */
const TEMP_SCHEMA_CREATE_ROLES = Object.freeze({
  f02: ['f022_catalog'],
  f03: ['f03_projection_owner'],
  f04: ['f04_stock_executor'],
  f07: ['f03_projection_owner', 'f071_policy'],
  f025: ['f025_policy', 'f025_activation_executor', 'f025_suspension_executor'],
});

/** Manifiesto cerrado de SHA-256 sobre LF de las 83 migraciones aprobadas (1 de invitaciones por correo + 69 históricas + 6 de spec 029 + 2 de spec 034 + 3 de spec 036b + 2 de spec 036c). */
export const MIGRATION_MANIFEST = Object.freeze({
  f01: Object.freeze([
    ['001_identity.sql', '437DB96DA45C1FD4E5147B723D584A2D49F5E915BEFE0E0751093AAD60CDD9F1'],
    ['002_memberships.sql', '7EEC4D1A2A2F1785061DA20FD14FCBA031A05B10F913556E22DF9D4A9101A36C'],
    ['003_rls_base.sql', '1315865FB67B18CA4222272AFF3D0BECFB853D5AE91A7BCCA27DB9675F9CADFE'],
    ['004_rls_private.sql', 'F83EB118E2C3A933F6DE0E5D6B59079A1E5F348A25C01E63E2F44B1FF669920C'],
    ['005_auth_scope.sql', '87E47E8A01BF8F9F4B83995C268E0C3BDF0D4575AAF8A782DB43388D3799FA47'],
    ['006_abuse.sql', 'F3A7ED5CAA7498E8E1FE2B12DF0222102406C653AB81DF3ED9C3765A891BD4F8'],
    ['007_auth_audit.sql', '5D0915B969A95EC41AECC482C3697F67354D783D86C97E233E6D4DFE30F3F4F9'],
    ['008_access_audit.sql', '36A524F03EC6438569AF28D073E15AB5A9BD150B63F0C23FBC7D7E182D2E4757'],
    ['009_membership_mutations.sql', '674F5923F75712EB8E946EFE550ADFD9D2C1F7B7306469DCE95CC8516ED0FD9D'],
    ['010_platform_authorization.sql', '1AAF6653E9446B1F68455575B3D8F72F88909153CE36EBD8BC1ADDEBE583A4A3'],
    ['011_staff_identity.sql', '241485F66CC71D8B0BD8C40465945598DD706D9865930EEA6C839B6892CA7E4A'],
    ['012_staff_functions.sql', '672480715973158F1F012C0F92C4E5B503F58047F9EB2D2C4FE5873933707399'],
    ['013_staff_invitations.sql', '0C9338469F0E299E0472A2727FFEAB6E3BCB7DD584F26F863E266CFA7854F552'],
    ['014_account_recovery.sql', 'CF5904A242ADB8DA972FCDF9A0C5CDBDB028C0444A82804AE0D72F81885F5E63'],
    ['015_mfa.sql', 'FA135253AC0FFD05CD722F3B349CA857BFC80D753EAEFCEC91B55ABE9C665D66'],
    ['016_profile.sql', 'E178BD5304AABC7FBFA9C80DE588FDF35DAC572648A91D93E10F3A4D24D91BEA'],
    ['017_remove_avatar.sql', '6E9570C9BDF9BF613A19B6E06D7FA38539C9521A992FA2FB9E22920C1C1E1C48'],
    ['018_gate6_definer_hardening.sql', '071A148CB636E2636A3F3CCFFA0254DD535556FF4729F32BCF21711698815212'],
    ['019_staff_email_invitations.sql', '39CEF0C33B30374AB1DCB7384EDF5955AD9B471A34E8F772B346491C90B2A113'],
  ]),
  f02: Object.freeze([
    ['001_permissions.sql', '1D79AB354C9892E7CEBFFFCFFB33AEDD80701CE16FD3CD6B0C357C6BFEA72520'],
    ['002_catalog.sql', 'FB7C22AC9F71C330F3B6141B147EB83817BEE2D19EC201127E1A2B51A23F250D'],
    ['003_inventory.sql', '5D3D287AD953C4204D5532FF3B4AEC230D83D9023E3B135CD755C6A7057B626B'],
    ['004_imports.sql', 'FB159073879494843A6BBC87AA00E8CD4D7E57A101BC02FB5A4BB6AC3778645A'],
    ['005_smart_import.sql', '3C88E7447F64832D3E4E1E0A44C3E7EF0995613C3EF3F4723D3922261A8DFE05'],
    ['006_worker_delegation.sql', '467E8610ABD793CE44316B50A8BE80FB09AA3119DAD0CB417C64BED0F5E3E250'],
    ['007_product_identity.sql', 'E3887FDC855514CEB9C9173441BDAB2DD42F1E340B0BE46CC3BEC7B8C196BCD3'],
    ['008_catalog_proposals.sql', '44A92814B8B2EFCEE56B1C701165EA416A45F0466E8430D33825BCE1EC0ED698'],
    ['009_gate6_policy_owner.sql', '16B918A05BC57D22B18173A2EFBCC40154E2829484F69ED92E5D75DDE041F665'],
    ['010_direct_import.sql', '9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820'],
    ['011_fractional_inventory.sql', 'EF7D68A00CA196DCAE46E4E1668D8B186C74CF8887E50C74BCD7223696313B9A'],
  ]),
  f03: Object.freeze([
    ['001_public_search.sql', '254B2B8AA20B46E48E0117B7ECC3EE10C1AA4E18585BDEB7B196246774C1CD79'],
    ['002_public_projection.sql', 'FAB4DB9EE979CBBE2D94E8829488D86F90C16342A7675175737125962097A612'],
    ['003_search_terms.sql', 'FDCBBD7F0A7381D7C9A8700406C3A0D4C4CF84384E85B50C10AC4736E003E5BB'],
    ['004_public_search_identity.sql', '3EDF5C02F3A781F8F4E9D2560B6CA4C53E76FA53116BB93863CF8E3428988B45'],
    ['005_public_search_fractional.sql', '2BCA4B549DECB7FD912F1E8DD502B17F41D28B4B0A2B0F4A14A4BB4B11C38EFE'],
  ]),
  f04: Object.freeze([
    ['001_reservations.sql', 'CD05033021FCA509A06002D98607F3D4E98A588CD66E7983AFF2FB6A56364B00'],
    ['002_authorization.sql', '9667489E534322BDC775CA11C93897673CC4F32D9F11EAC48709E24CA464CB16'],
    ['003_rls.sql', 'D637660718CFC22FCACB41A03DD1CDEA5F3C2E9B7E1B88FADF4F03A3CACF92A9'],
    ['004_constraints_indexes.sql', '590DC4C568C80A58C5A71E0D78E054156732018323AC9754618836EE4D7B9509'],
    ['005_stock_isolation.sql', '510F869C4C99D8D239E4370B1202039A3129905C634DC0D50FD4C01D437A35BB'],
    ['006_stock_executor_outbox.sql', '0305AF5D2D7B361AECFD37CFE30EEB6F00043E459EDFD58D440731A3405C5F12'],
    ['007_stock_closure_guard.sql', 'AABC997A59394134B443562CB157B46F41D54A49272E677B93723E56413B0E83'],
    ['008_pickup_preference.sql', '76B1920729F1740669C343BD7954D2CCBE6A5486FAB3F37B5A09E5EC276707D5'],
    ['009_worker_delegation.sql', '4329778D45737B3AF7668A4F81F40146A7D2D4883ABAA2D6C59310AEC11BAFF3'],
    ['010_gate6_policy_owner.sql', '8056F6DEB9B64556BB4792558E23145E5EFA177F818A4C7FBA76A791F3E23415'],
    ['011_reserve_active_medication.sql', '7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E'],
    ['012_fractional_reservations.sql', 'DEA52108CC826856D4585D1D472CECA7CCEDB11DF78F5C7F8654B31A6AF5D9C5'],
  ]),
  f05: Object.freeze([
    ['001_notifications.sql', '2D8873438148C35474BD0ACAAB332C307AC42B28C3BED968C23BF634FE872E9A'],
    ['002_roles_rls.sql', '32367F9D297A21AE56927DA165114A1325DBBA87F489363ED08890D59860E97F'],
    ['003_constraints_indexes.sql', 'FE7551A323402E12EA1888AC4914A4527C8C9C38D68A9A42E9D49AABCFF409E0'],
  ]),
  f07: Object.freeze([
    ['001_location.sql', '22814C361279009630EB1E48F772624E50AADF0ACAFC62B4D59D12866199CE17'],
    ['002_location_rls.sql', '3753DA101D8C6A72E30914678AE2DB16258E3639D92207136A8E96EDEB41B716'],
    ['003_public_projection.sql', 'AA7792F67838E2625B420514A2411ACE06698778918DA8B2C94DAD4DB4B8D959'],
    ['004_public_proximity.sql', '9B97C0264626C5EB873CF34C98A6343768DE800F782394FAC1540874AFB70332'],
    ['005_review_publication.sql', '3CC7603A5F0BFB10C453451EAF6D9ABDFB22139EC9E577B087045B5823B18289'],
    ['006_review_audit.sql', 'D091A0CE547D912E757AFEF18FA42CEC665442A94C8F0204D2EFE2CD7FB331A5'],
    ['007_platform_location_review.sql', '6D7E0C118858D9160EEB3479241B00A0674DCE86CD227FB314F55967063BB0F9'],
    ['008_opening_hours.sql', '0A6EB089740950D3AD1B31FB9FAC8E3FAB4CF58D76AB6CC1EC0C3D2FC26D2EBF'],
    ['009_platform_location_history.sql', '21B8A3F6445C9DDA1DDD756663D5AE27631E11827DF859749A849297555845BF'],
    ['010_search_terms_location.sql', '005D52E14820CEA02DC431AE9B8CFD1240B5BB8305D753B39A43CF5F5E1A3F6D'],
    ['011_search_identity_location.sql', '9AFE188400AFF77F65A4AEB2B34C9377D6958FBF22E94B35E0297BE7739B8E58'],
    ['012_gate6_policy_owner.sql', 'E5AEDAE75B0949531FCF47B7D4439D7752D737FE244BB47B6F92091685C201B3'],
    ['013_search_fractional_location.sql', 'D5FC654AD0EFC6F5CDBD4CC951333B2D9BB5B5FF6322D4C849B07395E8337F01'],
  ]),
  f025: Object.freeze([
    ['001_applications.sql', '0DC2EDB8326D5BF72558883EB06677D9E02A69FA82F557464157BC2456236C7D'],
    ['002_platform_permissions.sql', 'FC7427191D8EDC0680FBA2C12D9A8CCC94DE09DF91205BE5EBEA7AEB2590282C'],
    ['003_rls.sql', '5B467815BAD93D298B1FF82EB474C89AB0EFEAB1F000EFC21AD00A8507CEBAFC'],
    ['004_activation.sql', '090C26AD66FFA70A1F0E15F40D24AAD8D72C1A1A8E2A5692569234C848ED6004'],
    ['005_outbox.sql', '5EA8CCA911F2C47DC794AF63CFE09A01A1DD42298DCC3679BC95F9CE5392C32A'],
    ['006_application_commands.sql', '9EE07E3ECD6848B1E8F490734DACD9C6093F45D9613E394D3467B5F5C161975C'],
    ['007_review_queries.sql', '6DBB267008A8E962D4A835F1D97D5DE83112D5086636A06DB8710D9B5B3CFA8B'],
    ['008_draft_edit.sql', '18F734123F0E93EBCC3820E6CD69678B66F92A15B62239A9EF9AD4815E37571D'],
    ['009_owner_inventory_test.sql', '4EECEDEFDDC98878F95E9BE28AEB0404FA4440307E4AB8B7C2822FB8DBD6D79D'],
    ['010_documents_test.sql', '99B845D35A35B446762F3778D9AD6310FFC5E2E494BA1442142362DAE077E45B'],
    ['011_cancel_in_review.sql', 'D6EB9D78616C248A744FA180499E2DFACC927FF704E4F3C5536B318A21BDC8BD'],
    ['012_public_pharmacy_projection.sql', '7072F13B01AB24495D24A1CDF7CBC9B0DF34AA1C635A443CF0F22E96FEEC0A18'],
    ['013_owner_reservations_test.sql', '7CDA3E12731E7A9F8156DD93B8D8A6A33FAA8F545919F7CECF57B110B983839D'],
    ['014_private_profile_test.sql', '9A0F2801DDC4CBD1BB73C94DED841152E59B9B3B5FFC1EA38AAE36F9A3996FC7'],
    ['015_application_notifications_test.sql', 'BF5C3300B818223DD99BFDC728CBAE0B360339BC9CB38C568661DF7FD275F857'],
    ['016_owner_staff_manage_test.sql', '2667F61535861CB30852A3ACE1A867015A7AE68245EF254F9AFEBADCC7DF27AE'],
    ['017_owner_location_test.sql', 'CC87C9880E82DAC6796F11A0755FA8E880ED45CB68EECF35A93C6FCE7F131B9A'],
    ['018_production_readiness.sql', '63F24A969BBB65A9499F7B7E899B5E492517D6D63A49E19D14E6374AF14C43FB'],
    ['019_pharmacy_suspension.sql', 'A533F58C48511830F02A0AE2C3E4B03D6420246E2DCCDB8BA60957F1C607FA56'],
    ['020_fractional_suspension.sql', 'FCA86DF9EA5E2BF382E2E9A8DB317E4D5CBB8BC41DB07405ADCEAC5FAB917CE7'],
  ]),
});

export const APP_ROLE_DEFINITIONS = Object.freeze([
  { userVar: 'FF_ROLE_RUNTIME_USER', passVar: 'FF_ROLE_RUNTIME_PASSWORD', group: 'f01_runtime', optional: false },
  { userVar: 'FF_ROLE_AUTH_USER', passVar: 'FF_ROLE_AUTH_PASSWORD', group: 'f01_auth', optional: false },
  { userVar: 'FF_ROLE_PUBLISHER_USER', passVar: 'FF_ROLE_PUBLISHER_PASSWORD', group: 'f05_outbox_publisher', optional: false },
  { userVar: 'FF_ROLE_NOTIFIER_USER', passVar: 'FF_ROLE_NOTIFIER_PASSWORD', group: 'f05_notifications_runtime', optional: false },
  { userVar: 'FF_ROLE_EXPIRATION_USER', passVar: 'FF_ROLE_EXPIRATION_PASSWORD', group: 'f04_expiration_worker', optional: false },
  { userVar: 'FF_ROLE_BOOTSTRAP_USER', passVar: 'FF_ROLE_BOOTSTRAP_PASSWORD', group: 'f01_bootstrap_executor', optional: true },
]);

export function parseArgs(argv, env = process.env) {
  let dryRun = false;
  let provisionRoles = false;
  let targetEnv = (env.FARMAFIND_DB_ENV || 'production').trim().toLowerCase();

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--provision-roles') {
      provisionRoles = true;
    } else if (arg.startsWith('--env=')) {
      targetEnv = arg.slice('--env='.length).trim().toLowerCase();
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }

  if (targetEnv !== 'production' && targetEnv !== 'test') {
    throw new Error(`Valor inválido para --env: "${targetEnv}" (use production o test)`);
  }

  return { dryRun, provisionRoles, env: targetEnv };
}

export function resolveConnectionConfig(env = process.env) {
  const urlText = env.DATABASE_MIGRATE_URL?.trim();
  if (urlText) {
    let parsed;
    try {
      parsed = new URL(urlText);
    } catch {
      throw new Error('DATABASE_MIGRATE_URL no es una URL válida');
    }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      throw new Error('DATABASE_MIGRATE_URL debe usar protocolo postgres:// o postgresql://');
    }
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!parsed.hostname || !database || !parsed.username) {
      throw new Error('DATABASE_MIGRATE_URL debe incluir host, usuario y nombre de base');
    }
    return {
      pgConfig: { connectionString: urlText },
      database,
      host: parsed.hostname,
      port: Number(parsed.port || 5432),
      user: decodeURIComponent(parsed.username),
    };
  }

  const host = env.PGHOST?.trim();
  const database = env.PGDATABASE?.trim();
  const user = env.PGUSER?.trim();
  const password = env.PGPASSWORD;
  const port = env.PGPORT ? Number(env.PGPORT) : 5432;
  if (!host || !database || !user) {
    throw new Error('Falta configuración de conexión: defina DATABASE_MIGRATE_URL o PGHOST, PGDATABASE y PGUSER');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PGPORT inválido');
  }

  const pgConfig = { host, port, database, user };
  if (password !== undefined) pgConfig.password = password;
  if (env.PGSSLMODE && ['require', 'verify-ca', 'verify-full'].includes(env.PGSSLMODE.trim().toLowerCase())) {
    pgConfig.ssl = { rejectUnauthorized: env.PGSSLMODE.trim().toLowerCase() !== 'require' };
  }
  return { pgConfig, database, host, port, user };
}

export function collectProtectedDatabases(roots = [REPO_ROOT]) {
  const blocked = new Set(ALWAYS_FORBIDDEN_DATABASES);
  const candidateRoots = new Set(roots.map(r => path.resolve(r)));
  for (const r of [...candidateRoots]) {
    // Si corremos dentro de .cache/wt-<rama>, también revisamos el .cache del repo padre.
    const parent = path.resolve(r, '../..');
    if (path.basename(path.dirname(r)) === '.cache') {
      candidateRoots.add(parent);
    }
  }

  const relativeFiles = [
    '.cache/f025-docker/state.local.json',
    '.cache/f025-docker/demo.local.json',
    '.cache/f025-docker/state-manual.local.json',
    '.cache/f025-docker/demo-manual.local.json',
    '.cache/manual-demo/state.local.json',
  ];

  for (const root of candidateRoots) {
    for (const rel of relativeFiles) {
      const full = path.join(root, rel);
      if (!existsSync(full)) continue;
      try {
        const parsed = JSON.parse(readFileSync(full, 'utf8').replace(/^\uFEFF/, ''));
        if (typeof parsed?.database === 'string' && parsed.database.trim()) {
          blocked.add(parsed.database.trim());
        }
      } catch {
        // Si un archivo de caché está dañado, no impedimos revisar los demás.
      }
    }
  }
  return blocked;
}

export function assertTargetAllowed({ database, user, isSuper, isBypassRls, comment, env, protectedDatabases }) {
  if (!database || protectedDatabases.has(database)) {
    throw new Error(`Guardia de seguridad: prohibido migrar sobre la base protegida "${database}"`);
  }
  if (FORBIDDEN_MIGRATOR_ROLES.has(user)) {
    throw new Error(`Guardia de seguridad: el rol de aplicación "${user}" no puede ejecutar migraciones`);
  }
  if (env === 'production') {
    if (database.startsWith('farmafind_f01_test')) {
      throw new Error(`Guardia de producción: nombre de base de prueba "${database}" rechazado en --env=production`);
    }
    if (typeof comment === 'string' && /(DEMO|TEST efimera)/i.test(comment)) {
      throw new Error(`Guardia de producción: la base "${database}" está marcada como DEMO/TEST`);
    }
    if (isSuper || isBypassRls) {
      throw new Error(`Guardia de producción: el migrador "${user}" no puede ser SUPERUSER ni tener BYPASSRLS`);
    }
  } else if (env === 'test') {
    if (!/^farmafind_f01_test_[a-f0-9]{12}$/.test(database)) {
      throw new Error(`Guardia TEST: "${database}" no cumple el patrón de base efímera farmafind_f01_test_<12hex>`);
    }
  }
}

export function sha256Lf(text) {
  return createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex').toUpperCase();
}

export function verifyManifest(migrationsRoot = MIGRATIONS_ROOT, manifest = MIGRATION_MANIFEST) {
  const verified = {};
  for (const schema of SCHEMA_ORDER) {
    const dir = path.join(migrationsRoot, schema);
    if (!existsSync(dir)) {
      throw new Error(`Falta el directorio de migraciones para ${schema}: ${dir}`);
    }
    const expectedList = manifest[schema];
    const actualFiles = readdirSync(dir)
      .filter(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
      .sort();
    const expectedFiles = expectedList.map(([name]) => name);
    if (actualFiles.join(',') !== expectedFiles.join(',')) {
      throw new Error(
        `El conjunto de migraciones en ${schema} no coincide con el manifiesto cerrado ` +
        `(encontrado: ${actualFiles.length}, esperado: ${expectedFiles.length})`
      );
    }
    verified[schema] = expectedList.map(([filename, expectedHash]) => {
      const fullPath = path.join(dir, filename);
      const sql = readFileSync(fullPath, 'utf8');
      const actualHash = sha256Lf(sql);
      if (actualHash !== expectedHash) {
        throw new Error(`Integridad SHA-256 fallida en ${schema}/${filename}: esperado ${expectedHash}, actual ${actualHash}`);
      }
      return { filename, sha256: expectedHash, sql };
    });
  }
  return verified;
}

export function parseRoleSpecs(env = process.env) {
  const specs = [];
  const identPattern = /^[a-z][a-z0-9_]{1,62}$/;
  for (const def of APP_ROLE_DEFINITIONS) {
    const roleName = env[def.userVar]?.trim();
    const password = env[def.passVar];
    if (!roleName && !password) {
      if (def.optional) continue;
      throw new Error(`Faltan variables de rol obligatorias: ${def.userVar} y ${def.passVar}`);
    }
    if (!roleName || !password) {
      throw new Error(`Configuración incompleta para ${def.group}: defina tanto ${def.userVar} como ${def.passVar}`);
    }
    if (!identPattern.test(roleName)) {
      throw new Error(`Nombre de rol inválido en ${def.userVar}: "${roleName}"`);
    }
    if (password.length < 32) {
      throw new Error(`Contraseña demasiado corta en ${def.passVar} (mínimo 32 caracteres)`);
    }
    specs.push({ roleName, password, group: def.group, userVar: def.userVar });
  }
  return specs;
}

async function readAppliedMigrations(client, schema) {
  const reg = await client.query('SELECT to_regclass($1) AS rel', [`${schema}.schema_migrations`]);
  if (!reg.rows[0]?.rel) return new Map();
  const cols = await client.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'schema_migrations'`,
    [schema]
  );
  const hasSha = cols.rows.some(r => r.column_name === 'sha256');
  const query = hasSha
    ? `SELECT filename, sha256 FROM ${schema}.schema_migrations`
    : `SELECT filename FROM ${schema}.schema_migrations`;
  const res = await client.query(query);
  return new Map(res.rows.map(r => [String(r.filename), hasSha ? String(r.sha256) : null]));
}

async function ensureMigrationsTable(client, schema) {
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  if (schema === 'f025') {
    await client.query(
      `CREATE TABLE IF NOT EXISTS f025.schema_migrations (` +
      `filename text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`
    );
  } else {
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${schema}.schema_migrations (` +
      `filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`
    );
  }
}

function escapeLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function escapeIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

async function grantTempSchemaCreate(client, schema) {
  const roles = TEMP_SCHEMA_CREATE_ROLES[schema] ?? [];
  const granted = [];
  for (const role of roles) {
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    if (exists.rows.length === 0) {
      await client.query(
        `CREATE ROLE ${escapeIdent(role)} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION`
      );
    }
    await client.query(`GRANT CREATE ON SCHEMA ${schema} TO ${escapeIdent(role)}`);
    granted.push(role);
  }
  return granted;
}

async function revokeTempSchemaCreate(client, schema, roles) {
  for (const role of roles) {
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    if (exists.rows.length > 0) {
      await client.query(`REVOKE CREATE ON SCHEMA ${schema} FROM ${escapeIdent(role)}`);
    }
  }
}

async function verifyPostMigration(client) {
  const violations = await client.query(`
    SELECT n.nspname || '.' || p.proname AS fn, pg_get_userbyid(p.proowner) AS owner,
      r.rolsuper, r.rolbypassrls, r.rolcanlogin, p.proconfig IS NULL AS missing_search_path,
      has_function_privilege('public', p.oid, 'EXECUTE') AS public_execute
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r ON r.oid = p.proowner
    WHERE n.nspname IN ('f01','f02','f03','f04','f05','f07','f025')
      AND p.prosecdef
      AND (r.rolsuper OR r.rolbypassrls OR r.rolcanlogin OR p.proconfig IS NULL
           OR has_function_privilege('public', p.oid, 'EXECUTE'))
  `);
  if (violations.rows.length > 0) {
    throw new Error(`Post-verificación Gate 6 fallida: ${JSON.stringify(violations.rows)}`);
  }
  const totalSecDef = Number((await client.query(`
    SELECT count(*)::int AS c FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('f01','f02','f03','f04','f05','f07','f025') AND p.prosecdef
  `)).rows[0].c);
  return { gate6Violations: 0, activeSecurityDefiner: totalSecDef };
}

export async function runMigrations({
  args,
  env = process.env,
  migrationsRoot = MIGRATIONS_ROOT,
  protectedRoots = [REPO_ROOT],
  connect,
  log = console.log,
}) {
  const conn = resolveConnectionConfig(env);
  const roleSpecs = args.provisionRoles ? parseRoleSpecs(env) : [];
  const protectedDatabases = collectProtectedDatabases(protectedRoots);

  // 1) Verificación previa de integridad SHA-256 sobre LF de las 80 migraciones antes de tocar la BD.
  const verifiedManifest = verifyManifest(migrationsRoot);

  const client = await connect(conn.pgConfig);
  let lockAcquired = false;
  try {
    // 2) Fase f00: identidad, versión PG >= 16 y guardias fail-closed.
    const meta = (await client.query(`
      SELECT
        current_database() AS database,
        current_user AS role,
        current_setting('server_version_num')::int AS version_num,
        current_setting('createrole_self_grant', true) AS createrole_self_grant,
        r.rolsuper,
        r.rolbypassrls,
        r.rolcreaterole,
        (SELECT description FROM pg_shdescription
         WHERE objoid = (SELECT oid FROM pg_database WHERE datname = current_database())) AS comment
      FROM pg_roles r
      WHERE r.rolname = current_user
    `)).rows[0];

    if (!meta || meta.database !== conn.database) {
      throw new Error(`f00: la base conectada ("${meta?.database}") no coincide con "${conn.database}"`);
    }
    if (meta.version_num < 160000) {
      throw new Error(`f00: se requiere PostgreSQL 16+ (detectado ${meta.version_num})`);
    }
    assertTargetAllowed({
      database: meta.database,
      user: meta.role,
      isSuper: Boolean(meta.rolsuper),
      isBypassRls: Boolean(meta.rolbypassrls),
      comment: meta.comment,
      env: args.env,
      protectedDatabases,
    });

    if (!args.dryRun) {
      const lockRow = (await client.query(
        'SELECT pg_try_advisory_lock($1::bigint) AS locked',
        [MIGRATION_ADVISORY_LOCK_KEY]
      )).rows[0];
      if (!lockRow?.locked) {
        throw new Error('f00: otra ejecución concurrente de db:migrate mantiene el bloqueo (pg_try_advisory_lock)');
      }
      lockAcquired = true;
    }

    log(
      `[f00] OK · base=${meta.database} · usuario=${meta.role} · ` +
      `superuser=${Boolean(meta.rolsuper)} · bypassrls=${Boolean(meta.rolbypassrls)} · ` +
      `modo=${args.env}${args.dryRun ? ' (DRY-RUN)' : ''}`
    );

    const summary = {
      database: meta.database,
      env: args.env,
      dryRun: args.dryRun,
      applied: [],
      skipped: [],
      excluded: [],
      rolesProvisioned: [],
      postCheck: null,
    };

    // 3) Orden estricto f01 -> f02 -> f03 -> f04 -> f05 -> f07 -> f025.
    for (const schema of SCHEMA_ORDER) {
      const entries = verifiedManifest[schema];
      const known = await readAppliedMigrations(client, schema);

      const pending = [];
      for (const entry of entries) {
        if (schema === 'f025' && args.env === 'production' && F025_PRODUCTION_EXCLUDED.has(entry.filename)) {
          summary.excluded.push(`${schema}/${entry.filename}`);
          log(`[EXCLUIDA EN PRODUCCION] ${schema}/${entry.filename}`);
          continue;
        }
        if (known.has(entry.filename)) {
          const knownSha = known.get(entry.filename);
          if (knownSha && knownSha !== entry.sha256) {
            throw new Error(`Integridad en BD fallida para ${schema}/${entry.filename}: hash registrado ${knownSha} != ${entry.sha256}`);
          }
          summary.skipped.push(`${schema}/${entry.filename}`);
          log(`[OMITIR]   ${schema}/${entry.filename}`);
          continue;
        }
        pending.push(entry);
        log(`[APLICAR]  ${schema}/${entry.filename} (sha256=${entry.sha256.slice(0, 12)}...)`);
      }

      if (args.dryRun || pending.length === 0) {
        continue;
      }

      await client.query('BEGIN');
      try {
        await ensureMigrationsTable(client, schema);
        let tempRoles = await grantTempSchemaCreate(client, schema);
        for (const entry of pending) {
          await client.query(entry.sql);
          // Si una migración recién creó un rol interno, le damos CREATE temporal para las siguientes del mismo esquema.
          const extraRoles = await grantTempSchemaCreate(client, schema);
          tempRoles = [...new Set([...tempRoles, ...extraRoles])];
          if (schema === 'f025') {
            await client.query(
              'INSERT INTO f025.schema_migrations(filename, sha256) VALUES($1, $2)',
              [entry.filename, entry.sha256]
            );
          } else {
            await client.query(
              `INSERT INTO ${schema}.schema_migrations(filename) VALUES($1)`,
              [entry.filename]
            );
          }
          summary.applied.push(`${schema}/${entry.filename}`);
        }
        await revokeTempSchemaCreate(client, schema, tempRoles);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Error aplicando esquema ${schema}: ${error.message}`);
      }
    }

    // 4) Provisión opcional de roles LOGIN de aplicación (solo contraseñas desde env, nunca superusuarios).
    if (args.provisionRoles) {
      for (const spec of roleSpecs) {
        const exists = (await client.query(
          'SELECT rolsuper, rolbypassrls, rolreplication, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1',
          [spec.roleName]
        )).rows[0];
        if (args.dryRun) {
          log(`[ROL ${exists ? 'ACTUALIZAR' : 'CREAR'}] ${spec.roleName} -> ${spec.group} (desde ${spec.userVar})`);
          summary.rolesProvisioned.push(spec.roleName);
          continue;
        }
        if (exists && (exists.rolsuper || exists.rolbypassrls || exists.rolreplication || exists.rolcreatedb || exists.rolcreaterole)) {
          throw new Error(`El rol existente "${spec.roleName}" tiene privilegios indebidos; operación rechazada`);
        }
        await client.query('BEGIN');
        try {
          if (!exists) {
            await client.query(
              `CREATE ROLE ${escapeIdent(spec.roleName)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD ${escapeLiteral(spec.password)}`
            );
          } else {
            await client.query(
              `ALTER ROLE ${escapeIdent(spec.roleName)} LOGIN PASSWORD ${escapeLiteral(spec.password)}`
            );
          }
          await client.query(`GRANT ${escapeIdent(spec.group)} TO ${escapeIdent(spec.roleName)}`);
          await client.query(`GRANT CONNECT ON DATABASE ${escapeIdent(meta.database)} TO ${escapeIdent(spec.roleName)}`);
          await client.query('COMMIT');
          log(`[ROL OK]   ${spec.roleName} -> ${spec.group}`);
          summary.rolesProvisioned.push(spec.roleName);
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
    }

    // 5) Post-verificación automática Gate 6 (solo si no es dry-run).
    if (!args.dryRun) {
      summary.postCheck = await verifyPostMigration(client);
      log(
        `[Gate 6]   OK · 0 violaciones sobre ${summary.postCheck.activeSecurityDefiner} funciones SECURITY DEFINER activas`
      );
    }

    log(
      `[RESUMEN]  aplicadas=${summary.applied.length} · omitidas=${summary.skipped.length} · ` +
      `excluidas=${summary.excluded.length} · roles=${summary.rolesProvisioned.length}`
    );
    return summary;
  } finally {
    if (lockAcquired) {
      await client.query('SELECT pg_advisory_unlock($1::bigint)', [MIGRATION_ADVISORY_LOCK_KEY]).catch(() => undefined);
    }
    await client.end();
  }
}

async function defaultConnect(pgConfig) {
  const require = createRequire(path.join(REPO_ROOT, 'package.json'));
  const { Client } = require('pg');
  const client = new Client(pgConfig);
  await client.connect();
  return client;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const args = parseArgs(process.argv.slice(2), process.env);
    await runMigrations({ args, env: process.env, connect: defaultConnect });
  } catch (error) {
    console.error(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
