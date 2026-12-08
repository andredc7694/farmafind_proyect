# Research: Importación directa al inventario y lectura robusta (Spec 034)

**Fecha**: 2026-12-08  
**Rama**: `feat/034-importacion-directa`  
**Objetivo**: Documentar los hallazgos técnicos verificados en el código, el diagnóstico reproducido de `FAR001_Vida_Salud.xlsx`, la revisión de términos de la API de Gemini y el análisis de base de datos que fundamentan `034a` y `034b`.

---

## 1. Diagnóstico reproducido de `FAR001_Vida_Salud.xlsx` con `@excel.js/exceljs@0.15.0`

### 1.1 Hallazgos exactos al abrir el archivo
Se ejecutó `new ExcelJS.Workbook().xlsx.load(buf)` directamente contra `C:\Users\andre\Desktop\FAR001_Vida_Salud.xlsx` (53 509 bytes, 11 entradas ZIP):

1. **Causa (a) — Prefijo XML `x:` en el espacio de nombres SpreadsheetML**:
   - Los archivos `xl/workbook.xml`, `xl/styles.xml`, `xl/sharedStrings.xml`, `xl/worksheets/sheet1.xml`, `xl/worksheets/sheet2.xml` y `xl/tables/table1.xml` declaran `xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"` y usan etiquetas `<x:workbook>`, `<x:sheets>`, `<x:worksheet>`, `<x:table>`, etc.
   - **Excepción exacta**: `TypeError: Cannot read properties of undefined (reading 'sheets')` en `XLSX.load` (`@excel.js/exceljs/dist/xlsx-DYVdFQS8.mjs:9969:31`).
2. **Causa (b) — Ruta absoluta en relaciones OOXML de la tabla**:
   - Al retirar únicamente el prefijo `x:` pero mantener `Target="/xl/tables/table1.xml"` en `xl/worksheets/_rels/sheet1.xml.rels` (también `_rels/.rels` y `xl/_rels/workbook.xml.rels` usan `/xl/...`), ExcelJS falla al enlazar la tabla de la hoja.
   - **Excepción exacta**: `TypeError: Cannot read properties of undefined (reading 'name')` en `set model` (`@excel.js/exceljs/dist/workbook.mjs:2614:18`, invocado desde `XLSX.load` en línea `10048`).
3. **Comprobación combinada**:
   - Al normalizar `xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"` a `xmlns="..."`, retirar el prefijo `<x:` / `</x:` en los XML del paquete y convertir `Target="/xl/tables/..."` en `xl/worksheets/_rels/*.rels` a `Target="../tables/..."` (y en general rutas absolutas `/...` de `.rels` a rutas relativas según el directorio del `.rels`), `@excel.js/exceljs@0.15.0` cargó el archivo sin errores:
     - Hoja 1: `Medicamentos` (`1001` filas = 1 encabezado + 1 000 filas de datos, `10` columnas) con tabla `Catalogo` (`A1:J1001`).
     - Hoja 2: `Información` (`8` filas, `2` columnas).

### 1.2 Solución de normalización y preservación de defensas
- **Decisión**: Implementar `normalizeXlsxPackage(bytes: Buffer): Buffer` en `backend/src/modules/inventario/infrastructure/` usando únicamente `node:zlib` (sin agregar dependencias externas nuevas a `package.json`, evitando nuevos riesgos de auditoría `npm audit`).
- **Defensas conservadas**:
  - `checkZip(bytes)` sigue ejecutándose **antes** de descomprimir ninguna entrada: valida End-of-Central-Directory, `count <= 500`, `uncompressed <= 20 MB` por entrada, `inflated <= 50 MB` total, prohíbe cifrado (`flags & 1`), métodos distintos de `0`/`8`, rutas con `..` o `/` inicial, y rechaza `externalLinks`, `embeddings` y `vbaProject`.
  - Si durante la reescritura ZIP una entrada XML/rels descomprimida supera su tamaño declarado o el acumulado de 50 MB (protección contra cabeceras ZIP manipuladas), se aborta inmediatamente con error de límites.
  - La normalización solo actúa sobre entradas `.xml` y `.rels` (textuales), manteniendo cualquier otra entrada binaria válida intacta, y solo modifica namespaces de SpreadsheetML (`http://schemas.openxmlformats.org/spreadsheetml/2006/main`) y `Target="/..."` en `.rels`.
