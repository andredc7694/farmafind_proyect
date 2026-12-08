# Data Model: Importación directa al inventario (Spec 034)

**Fecha**: 2026-12-08  
**Rama**: `feat/034-importacion-directa`  
**Propuestas SQL asociadas (NO aplicadas)**:
- `specs/034-importacion-directa/sql/f02_010_direct_import.sql` (SHA-256 LF: `084D3C19846657C515FEC2CE9CF037F5D1F5EEB70924A50FA2BF891D945ADCB5`)
- `specs/034-importacion-directa/sql/f04_011_reserve_active_medication.sql` (SHA-256 LF: `7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E`)

---

## 1. Cambios en modelos de dominio (034a y 034b)

### 1.1 Detección y normalización de archivo (`034a`, sin cambios de BD)
- **`DetectableField` (obligatorios para importar)**: `['nombre', 'precioReferencial', 'cantidadFisica']` (en lugar de exigir 6).
- **`OptionalDetectableField`**: `['concentracion', 'presentacion', 'clasificacion', 'codigo', 'laboratorio', 'marca', 'formaFarmaceutica', 'principioActivo', 'unidadesPorEnvase', 'moneda']`.
- **Reglas de limpieza y fallback**:
  - `precioReferencial`: limpia prefijos/sufijos `S/`, `S/.`, `PEN`, espacios, acepta coma decimal, redondea a 2 decimales (`Math.round(val * 100)` en centavos seguros).
  - `cantidadFisica`: entero `>= 0` (rechaza negativos, decimales o texto no entero).
  - `moneda`: si se mapea o detecta, admite vacío / `PEN` / `S/` / `SOL` / `SOLES`; cualquier otra moneda (`USD`, `EUR`, etc.) invalida la fila (`MONEDA_NO_ADMITIDA` / `VALOR_INVALIDO`).
  - `unidadesPorEnvase`: entero `>= 1`; cuando falta columna `presentacion`, compone `<forma o 'envase'> x <unidades>` (ej. `tableta x 10`).
  - `clasificacion`: cuando falta o está vacía, normaliza a `'no especificada'` (`"No especificada"` en UI).

### 1.2 Estados de fila en vista previa directa (`034b`)
Cada fila evaluada en `POST .../importaciones/directa/vista-previa` (solo lectura, sin escrituras en BD) produce uno de cuatro estados de UI:
1. `NUEVO`: producto válido no existente en `f02.medicamento` (o existente en catálogo aún sin fila en `f02.inventario` de esta farmacia); incluye bandera `porCompletar: boolean` si carece de principio activo y `crearaEnCatalogo: boolean`.
2. `SE_ACTUALIZARA`: producto existente en catálogo e inventario de la farmacia con cambio en `precioCentavos` o `cantidadFisica`, y `cantidadFisica >= cantidadComprometida`.
3. `SIN_CAMBIOS`: producto existente en inventario cuyo precio y cantidad física son iguales a los del Excel.
4. `EXCLUIDA`: fila que no se aplicará al confirmar, con motivo explícito (`VALOR_INVALIDO`, `FILA_DUPLICADA`, `FARMACIA_AJENA`, `MONEDA_NO_ADMITIDA`, `PRODUCTO_DESACTIVADO`, `CONFLICTO_RESERVA` cuando `cantidadFisica < cantidadComprometida`).

---

## 2. Entidades y cambios aditivos en PostgreSQL (`034b`)

### 2.1 `f02.medicamento` (ampliación aditiva)
- `concentracion`: CHECK relajado a `char_length(btrim(concentracion)) <= 80` (conserva `medicamento_concentracion_normalizada`).
- `presentacion`: CHECK relajado a `char_length(btrim(presentacion)) <= 120` (conserva `medicamento_presentacion_normalizada`).
- `origen_importacion_id uuid NULL REFERENCES f02.importacion(id) ON DELETE RESTRICT`: enlaza los productos creados en una importación directa para auditoría del panel administrador.
- `desactivado_por uuid NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT`
- `desactivado_at timestamptz NULL`
- `desactivado_motivo text NULL` (`5..500` chars cuando presente)
- `CONSTRAINT medicamento_desactivacion_coherente`: garantiza coherencia entre `estado` y metadatos de desactivación.
- `GRANT SELECT (principio_activo, origen_importacion_id, desactivado_at) ON f02.medicamento TO f01_runtime`.

