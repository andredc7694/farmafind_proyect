# Aprobaciones registradas: Spec 036 — Venta por envase, fracción y unidad

## Aprobación de Etapa `036a` (decisiones D-01..D-05), enmienda `v3.2.0` y autorización de Etapa `036b`
- **Responsable**: Andre
- **Fecha**: 2026-12-09 (America/Lima)
- **Revisión aprobada**: commit `49ae483` en rama `feat/036-venta-fraccionada`
- **Decisiones aprobadas**:
  - `D-01 = A`: `DUEÑO` siempre y `ADMINISTRADOR` con delegación activa `inventory.write` pueden editar el mínimo por unidad de la farmacia (`S/ 2.50` por defecto en `tableta` y `capsula`).
  - `D-02 = A`: Ante `Unidades por fracción >= Unidades por envase`, se ignora la fracción (`NULL`), se guarda el envase y se muestra aviso no bloqueante.
  - `D-03 = A`: En búsqueda pública, los filtros de precio mínimo/máximo aplican sobre el precio real de cualquiera de las opciones publicadas con stock.
  - `D-04 = A`: Si una farmacia sube su mínimo por unidad, los productos ya cargados por debajo conservan su precio privado pero dejan de publicarse y aceptar reservas por unidad automáticamente.
  - `D-05 = A`: Enmienda constitucional MINOR `v3.2.0` aprobada y aplicada en `.specify/memory/constitution.md` con fecha `2026-12-09`.
- **Migraciones SQL aprobadas para `036b` (copia literal verificada por SHA-256 sobre LF)**:
  - `backend/migrations/f02/011_fractional_inventory.sql` — `EF7D68A00CA196DCAE46E4E1668D8B186C74CF8887E50C74BCD7223696313B9A`
  - `backend/migrations/f04/012_fractional_reservations.sql` — `DEA52108CC826856D4585D1D472CECA7CCEDB11DF78F5C7F8654B31A6AF5D9C5`
  - `backend/migrations/f025/020_fractional_suspension.sql` — `FCA86DF9EA5E2BF382E2E9A8DB317E4D5CBB8BC41DB07405ADCEAC5FAB917CE7`
- **Migraciones reservadas para `036c` (NO aprobadas ni copiadas todavía)**:
  - `specs/036-venta-fraccionada/sql/f03_005_public_search_fractional.sql`
  - `specs/036-venta-fraccionada/sql/f07_013_search_fractional_location.sql`
- **Alcance autorizado**: `T001`–`T016` (Etapa `036b`), incluyendo los 9 escritores y lectores privados de stock, la prueba guardia `T014b`, el ensayo obligatorio `T015` sobre copia de producción en base efímera con suspensión de farmacia con reservas activas, pruebas reales (`tsc`, arquitectura, unitarias, RLS en base efímera orden CI, concurrencia multinivel y regresión de Spec 034 y Spec 035), PR, CI en verde y merge a `main`.
- **Fuera de esta autorización**: Despliegue a producción (la `036b` se desplegará junto con la `036c` con autorización aparte de Andre), cambios en `.env.production` e implementación de `036c`.