- **Lectura de fórmulas**:
  - En `readCell(value)` (`file-parser.ts`), las fórmulas jamás se evalúan ni ejecutan.
  - Cuando ExcelJS entrega `{ formula, result }` o `{ sharedFormula, result }`, si `result` es `string` o `number` finito (o booleano legible si aplica) se extrae su valor guardado (`String(result)`). Si `result` falta (`undefined`/`null`) o es un error de Excel (`{ error: ... }`), se reporta la incidencia en esa celda para transparencia del usuario.

---

## 2. Estructura de `FAR001`, detección determinista y unicidad de productos

### 2.1 Estadísticas estructurales observadas en `FAR001`
- **Columnas de `Medicamentos`**: `Código producto`, `Código farmacia`, `Farmacia`, `Principio activo`, `Concentración`, `Forma farmacéutica`, `Unidades por envase`, `Precio envase (PEN)`, `Moneda`, `Stock simulado`.
- **Tipos y valores observados**:
  - `Formulas: 0`, `Dates: 0`, `RichText: 0`, `Blanks: 0`.
  - `Forma farmacéutica`: 6 variantes (`tableta`, `tableta efervescente`, `cápsula`, `tableta de liberación modificada`, `tableta de liberación prolongada`, `cápsula de liberación prolongada`), todas normalizables mediante `normalizeDosageFormInput` (`dosage-form.ts`) a `tableta` y `capsula`.
  - `Moneda`: `PEN`.
- **Hallazgo crítico de unicidad**:
  - Sobre las 1 000 filas de `Medicamentos`:
    - `(Principio activo, Concentración, Forma farmacéutica)` produce solo **200** combinaciones únicas.
    - `(Principio activo, Concentración, Forma farmacéutica, Unidades por envase)` produce **1 000** combinaciones únicas (igual que los 1 000 códigos `MED0001`..`MED1000`).
  - **Implicación de diseño**: Si no se incorpora `Unidades por envase` cuando falta columna `Presentación`, 800 filas colisionarían como falsos duplicados. Por tanto:
    1. `column-detector.ts` añade los campos opcionales `unidadesPorEnvase` y `moneda`.
    2. `Stock` / `Stock simulado` / `Cantidad` tiene mayor peso que `Unidades` / `Unidades por envase` para `cantidadFisica` (y se excluye `unidades por envase` de los alias de `cantidadFisica`).
    3. `Precio envase (PEN)` se puntúa alto para `precioReferencial` (ajustando `normalizeLabel` o sinónimos para que `pen` no estorbe).
    4. Si falta columna de `nombre`, `principioActivo` (`Principio activo`) sirve como `nombre`.
    5. Si falta columna `presentacion` pero existe `unidadesPorEnvase` con valor entero positivo, se compone `presentacion` determinista (`<forma o "envase"> x <unidades>`, ej. `tableta x 10`), evitando colisiones.
    6. Si falta `clasificacion`, se asigna `"No especificada"` (`no especificada`), sin inventar condición de venta.

---

## 3. Gemini como ayuda opcional y revisión de Términos de la API

### 3.1 Comportamiento observado en código actual (`Spec 030 / F09.1`)
- `backend/src/shared/external-services/config.ts`: `FARMAFIND_AI_PROVIDER` arranca en `mock` (US$0), modelo por defecto `gemini-2.5-flash-lite`, límites `250` llamadas/día y `100 000` tokens/día, `timeoutMs = 5000`.
- `backend/src/shared/external-services/daily-quota.ts`: `RedisDailyQuotaStore` usa contadores diarios en Redis (`ff:quota:ai:...`, expiración al fin del día UTC) con política **fail-closed** (si Redis no responde o expira el timeout de 300 ms, devuelve `allowed: false` y cae a modo determinista).
- `backend/src/modules/asistente-ia/infrastructure/gemini-conversation-provider.ts`: bloquea correos/teléfonos antes de llamar a `generativelanguage.googleapis.com`, usa `AbortSignal.timeout`, reintenta como máximo 1 vez ante `429/502/503/504` y consume cuotas Redis.
- `backend/src/identity-app.ts`: en TEST/DEMO bloquea llamadas externas salvo `FARMAFIND_EXTERNAL_SERVICES_ENABLED=true`.

### 3.2 Hallazgo de Términos de Servicio de la capa gratuita (Unpaid Services)
- Según los *Gemini API Additional Terms of Service* vigentes para **Unpaid Services** (capa gratuita sin cuenta de facturación asociada):
  - **Fuera del EEE, Reino Unido y Suiza (aplica a Perú)**: Google utiliza los prompts, instrucciones y respuestas enviadas a *Unpaid Services* para proveer, mejorar y desarrollar sus productos y tecnologías de aprendizaje automático, y **revisores humanos pueden leer, anotar y procesar** los envíos (desconectados de la cuenta de Google, clave API y proyecto Cloud).
  - Los términos advierten explícitamente: **no enviar información sensible, confidencial o personal a los servicios gratuitos**.
