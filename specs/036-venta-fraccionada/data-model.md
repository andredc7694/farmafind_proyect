# Data Model: Spec 036 — Venta por envase, fracción y unidad

**Date**: 2026-12-09  
**Branch**: `feat/036-venta-fraccionada`  
**Status**: Propuesta documental (Etapa `036a`; ningún SQL aplicado aún en `backend/migrations/`)

---

## 1. Catálogo de reglas de dominio por `forma_farmaceutica`

Definido como módulo puro de dominio (`backend/src/modules/medicamentos/contracts/fractional-rules.ts`, reutilizado por `inventario`, `busqueda`, `reservas` y `asistente-ia`) y replicado en las funciones SQL puras `f02.envase_label_for_form` y `f02.deduce_pack_units`:

| `forma_farmaceutica` | Permite `FRACCION` | Permite `UNIDAD` | Aplica mínimo unidad | Etiqueta `ENVASE` (sg / pl) | Etiqueta `FRACCION` (sg / pl) | Etiqueta `UNIDAD` (sg / pl) |
|---|---|---|---|---|---|---|
| `tableta` | Sí | Sí | **Sí** | `caja` / `cajas` | `blíster` / `blísters` | `tableta` / `tabletas` |
| `capsula` | Sí | Sí | **Sí** | `caja` / `cajas` | `blíster` / `blísters` | `cápsula` / `cápsulas` |
| `supositorio` | Sí | Sí | No | `caja` / `cajas` | `tira` / `tiras` | `supositorio` / `supositorios` |
| `ovulo` | Sí | Sí | No | `caja` / `cajas` | `tira` / `tiras` | `óvulo` / `óvulos` |
| `inyectable` | No | Sí | No | `caja` / `cajas` | — | `ampolla` / `ampollas` |
| `sobre` | No | Sí | No | `caja` / `cajas` | — | `sobre` / `sobres` |
| `parche` | No | Sí | No | `caja` / `cajas` | — | `parche` / `parches` |
| `jarabe`, `suspension`, `solucion`, `gotas`, `spray`, `inhalador` | No | No | No | `frasco` / `frascos` | — | — |
| `crema`, `gel`, `unguento` | No | No | No | `tubo` / `tubos` | — | — |
| `''` (vacía) | No | No | No | `envase` / `envases` | — | — |

---

## 2. Entidades y cambios de esquema (aditivos)

### 2.1 `f02.configuracion_venta_farmacia` (tabla nueva — propuesta `f02/011`)

