# Quickstart & Validation Guide: Spec 036 — Venta por envase, fracción y unidad

**Propósito**: Guía reproducible para validar la migración de datos en base efímera (copia de producción) y verificar los escenarios de extremo a extremo de las etapas `036b` y `036c` una vez aprobadas.

> **Aviso de entorno protegido**: Nunca ejecutar migraciones ni pruebas contra producción, `farmafind_f01_test`, las bases DEMO (`farmafind_f01_test_d0570879cf41`, `farmafind_f01_test_0e5a2f669e60`), Redis en `56379` ni `.env.production`.

---

## 1. Ensayo obligatorio de migración de datos sobre copia de producción en base efímera

Antes de autorizar cualquier corte en producción, ejecutar el ensayo completo en una base efímera local (`farmafind_f01_test_<12hex>`):

1. **Obtener respaldo de solo lectura de producción** (fuera del repositorio, permisos restringidos, nunca commiteado ni en logs):
   - Generar dump lógico (`pg_dump --format=custom --no-owner --no-privileges`) desde la instancia autorizada y transferirlo a una ruta temporal fuera del repo.
2. **Crear base efímera aislada** en el contenedor PostgreSQL TEST local (`127.0.0.1:55431`, patrón `farmafind_f01_test_<12hex>`), crear roles internos y restaurar el respaldo con `pg_restore`.
3. **Registrar foto de conteos previa a la migración** (por farmacia y total global):
   - Total de filas en `f02.inventario`, `SUM(cantidad_fisica)`, `SUM(cantidad_comprometida)`, `SUM(cantidad_fisica - cantidad_comprometida)` por `farmacia_id`.
   - Total de filas en `f04.reserva` por `estado` y `SUM(cantidad)` de `PENDIENTE` + `CONFIRMADA` por `farmacia_id`.
   - Listado de medicamentos cuya `presentacion` contiene `x N` y su `forma_farmaceutica` para auditar manualmente los factores deducidos por `f02.deduce_pack_units`.
4. **Ejecutar el migrador único oficial en modo prueba** (`--dry-run` primero, luego real sobre la base efímera):
   - Orden verificado: `f01 -> f02 (011) -> f03 (005) -> f04 (012 con conversión atómica + aserciones) -> f05 -> f07 (013) -> f025 (020 suspensión en unidades_base)`.
   - Confirmar post-verificación **Gate 6**: `0` violaciones sobre todas las funciones `SECURITY DEFINER`.
5. **Confirmar invariantes post-migración** (deben devolver `0` filas de error):
   - **Equivalencia por producto**: `cantidad_fisica % unidades_por_envase = 0`, `cantidad_comprometida % unidades_por_envase = 0`, y cocientes idénticos a la foto previa en físico, comprometido y disponible.
   - **Equivalencia agregada por farmacia**: `SUM(cantidad_fisica / unidades_por_envase)`, `SUM(cantidad_comprometida / unidades_por_envase)` y `SUM((cantidad_fisica - cantidad_comprometida) / unidades_por_envase)` idénticos al snapshot previo para el 100 % de farmacias.
   - **Paridad de reservas activas**: `i.cantidad_comprometida = COALESCE(SUM(r.unidades_base) FILTER (WHERE r.estado IN ('PENDIENTE','CONFIRMADA')), 0)` en cada fila de `f02.inventario`.
   - **Formas solo envase**: `0` filas con forma líquida, tópica, spray, inhalador o vacía que tengan `unidades_por_envase <> 1`.
   - **Todos solo envase**: `0` filas con `precio_fraccion_centavos IS NOT NULL OR unidades_por_fraccion IS NOT NULL OR precio_unidad_centavos IS NOT NULL`.
6. **Ensayo obligatorio de suspensión con reservas activas sobre la base efímera migrada**:
   - Seleccionar (o crear dentro de la base efímera) una farmacia de prueba activa con al menos una reserva `PENDIENTE` y una `CONFIRMADA` sobre productos con `unidades_por_envase > 1` (p. ej. `tableta x 100`).
   - Ejecutar `f025.suspend_pharmacy(p_farmacia_id, p_motivo, p_correlation)` como administrador autorizado con 2FA en la base efímera.
   - Verificar que todas las reservas activas de esa farmacia pasan a `CANCELADA` (`motivo_cierre = 'FARMACIA_SUSPENDIDA'`), `cantidad_comprometida` baja exactamente a `0` en todos sus productos (liberando `unidades_base`, nunca solo `cantidad`), `cantidad_fisica` permanece inalterada, y se registran auditoría + eventos Outbox con `baseUnits`.
7. **Eliminar la base efímera** al finalizar el ensayo y registrar únicamente conteos agregados (sin datos personales ni precios reales) en `specs/036-venta-fraccionada/evidence.md`.

---

## 2. Escenarios de validación funcional (`036b` y `036c`)

### Etapa `036b` (Importación, inventario y mínimo por farmacia)
- **Unitarias**: matriz de 16 formas + forma vacía, paridad TS/SQL de `deducePackUnits`, formateo `"23 cajas + 7 tabletas"`, detección de sinónimos (`Precio blíster`, `Precio x unidad`, `Tableta suelta`, `Unidades sueltas`), regresión `FAR001` sin columnas nuevas, avisos no bloqueantes y mínimo S/ 2.50.
- **Integración + RLS (PG efímero)**: importación directa con columnas fraccionadas, edición manual desglosada, rechazo por `CONFLICTO_RESERVA` en unidades base, configuración de mínimo aislada por farmacia, verificación de que `f02.list_admin_imports` sigue sin exponer precios, mínimo ni stock.

### Etapa `036c` (Reservas, búsqueda pública, FarmaIA y frontend)
- **Integración + RLS + Concurrencia (PG efímero)**:
  - 100 solicitudes concurrentes de reserva combinando `ENVASE`, `FRACCION` y `UNIDAD` -> `0` sobreasignación y `0` stock negativo.
  - Entrega, cancelación y `PgExpirationWorker` liberando/descontando exactamente `unidades_base`.
  - Búsqueda pública ocultando ofertas sin stock suficiente para ninguna opción publicada, sin conteos de stock privado, con orden `precio_asc`/`precio_desc` por `precioUnitarioRefCentavos` y caché Redis `v4` invalidada post-commit (incluido al cambiar el mínimo por unidad).
- **Regresión FarmaIA (Spec 035)**: comparación de misma presentación ordenada por precio unitario de referencia con opciones reales + 100 % de pruebas de fichas y política clínica en verde.
- **E2E (solo contra copia aislada `3001/5174` con Redis propio)**: flujo completo de importación con avisos -> edición manual -> búsqueda pública -> comparación FarmaIA -> reserva por blíster/tableta -> atención y entrega en farmacia.