- **Mitigaciones obligatorias en `034a`**:
  1. Puerto independiente `ColumnMappingAdvisorPort` en `inventario` (con interruptor propio `FARMAFIND_IMPORT_AI_ADVISOR=mock|gemini`, apagado por defecto, US$0; no modifica `asistente-ia`).
  2. Solo se invoca si `detectColumns` deja campos obligatorios ambiguos o faltantes (nunca cuando el detector determinista ya resolvió todo).
  3. **Minimización estricta del payload**: únicamente encabezados y hasta 5 muestras por columna de máximo 40 caracteres. En columnas detectadas o sospechosas por nombre/contenido de **precio, cantidad/stock, moneda, farmacia, código o contacto/persona** se envía **únicamente el encabezado** (0 muestras). Además, se bloquea cualquier muestra que contenga correos electrónicos, teléfonos, DNI/RUC o tokens largos.
  4. Validación estricta de la respuesta JSON contra los encabezados reales del archivo (cualquier campo inexistente, columna desconocida o columna repetida se descarta) y fallback inmediato al resultado determinista ante fallo, timeout o cuota Redis agotada.
  5. Pruebas automatizadas 100 % con transporte HTTP simulado (0 llamadas reales, US$0).

---

## 4. Impacto en BD, autorización, búsqueda, reservas y migrador (`034b`)

- **`f02.medicamento`**:
  - Actualmente `concentracion` y `presentacion` exigen `BETWEEN 1 AND 80/120`. Para soportar archivos con solo `nombre`, `precio` y `stock`, la migración `f02/010_direct_import.sql` relaja ambos `CHECK` a `<= 80` y `<= 120` conservando sus constraints de normalización.
  - `f03/001_public_search.sql` ya definió `principio_activo text NULL` y `f03`/`f07` ya filtran `WHERE m.estado = 'ACTIVO' AND m.principio_activo IS NOT NULL`. Por tanto, un producto nuevo sin principio activo (`principio_activo IS NULL`, etiquetado `"Por completar"` en inventario) y un producto desactivado (`estado = 'INACTIVO'`) quedan **automáticamente excluidos** de la búsqueda pública tras invalidar Redis.
  - Se añade `origen_importacion_id`, `desactivado_por`, `desactivado_at`, `desactivado_motivo` y la tabla inmutable `f02.medicamento_estado_auditoria` con `ENABLE/FORCE ROW LEVEL SECURITY`.
- **`f04.reserve_stock`**:
  - En `f04/006_stock_executor_outbox.sql`, `reserve_stock` verifica `f01.farmacia_referencia.estado = 'ACTIVA'`, pero no verifica `f02.medicamento.estado = 'ACTIVO'`. La migración aditiva `f04/011_reserve_active_medication.sql` agrega `GRANT SELECT (id, estado) ON f02.medicamento TO f04_stock_executor` y la validación `estado = 'ACTIVO'` antes de reservar.
- **Autorización en BD (`f02.can_direct_import`)**:
  - Valida sesión vigente no restringida, farmacia activa, membresía activa en la farmacia seleccionada (`app.farmacia_id`) y `(rol = 'DUENO' OR (rol = 'TRABAJADOR' AND delegacion 'inventory.import.confirm' ACTIVA))`. Otros roles (y farmacias ajenas) son rechazados por PostgreSQL RLS y dentro de `f02.resolve_direct_import_catalog`.
- **Panel del administrador**:
  - Reutiliza `f02.can_review_catalog(...)` (exige `ADMINISTRADOR_PLATAFORMA`, concesión en `f02.catalogo_revisor` ya otorgada por `bootstrap-platform-admin.mjs`, 2FA verificado `mfa_verificada_at IS NOT NULL`, y separación de conflictos: nunca de su propia farmacia).
  - Las funciones `SECURITY DEFINER` (`f02.resolve_direct_import_catalog`, `f02.list_admin_imports`, `f02.deactivate_catalog_product`) pertenecen a `f022_catalog` (`NOLOGIN NOSUPERUSER NOBYPASSRLS`) con `SET search_path = pg_catalog, f01, f02`, sin ningún permiso sobre `f02.inventario` ni `f02.movimiento` para `f02.list_admin_imports`, cumpliendo Gate 6 de `scripts/db/migrate-all.mjs`.