Almacena la política comercial por farmacia para el mínimo por unidad de tabletas y cápsulas.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `farmacia_id` | `uuid` | `PRIMARY KEY REFERENCES f01.farmacia_referencia(id) ON DELETE RESTRICT` | Tenant dueño de la configuración |
| `precio_minimo_unidad_centavos` | `bigint` | `NOT NULL DEFAULT 250 CHECK (precio_minimo_unidad_centavos BETWEEN 0 AND 10000000)` | Mínimo por unidad en céntimos para `tableta` y `capsula` (`250` = S/ 2.50) |
| `actualizado_por` | `uuid` | `NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT` | Actor que modificó la configuración |
| `actualizado_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Fecha de última actualización |

**Seguridad y RLS (`ENABLE + FORCE ROW LEVEL SECURITY`)**:
- `REVOKE ALL FROM PUBLIC`.
- `f01_runtime`:
  - `SELECT`: permitido cuando `f02.can_inventory_action(farmacia_id, 'inventory.read') OR f02.can_inventory_action(farmacia_id, 'inventory.write') OR f02.can_direct_import(farmacia_id)`.
  - `INSERT` / `UPDATE`: permitido mediante función `f02.can_manage_sale_settings(farmacia_id)` (`SECURITY DEFINER`, owner `f01_policy_owner`, sin `BYPASSRLS`), que implementa la regla de `D-01` (por defecto recomendada: `DUENO` activo o `ADMINISTRADOR` activo con delegación `inventory.write`, siempre con `actualizado_por = actor` y sesión vigente no restringida). Sin `DELETE`.
- `f03_projection_owner`: `GRANT SELECT (farmacia_id, precio_minimo_unidad_centavos)` + política `SELECT` solo para farmacias `ACTIVA` (proyección pública).
- `f04_stock_executor`: `GRANT SELECT (farmacia_id, precio_minimo_unidad_centavos)` + política `SELECT` para validar el mínimo vigente al crear reservas por unidad.
- `f022_catalog` (administración): **sin ningún permiso** (el admin jamás ve configuraciones de precio).

---

### 2.2 `f02.inventario` (extensión aditiva — propuesta `f02/011`)

Columnas nuevas añadidas a la tabla privada existente (sin alterar columnas ni restricciones históricas):

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `unidades_por_envase` | `integer` | `NOT NULL DEFAULT 1 CHECK (unidades_por_envase BETWEEN 1 AND 100000)` | Unidades base contenidas en 1 envase (`1` para formas solo envase) |
| `unidades_por_fraccion` | `integer` | `CHECK (unidades_por_fraccion IS NULL OR unidades_por_fraccion BETWEEN 2 AND 100000)` | Unidades base por blíster o tira (nulo si no se vende por fracción) |
| `precio_fraccion_centavos` | `bigint` | `CHECK (precio_fraccion_centavos IS NULL OR precio_fraccion_centavos >= 0)` | Precio real fijado por la farmacia para 1 fracción (`NULL` si no se ofrece) |
| `precio_unidad_centavos` | `bigint` | `CHECK (precio_unidad_centavos IS NULL OR precio_unidad_centavos >= 0)` | Precio real fijado por la farmacia para 1 unidad (`NULL` si no se ofrece) |

**Invariantes de tabla**:
- `inventario_fisico_suficiente` (existente): `cantidad_fisica >= cantidad_comprometida` (ahora ambos en **unidades base**).
- `inventario_fraccion_coherente` (nueva): `(precio_fraccion_centavos IS NULL) = (unidades_por_fraccion IS NULL)` (no puede haber precio de fracción sin cantidad por fracción ni viceversa).
- `precio_centavos` (existente): sigue representando el precio obligatorio del **envase completo** en céntimos.

**Grants adicionales**:
- `f01_runtime`: `GRANT INSERT/UPDATE (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos) ON f02.inventario TO f01_runtime;` (reutiliza las políticas RLS existentes de `f02/003`; sigue sin permiso `UPDATE` sobre `cantidad_comprometida`).
- `f03_projection_owner` (en `f03/005`): `GRANT SELECT (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos) ON f02.inventario TO f03_projection_owner;`.
- `f04_stock_executor`: ya posee `GRANT SELECT ON f02.inventario` (lectura de tabla completa).

---

### 2.3 `f02.movimiento` y `f02.importacion_incidencia` (extensiones aditivas — propuesta `f02/011`)

- **`f02.movimiento`**:
  - `escala_cantidad text NOT NULL DEFAULT 'ENVASE' CHECK (escala_cantidad IN ('ENVASE', 'BASE'))`: conserva intacto el significado de filas históricas (`'ENVASE'`) y marca los movimientos nuevos de Spec 036 como `'BASE'`.
  - `unidades_por_envase integer CHECK (unidades_por_envase IS NULL OR unidades_por_envase BETWEEN 1 AND 100000)`: captura el factor vigente al momento del movimiento para desglosar `"23 cajas + 7 tabletas"` en el historial.
  - `GRANT INSERT (escala_cantidad, unidades_por_envase) ON f02.movimiento TO f01_runtime, f04_stock_executor;`
- **`f02.importacion_fila`** (extensión aditiva en `f02/011`):
  - `unidades_por_envase integer CHECK (unidades_por_envase IS NULL OR unidades_por_envase BETWEEN 1 AND 100000)`
  - `unidades_por_fraccion integer CHECK (unidades_por_fraccion IS NULL OR unidades_por_fraccion BETWEEN 2 AND 100000)`
  - `precio_fraccion_centavos bigint CHECK (precio_fraccion_centavos IS NULL OR precio_fraccion_centavos >= 0)`
  - `precio_unidad_centavos bigint CHECK (precio_unidad_centavos IS NULL OR precio_unidad_centavos >= 0)`
  - `GRANT INSERT (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos) ON f02.importacion_fila TO f01_runtime;`
  - Garantiza que tanto la importación directa como la importación por conciliación (`PreviewImport`/`ConfirmImport`) conserven el factor y los niveles en escala de unidades base entre vista previa y confirmación.
- **`f02.importacion_incidencia`**:
  - Ampliar `campo_destino` para aceptar `'unidadesPorFraccion'`, `'precioFraccion'`, `'precioUnidad'`, `'unidadesSueltas'`.
  - Ampliar `codigo` para aceptar códigos de aviso/incidencia fraccionada: `'PRECIO_UNIDAD_BAJO_MINIMO'`, `'FRACCION_MAS_CARA_QUE_UNIDAD'`, `'ENVASE_MAS_CARO_QUE_FRACCION'`, `'FRACCION_UNIDADES_INVALIDAS'`, `'NIVEL_NO_APLICA_FORMA'`, `'FRACCION_INCOMPLETA'`.

---

### 2.4 `f04.reserva` (extensión aditiva + conversión atómica — propuesta `f04/012`)

Columnas nuevas añadidas a `f04.reserva`:

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `nivel_venta` | `text` | `NOT NULL DEFAULT 'ENVASE' CHECK (nivel_venta IN ('ENVASE', 'FRACCION', 'UNIDAD'))` | Nivel elegido por el cliente |
| `etiqueta_nivel` | `text` | `NOT NULL DEFAULT 'envase' CHECK (char_length(btrim(etiqueta_nivel)) BETWEEN 1 AND 30)` | Etiqueta visible del nivel al momento de reservar (`caja`, `blíster`, `tableta`, etc.) |
| `factor_unidades_base` | `integer` | `NOT NULL DEFAULT 1 CHECK (factor_unidades_base BETWEEN 1 AND 100000)` | Unidades base por 1 unidad del nivel elegido |
| `unidades_base` | `integer` | `NOT NULL DEFAULT 1 CHECK (unidades_base >= 1)` | Total de unidades base comprometidas/descontadas (`cantidad * factor_unidades_base`) |
| `precio_nivel_centavos` | `bigint` | `CHECK (precio_nivel_centavos IS NULL OR precio_nivel_centavos >= 0)` | Precio unitario del nivel al momento de reservar (`NULL` solo en reservas históricas previas a 036) |
| `precio_total_centavos` | `bigint` | `CHECK (precio_total_centavos IS NULL OR precio_total_centavos >= 0)` | Monto referencial total de la reserva (`precio_nivel_centavos * cantidad`) |

**Invariantes de tabla**:
- `reserva_unidades_base_coherente`: `CHECK (unidades_base = cantidad * factor_unidades_base)`.
- `reserva_precio_total_coherente`: `CHECK ((precio_nivel_centavos IS NULL AND precio_total_centavos IS NULL) OR (precio_nivel_centavos IS NOT NULL AND precio_total_centavos = precio_nivel_centavos * cantidad))`.
- Trigger `f04.guard_reservation_update()` actualizado: impide modificar cualquiera de las 6 columnas nuevas después del `INSERT` (son inmutables junto con `cantidad`, `medicamento_id`, `inventario_id`, `farmacia_id`, `usuario_id`).

**Transiciones de estado (sin cambios en máquina de estados)**:
- `PENDIENTE -> CONFIRMADA`: mantiene `cantidad_comprometida` (ya sumó `unidades_base` al crear).
- `CONFIRMADA -> ENTREGADA`: `close_reservation_stock` descuenta `unidades_base` de `cantidad_comprometida` y de `cantidad_fisica`, y registra movimiento `ENTREGA_RESERVA` con `escala_cantidad = 'BASE'`.
- `PENDIENTE | CONFIRMADA -> CANCELADA`: `close_reservation_stock` libera `unidades_base` de `cantidad_comprometida` una sola vez (y registra `incidencia_stock` + movimiento si `FALTA_FISICA`).
- `PENDIENTE | CONFIRMADA -> EXPIRADA`: `PgExpirationWorker` libera `unidades_base` de `cantidad_comprometida` una sola vez.
- `PENDIENTE | CONFIRMADA -> CANCELADA` por suspensión de farmacia (`f025/020`): `f025.suspend_pharmacy` (con `GRANT SELECT (unidades_base)` en `f04.reserva` para `f025_suspension_executor`) libera exactamente `v_res.unidades_base` de `cantidad_comprometida` sin alterar `cantidad_fisica`.

### 2.5 `f025.suspend_pharmacy` y reafirmación de `f04.guard_reservation_update` (propuesta `f025/020`)

- `GRANT SELECT (unidades_base) ON f04.reserva TO f025_suspension_executor;`
- `f025.suspend_pharmacy(uuid, text, uuid)` (owner `f025_suspension_executor`, `SECURITY DEFINER`, `SET search_path = pg_catalog, f01, f02, f04, f025`): cancela reservas `PENDIENTE`/`CONFIRMADA` restando `v_res.unidades_base` de `f02.inventario.cantidad_comprometida` (verificando `i.cantidad_comprometida >= v_res.unidades_base`) e incluye `baseUnits` en el evento Outbox `RESERVA_CANCELADA`.
- Reafirma `f04.guard_reservation_update()` con los 6 campos inmutables nuevos de `036` + permiso `current_user = 'f025_suspension_executor'`, garantizando paridad entre bases vacías (donde `f025/019` corre después de `f04/012`) y producción.

---

## 3. Reglas de visibilidad pública (`f03/005` + `f07/013`)

Sea `disp = i.cantidad_fisica - i.cantidad_comprometida` (calculado exclusivamente dentro de la función `SECURITY DEFINER` propiedad de `f03_projection_owner`, nunca devuelto al cliente):

1. `envase_disponible`: `disp >= i.unidades_por_envase`
2. `fraccion_disponible`:
   - `m.forma_farmaceutica IN ('tableta', 'capsula', 'supositorio', 'ovulo')`
   - `AND i.precio_fraccion_centavos IS NOT NULL AND i.unidades_por_fraccion IS NOT NULL AND i.unidades_por_fraccion >= 2`
   - `AND disp >= i.unidades_por_fraccion`
3. `unidad_disponible`:
   - `m.forma_farmaceutica IN ('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo')`
   - `AND i.precio_unidad_centavos IS NOT NULL AND disp >= 1`
   - `AND (m.forma_farmaceutica NOT IN ('tableta', 'capsula') OR i.precio_unidad_centavos >= COALESCE(cfg.precio_minimo_unidad_centavos, 250))`

- **Regla de publicación de fila**: `envase_disponible OR fraccion_disponible OR unidad_disponible` (además de `m.estado = 'ACTIVO'`, `m.principio_activo IS NOT NULL`, `f.estado = 'ACTIVA'` y existencia en `f03.farmacia_publica`).
- **Precio unitario de referencia de la oferta (`precio_unitario_ref_centavos`)**:
  - Mínimo de:
    - `ROUND(i.precio_centavos::numeric / i.unidades_por_envase, 2)` si `envase_disponible`
    - `ROUND(i.precio_fraccion_centavos::numeric / i.unidades_por_fraccion, 2)` si `fraccion_disponible`
    - `i.precio_unidad_centavos::numeric` si `unidad_disponible`
- **Opciones devueltas**: arreglo JSONB (o columnas estructuradas) conteniendo únicamente los niveles cuya bandera `*_disponible` sea verdadera, con `nivel`, `etiqueta`, `unidadesPorNivel`, `precioCentavos` y `precioUnitarioRefCentavos`. **Jamás** se devuelven `cantidad_fisica`, `cantidad_comprometida` ni `disp`.

---

## 4. Algoritmo de formateo desglosado del stock (UI y mensajes)

Para una cantidad en unidades base `totalBase >= 0`, `unidadesPorEnvase >= 1` y `formaFarmaceutica`:
- Si `unidadesPorEnvase === 1`: `"${totalBase} ${plural(envaseLabel, totalBase)}"` (p. ej. `"15 frascos"`, `"1 tubo"`, `"0 frascos"`).
- Si `unidadesPorEnvase > 1`:
  - `envases = Math.floor(totalBase / unidadesPorEnvase)`
  - `sueltas = totalBase % unidadesPorEnvase`
  - Si `envases > 0 && sueltas > 0`: `"${envases} ${plural(envaseLabel, envases)} + ${sueltas} ${plural(unidadLabel, sueltas)}"` (ej. `"23 cajas + 7 tabletas"`).
  - Si `envases > 0 && sueltas === 0`: `"${envases} ${plural(envaseLabel, envases)}"` (ej. `"23 cajas"`).
  - Si `envases === 0 && sueltas > 0`: `"${sueltas} ${plural(unidadLabel, sueltas)}"` (ej. `"7 tabletas"`).
  - Si `totalBase === 0`: `"0 ${plural(envaseLabel, 0)}"` (ej. `"0 cajas"`).
