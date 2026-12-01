-- Propuesta operativa spec 033: rol restringido para migrate-all.mjs.
-- Revisar antes de aplicar. No es migración y no se ejecuta automáticamente.
-- Sustituir la contraseña antes de ejecutar, sin guardarla en este archivo.
CREATE ROLE ff_migrator LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB CREATEROLE NOREPLICATION PASSWORD 'REPLACE_ME';
ALTER DATABASE farmafind OWNER TO ff_migrator;
CREATE ROLE f01_auth NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f01_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f01_policy_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f01_bootstrap_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f01_bootstrap_executor NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f022_catalog NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f04_stock_executor NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f04_expiration_worker NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f05_outbox_publisher NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f05_notifications_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f071_policy NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f025_policy NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f025_activation_executor NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f025_suspension_executor NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE f03_projection_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT f01_auth, f01_runtime, f01_policy_owner, f01_bootstrap_owner, f01_bootstrap_executor,
  f022_catalog, f04_stock_executor, f04_expiration_worker, f05_outbox_publisher,
  f05_notifications_runtime, f071_policy, f025_policy, f025_activation_executor,
  f025_suspension_executor, f03_projection_owner TO ff_migrator WITH ADMIN OPTION;