### 2.2 `f02.medicamento_estado_auditoria` (nueva tabla con ENABLE + FORCE RLS)
| Campo | Tipo | Restricción |
|---|---|---|
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `medicamento_id` | `uuid` | `NOT NULL REFERENCES f02.medicamento(id) ON DELETE RESTRICT` |
| `actor_id` | `uuid` | `NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT` |
| `accion` | `text` | `NOT NULL CHECK (accion IN ('DESACTIVAR'))` |
| `estado_anterior` | `text` | `NOT NULL CHECK (estado_anterior IN ('ACTIVO', 'INACTIVO'))` |
| `estado_nuevo` | `text` | `NOT NULL CHECK (estado_nuevo IN ('INACTIVO'))` |
| `motivo` | `text` | `NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 5 AND 500)` |
| `correlation_id` | `uuid` | `NOT NULL` |
| `occurred_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### 2.3 `f02.importacion`, `f02.importacion_fila`, `f02.importacion_incidencia`
- En `f02.importacion`:
  - `modo text NOT NULL DEFAULT 'CONCILIACION' CHECK (modo IN ('CONCILIACION', 'DIRECTA'))`
  - `idempotency_key text CHECK (... BETWEEN 16 AND 200)` con índice único parcial `(farmacia_id, idempotency_key) WHERE idempotency_key IS NOT NULL`.
  - Contadores enteros `>= 0`: `agregados_count`, `actualizados_count`, `sin_cambios_count`, `excluidas_count`, `conflictos_reserva_count`, `nuevos_catalogo_count`.
- En `f02.importacion_fila.error_code`: se añaden `'CONFLICTO_RESERVA'`, `'PRODUCTO_DESACTIVADO'`.
- En `f02.importacion_incidencia`: se añaden `campo_destino` (`'unidadesPorEnvase'`, `'moneda'`) y `codigo` (`'CONFLICTO_RESERVA'`, `'PRODUCTO_DESACTIVADO'`).

---

## 3. Funciones `SECURITY DEFINER` y matriz de aislamiento RLS

| Objeto | Owner (`NOBYPASSRLS`) | Quién puede ejecutar / leer | Garantía de seguridad |
|---|---|---|---|
| `f02.is_active_pharmacy_owner(scope_id)` | `f01_policy_owner` | `f01_runtime` | Exige sesión vigente no restringida, `app.farmacia_id = scope_id`, farmacia y membresía `ACTIVA`, y `rol = 'DUENO'`. |
| `f02.can_direct_import(scope_id)` | `f01_policy_owner` | `f01_runtime`, `f022_catalog` | Exige sesión vigente no restringida, `app.farmacia_id = scope_id`, farmacia y membresía `ACTIVA`, y `rol = 'DUENO'` o (`rol IN ('ADMINISTRADOR','TRABAJADOR')` + delegación `ACTIVA` `'inventory.import.confirm'`). Las políticas nuevas de `f02.inventario` exigen además `is_active_pharmacy_owner` o `inventory.read`/`inventory.write`; `f02.movimiento` exige vínculo con importación `modo='DIRECTA'`. |
| `f02.resolve_direct_import_catalog(p_farmacia, p_importacion, p_items)` | `f022_catalog` | `f01_runtime` | Valida `can_direct_import(p_farmacia)` y propiedad de `p_importacion`; tope duro de `1000` productos nuevos (`22023`); nunca reactiva `INACTIVO`; autocompleta `principio_activo` si estaba `NULL`. |
| `f02.list_admin_imports(p_limit, p_offset, p_farmacia_id)` | `f022_catalog` | `f01_runtime` | Exige `f02.can_review_catalog(NULL)` (rol plataforma + `catalogo_revisor` + 2FA) y filtra `can_review_catalog(farmacia_id)`. **Cero acceso a `f02.inventario` o `f02.movimiento`.** |
| `f02.deactivate_catalog_product(p_medicamento_id, p_motivo, p_correlation)` | `f022_catalog` | `f01_runtime` | Exige `f02.can_review_catalog(NULL)` + motivo 5..500 chars; actualiza `estado='INACTIVO'` y registra auditoría inmutable. |
| `f04.reserve_stock(...)` | `f04_stock_executor` | `f01_runtime` | Añade validación `EXISTS (SELECT 1 FROM f02.medicamento WHERE id = p_medication AND estado = 'ACTIVO')` antes de comprometer stock. |
