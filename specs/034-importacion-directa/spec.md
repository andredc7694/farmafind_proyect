# Feature Specification: Importación directa al inventario y lectura robusta de archivos

**Feature Branch**: `feat/034-importacion-directa`  
**Created**: 2026-12-08  
**Status**: Draft (Etapa 1 — pendiente de aprobación de Andre)  
**Input**: Diagnóstico de `FAR001.xlsx`, lectura OOXML normalizada, detección inteligente determinista y ayuda opcional de Gemini, carga directa al inventario sin aprobación previa del administrador, panel de supervisión y desactivación para administrador de plataforma, propuesta de enmienda constitucional y propuestas SQL.

## División recomendada en dos incrementos

Por su alcance, seguridad y requisitos de gobernanza, la especificación `034` se estructura en **dos incrementos independientes y entregables en secuencia**:

1. **Incremento `034a` — Lectura XLSX normalizada, detección inteligente de columnas y ayuda opcional de Gemini**
   - **Incluye**: US1 (normalización de paquetes `.xlsx` con prefijo `x:` y rutas absolutas de tabla + valor guardado de fórmulas + fixture sintético equivalente a `FAR001`), US2 (detector determinista con solo 3 campos obligatorios, limpieza automática, manejo de `Moneda`, `Unidades por envase`, clasificación `"No especificada"`, pantalla previa editable y reutilización de perfiles) y US3 (puerto opcional de sugerencia con Gemini en `inventario`, apagado por defecto, costo US$0, cuotas Redis y transporte simulado en pruebas).
   - **No requiere** cambios en base de datos ni enmienda constitucional.

2. **Incremento `034b` — Carga directa al inventario y panel del administrador**
   - **Incluye**: US4 (carga directa sin aprobación previa del administrador para `DUEÑO` y `TRABAJADOR` con `inventory.import.confirm`, vista previa de solo lectura con 4 estados, un solo botón `"Importar al inventario"`, creación automática hasta 1 000 nuevos/lote, `"Por completar"` sin principio activo y autocompletado posterior, exclusiones confirmadas, conflictos de reservas, idempotencia y conservación de propuestas F02.2 como historial) y US5 (panel del administrador con lista de importaciones sin precios ni stock y acción `"Desactivar producto"`).
   - **Requiere** aprobación previa de Andre para: (a) la propuesta de enmienda constitucional (`propuesta-enmienda-constitution.md`, v3.0.0) y (b) las propuestas SQL aditivas (`sql/f02_010_direct_import.sql` y `sql/f04_011_reserve_active_medication.sql`).

---

## User Scenarios & Testing *(mandatory)*

### Incremento `034a`: Lectura y detección

#### User Story 1 - Lectura robusta de archivos Excel complejos y fórmulas con valor guardado (Priority: P1)

Como responsable o trabajador autorizado de una farmacia, quiero subir archivos `.xlsx` reales exportados desde distintos sistemas (incluyendo los generados con prefijo XML `x:` y rutas absolutas de tabla como el formato de `FAR001`) y que el sistema los abra sin errores genéricos, leyendo el valor guardado de fórmulas sin ejecutarlas y conservando todas las protecciones de seguridad.

**Why this priority**: Sin poder abrir el archivo real de la farmacia (`FAR001`), ningún flujo posterior (detección, vista previa o carga) puede ejecutarse.

**Independent Test**: Subir un archivo sintético con la misma estructura OOXML de `FAR001` (hojas `Medicamentos` con 1 000 filas en tabla de Excel y `Información`, etiquetas `x:`, ruta `/xl/tables/table1.xml` y una celda con fórmula con valor cacheado) y verificar que se analiza con éxito, mientras archivos con macros, vínculos externos, contraseña o >50 MB descomprimidos siguen siendo rechazados.

**Acceptance Scenarios**:

1. **Given** un archivo `.xlsx` válido cuyo XML usa prefijo de espacio de nombres `x:` (por ejemplo `<x:workbook>`) y relaciones de tabla con ruta absoluta (`/xl/tables/table1.xml`), **When** la farmacia lo selecciona para analizar o importar, **Then** el sistema normaliza la estructura en memoria y lee todas sus hojas y filas sin error 400.
2. **Given** un archivo `.xlsx` con celdas que contienen fórmulas con valor guardado y sin macros ni enlaces externos, **When** se lee el archivo, **Then** las fórmulas nunca se evalúan, pero el sistema lee su valor guardado como texto o número (si la fórmula carece de valor guardado, se señala la incidencia en esa celda).
3. **Given** un archivo que supera los límites (5 MB comprimido, 50 MB descomprimido, 5 000 filas, 50 columnas, 20 hojas), contiene zip bomb, macros VBA (`vbaProject`), objetos incrustados (`embeddings`), vínculos externos (`externalLinks`), rutas con `..` o cifrado por contraseña, **When** se intenta leer, **Then** el sistema lo rechaza de forma segura con un mensaje claro de causa y solución.

---

#### User Story 2 - Detección inteligente de columnas con solo 3 campos obligatorios y limpieza automática (Priority: P1)

Como usuario de farmacia, quiero que el sistema reconozca automáticamente las columnas esenciales (`nombre`, `precio` y `stock`) y los campos opcionales de mi archivo, limpie formatos comunes de precio y texto, me muestre qué columna entendió como qué antes de importar, me deje corregirlo y reutilice perfiles guardados.

**Why this priority**: Los inventarios reales de farmacias no traen todas las columnas de una plantilla fija ni usan nombres uniformes; exigir columnas innecesarias o fallar por `"S/ 10,50"` bloquea la adopción real.

**Independent Test**: Analizar archivos equivalentes a `FAR001`, `farma.xlsx` y CSV sin columnas de concentración/presentación/clasificación y con precios `"S/ 10,50"` o `"10.5 PEN"`; verificar el mapeo sugerido, la edición manual antes de continuar, el guardado/reutilización de perfil y la clasificación por defecto `"No especificada"`.

**Acceptance Scenarios**:

1. **Given** un archivo con encabezados como `Principio activo`, `Concentración`, `Forma farmacéutica`, `Unidades por envase`, `Precio envase (PEN)`, `Moneda`, `Stock simulado`, **When** se analiza determinísticamente, **Then** `Principio activo` sirve como `nombre` al faltar columna de nombre, `Precio envase (PEN)` se asigna a `precioReferencial`, `Stock simulado` gana sobre `Unidades por envase` para `cantidadFisica`, `Moneda` se interpreta como metadato de moneda (no como dato del producto) y `Unidades por envase` se conserva como dato opcional de envase.
2. **Given** un archivo que solo tiene columnas de nombre, precio y stock (sin clasificación, concentración ni presentación), **When** se analiza y previsualiza, **Then** el archivo es aceptado, los precios tipo `"S/ 10,50"`, `"10.5 PEN"` o con más de 2 decimales se limpian y redondean a 2 decimales, los espacios y mayúsculas se normalizan y la clasificación ausente queda como `"No especificada"` sin inventar condición de receta.
3. **Given** la pantalla previa al análisis de filas, **When** el detector sugiere la correspondencia de columnas (o aplica un perfil compatible guardado de la farmacia), **Then** el usuario visualiza claramente qué columna del archivo se entendió como qué campo y puede corregir cualquier asignación antes de pasar a la vista previa.

---

#### User Story 3 - Ayuda opcional de Gemini ante ambigüedad real con privacidad estricta y costo US$0 (Priority: P2)

Como usuario de farmacia con un archivo de encabezados poco comunes, quiero que solo cuando el detector determinista deje columnas ambiguas o sin resolver, un servicio auxiliar opcional de Gemini sugiera la correspondencia respetando la privacidad de datos, con límite de cuota diaria en Redis y respaldo completo en el detector determinista.

**Why this priority**: Resuelve archivos atípicos sin depender de la IA para el caso normal ni generar costos obligatorios o exposición de datos sensibles.

**Independent Test**: Con un transporte HTTP simulado, probar cuatro escenarios ante ambigüedad determinista: respuesta válida (se muestra como sugerencia editable), respuesta con columna inexistente (se descarta), error/timeout del servicio (respaldo determinista sin fallo) y cuota diaria Redis agotada (respaldo determinista sin llamar al servicio).

**Acceptance Scenarios**:

1. **Given** que el detector determinista resolvió todos los campos sin ambigüedad o que la ayuda IA está apagada (valor por defecto, costo US$0), **When** se analiza un archivo, **Then** no se realiza ninguna llamada externa.
2. **Given** ambigüedad determinista y el servicio opcional habilitado, **When** se consulta la ayuda, **Then** se envían únicamente los encabezados y hasta 5 muestras por columna de máximo 40 caracteres, omitiendo muestras (solo encabezado) en columnas de precio, cantidad, moneda, farmacia, código o contacto, y bloqueando correos electrónicos o teléfonos antes de salir; si la respuesta sugiere columnas que no existen en el archivo, se descarta y se conserva el resultado determinista.
3. **Given** una caída del proveedor, tiempo límite excedido o cuota diaria agotada en Redis, **When** se analiza el archivo, **Then** el sistema continúa de manera transparente con el detector determinista sin bloquear la importación.

---

### Incremento `034b`: Carga directa y panel del administrador

#### User Story 4 - Carga directa al inventario sin aprobación previa del administrador (Priority: P1)

Como `DUEÑO` o `TRABAJADOR` con permiso `inventory.import.confirm` delegado de una farmacia activa, quiero previsualizar el impacto fila por fila de mi archivo y confirmar con un solo botón `"Importar al inventario"` para crear productos nuevos en el catálogo, actualizar precios y existencias de los existentes y dejar trazabilidad completa sin esperar aprobación administrativa previa.

**Why this priority**: Es el núcleo operativo pedido para `034b`: permite que las farmacias publiquen y actualicen su inventario en minutos con seguridad transaccional y de reservas.

**Independent Test**: Ejecutar vista previa (verificando 0 escrituras en BD) e importar un archivo mixto (nuevos con y sin principio activo, existentes con cambio, sin cambios, fila inválida/duplicada y fila en conflicto con reservas abiertas); confirmar que solo `DUEÑO` y `TRABAJADOR` con `inventory.import.confirm` pueden ejecutarlo, que las filas válidas se aplican atómicamente tras confirmar exclusiones, y que un reintento no duplica registros ni movimientos.

**Acceptance Scenarios**:

1. **Given** un usuario autenticado con rol `DUEÑO` o `TRABAJADOR` con delegación activa `inventory.import.confirm` en su farmacia seleccionada (validado en base de datos y nunca en frontend), **When** solicita la vista previa directa de un archivo, **Then** el sistema no modifica inventario ni catálogo y muestra cada fila clasificada como `Nuevo`, `Se actualizará`, `Sin cambios` o `Excluida` (con su motivo específico); cualquier otro rol o usuario de otra farmacia es rechazado.
2. **Given** un archivo válido revisado en vista previa con filas nuevas, existentes y excluidas (inválidas, repetidas, producto desactivado o conflicto donde el stock del archivo es menor al stock ya comprometido por reservas), **When** el usuario confirma explícitamente las exclusiones y pulsa `"Importar al inventario"`, **Then** las filas con conflicto de reserva, desactivadas o inválidas permanecen intactas, se crean hasta 1 000 productos nuevos en el catálogo, se reutilizan los existentes, se actualizan precio y stock únicamente de los productos incluidos en el archivo (lo demás del inventario no se toca), se registran movimientos con responsable y se invalida la caché de búsqueda pública.
3. **Given** productos nuevos importados sin columna o sin valor de `principio activo`, **When** se completa la importación, **Then** entran al inventario de la farmacia marcados como `"Por completar"` y no aparecen en la búsqueda pública; cuando en una importación posterior el mismo producto llega con `principio activo`, el catálogo se completa automáticamente y queda elegible para búsqueda pública.
4. **Given** una falla transitoria o un reintento de confirmación con la misma clave de idempotencia, **When** se reenvía la operación, **Then** el sistema devuelve el resultado original sin duplicar productos, inventario ni movimientos; si el archivo supera los 1 000 productos nuevos por lote, el lote completo se rechaza con mensaje claro sin escrituras parciales.

---

#### User Story 5 - Panel del administrador: auditoría de importaciones y desactivación de productos erróneos (Priority: P2)

Como administrador de plataforma con segundo factor verificado, quiero consultar el listado de importaciones realizadas con el detalle de productos nuevos creados (sin ver precios ni stock privados de la farmacia) y desactivar cualquier producto erróneo para retirarlo de la búsqueda y bloquear nuevas reservas.

**Why this priority**: Mantiene la gobernanza e higiene del catálogo compartido cuando las farmacias cargan productos directamente sin aprobación previa.

**Independent Test**: Consultar la vista de importaciones como administrador de plataforma con 2FA verificando ausencia total de precios/stock y ausencia de farmacias donde el administrador tenga membresía; desactivar un producto nuevo erróneo y verificar que desaparece de la búsqueda pública, rechaza nuevas reservas en BD, registra actor/fecha/motivo y no se reactiva al reimportar el mismo archivo.

**Acceptance Scenarios**:

1. **Given** un administrador de plataforma autorizado (con 2FA activo y sin conflicto de membresía con la farmacia consultada), **When** consulta el panel de importaciones, **Then** visualiza farmacia, fecha, usuario responsable, conteos de agregados, actualizados y excluidos, y el listado de productos nuevos creados en esa importación, sin exponer en ningún campo precios ni stock de la farmacia.
2. **Given** un producto erróneo en el catálogo, **When** el administrador ejecuta `"Desactivar producto"` indicando motivo, **Then** el producto pasa a `INACTIVO`, se registra quién, cuándo y por qué en auditoría, se invalida la caché de búsqueda pública, se impide cualquier reserva nueva sobre ese producto y futuras importaciones que lo incluyan lo excluyen sin reactivarlo.

---

### Edge Cases

- ¿Qué ocurre si un `.xlsx` trae `Unidades por envase` (ej. `10`, `20`, `30`) junto a `Principio activo`, `Concentración` y `Forma farmacéutica` pero sin columna `Presentación`? Si no se incorpora `Unidades por envase` en la presentación al faltar columna `Presentación`, filas distintas (p. ej. caja x 10 vs caja x 30 del mismo principio activo y concentración) colisionarían como duplicadas. Con la composición determinista (ej. `tableta x 10`), se preservan las 1 000 variantes únicas.
- ¿Qué ocurre si el archivo declara otra moneda distinta a `PEN` en la columna `Moneda` (por ejemplo `USD`)? Debe marcarse la fila como excluida por moneda no admitida para evitar cargar dólares como soles peruanos.
- ¿Qué ocurre si el archivo contiene más de 1 000 productos nuevos nuevos al catálogo en una sola importación? El lote se rechaza antes de escribir (o revierte atómicamente) indicando que el máximo es 1 000 productos nuevos por lote.
- ¿Qué ocurre si una farmacia tiene `15` unidades reservadas (`cantidad_comprometida = 15`) de un producto y el Excel indica stock `10`? La fila entra como excluida por `CONFLICTO_RESERVA` en la vista previa y no modifica el inventario ni las reservas activas al confirmar.
- ¿Qué ocurre con las propuestas históricas creadas bajo F02.2? Permanecen intactas en sus tablas y rutas de historial (`propuesta_lote`, `propuesta_producto`, `catalogo_auditoria`).
- ¿Qué ocurre si un trabajador tiene `inventory.read` o `inventory.import.preview` pero NO `inventory.import.confirm`? Puede inspeccionar/previsualizar si aplica, pero cualquier intento de ejecutar carga directa es rechazado en base de datos (`403`/`404` según contrato de visibilidad).

---

## Requirements *(mandatory)*

### Functional Requirements

#### Incremento `034a` — Lectura y detección

- **IMP34-FR-001 (Normalización segura de `.xlsx`)**: El lector de archivos debe preprocesar paquetes `.xlsx` válidos en memoria antes de pasarlos a `@excel.js/exceljs`, retirando el prefijo `x:` en el espacio de nombres principal de SpreadsheetML y resolviendo rutas absolutas en archivos `.rels` (como `/xl/tables/table1.xml`) a rutas relativas válidas, manteniendo intactas las validaciones previas de tamaño (5 MB), conteo/tamaño descomprimido (50 MB, máx. 500 entradas), rutas sin `..`, ausencia de cifrado, macros VBA (`vbaProject`), objetos incrustados (`embeddings`) y vínculos externos (`externalLinks`).
- **IMP34-FR-002 (Fórmulas con valor guardado)**: Las fórmulas en `.xlsx` nunca se ejecutan ni evalúan; cuando una celda de fórmula incluye su valor guardado (`result`) de tipo texto o número válido, se lee dicho valor. Si no tiene valor guardado utilizable, se señala como incidencia de celda.
- **IMP34-FR-003 (Fixture sintético equivalente a `FAR001`)**: Las pruebas automatizadas deben incluir un generador o fixture sintético (sin datos reales ni subir `FAR001_Vida_Salud.xlsx`) con exactamente 2 hojas (`Medicamentos` con 1 000 filas dentro de una tabla de Excel y `Información`), etiquetas XML con prefijo `x:`, relación de tabla absoluta `/xl/tables/table1.xml` y las 10 columnas observadas (`Código producto`, `Código farmacia`, `Farmacia`, `Principio activo`, `Concentración`, `Forma farmacéutica`, `Unidades por envase`, `Precio envase (PEN)`, `Moneda`, `Stock simulado`). Debe seguir pasando además la lectura de `farma.xlsx` y archivos `.csv` UTF-8.
- **IMP34-FR-004 (Campos mínimos y prioridades de detección)**: El detector determinista (`column-detector.ts`) solo exige `nombre`, `precioReferencial` y `cantidadFisica`. Si no existe columna de `nombre`, `Principio activo` se asigna como `nombre` (y también como `principioActivo`). Para `cantidadFisica` tiene prioridad cualquier columna de `Stock` sobre `Unidades por envase`. `Precio envase (PEN)` se reconoce como `precioReferencial`. `Moneda` se identifica como campo de moneda (excluido de datos de producto). `Unidades por envase` se identifica como campo opcional de empaque/unidades.
- **IMP34-FR-005 (Limpieza automática y valores por defecto)**: El sistema debe limpiar automáticamente precios con símbolos o textos de moneda (`"S/ 10,50"`, `"10.5 PEN"`, `"PEN 10.50"`), aceptar coma o punto decimal, redondear decimales largos a 2 decimales (`half-up`), colapsar espacios y normalizar mayúsculas/minúsculas de textos. Cuando la clasificación (condición de venta) no viene en el archivo o está vacía, debe guardarse `"No especificada"`, sin inferir ni inventar si requiere receta. Cuando falta `Presentación` pero existen `Unidades por envase` (y/o `Forma farmacéutica`), se compone una presentación determinista (p. ej. `tableta x 10` o `envase x 10`) para preservar la unicidad de envases distintos.
- **IMP34-FR-006 (Confirmación de columnas y perfiles)**: Antes de mostrar o ejecutar la vista previa de filas, la interfaz debe presentar claramente qué columna del archivo se entendió como qué campo (incluidos los campos opcionales y moneda detectada), permitir corregirlo manualmente y reutilizar los perfiles de importación compatibles guardados por la farmacia.
- **IMP34-FR-007 (Ayuda opcional de Gemini bajo puerto propio)**: Cuando el detector determinista marque campos obligatorios como ambiguos o faltantes (y nunca cuando el mapeo determinista esté completo), un puerto propio del módulo `inventario` (independiente del módulo `asistente-ia`) puede consultar opcionalmente a Gemini si el interruptor está habilitado (`mock` por defecto, US$0).
- **IMP34-FR-008 (Privacidad y validación de Gemini)**: La consulta opcional a Gemini solo puede enviar encabezados y hasta 5 valores de ejemplo por columna de máximo 40 caracteres; en columnas detectadas o sospechosas de precio, cantidad, moneda, farmacia, código o contacto debe enviar únicamente el encabezado y nunca correos electrónicos, teléfonos ni datos personales. La respuesta debe validarse contra los encabezados reales del archivo (descartando columnas inexistentes o asignaciones duplicadas), usar timeout acotado, cuotas diarias compartidas en Redis y fallback automático al detector determinista. Las pruebas deben usar transporte simulado sin llamadas reales.

#### Incremento `034b` — Carga directa y panel del administrador

- **IMP34-FR-009 (Autorización estricta en base de datos)**: Solo el `DUEÑO` de la farmacia activa o un `TRABAJADOR` con la delegación activa `inventory.import.confirm` puede ejecutar vista previa directa e importación directa. La validación se aplica en las funciones y políticas RLS de PostgreSQL (además de la capa de aplicación), nunca únicamente en frontend. Cualquier otro rol o farmacia ajena recibe rechazo.
- **IMP34-FR-010 (Vista previa directa de solo lectura)**: La vista previa directa analiza todo el archivo contra el catálogo y el inventario actual de la farmacia sin escribir filas definitivas ni modificar stock o catálogo. Clasifica cada fila en `Nuevo`, `Se actualizará`, `Sin cambios` o `Excluida` (con motivo legible: valor inválido, moneda no admitida, fila repetida, producto desactivado por administración o conflicto con reservas abiertas `stock_excel < cantidad_comprometida`), y reporta conteos totales incluyendo cuántos productos nuevos se crearán en el catálogo.
- **IMP34-FR-011 (Confirmación única y exclusiones confirmadas)**: La pantalla de importación ofrece un único botón de acción final `"Importar al inventario"`. Si existen filas excluidas (inválidas, repetidas, producto desactivado o conflicto de reserva), el sistema debe mostrar su listado/motivo y exigir confirmación explícita del usuario antes de excluirlas y aplicar el resto de filas válidas. Un archivo con únicamente filas excluidas no puede importarse.
- **IMP34-FR-012 (Alta de catálogo y actualización de inventario)**: Al ejecutar `"Importar al inventario"`: (a) los productos inexistentes en `f02.medicamento` se crean como `ACTIVO` asociados a la importación de origen y entran al inventario de la farmacia; (b) los productos existentes `ACTIVO` se reutilizan y actualizan precio y stock físico en el inventario de la farmacia; (c) los productos no incluidos en el Excel permanecen intactos; (d) las filas en conflicto de reserva (`stock_excel < cantidad_comprometida`) o desactivadas nunca se modifican.
- **IMP34-FR-013 (Estado `"Por completar"` sin principio activo)**: Si un producto nuevo se importa sin principio activo válido, se crea en catálogo con `principio_activo = NULL`, entra al inventario de la farmacia etiquetado como `"Por completar"` y permanece excluido de la búsqueda pública F03/F07. Si en una importación posterior de esa u otra farmacia ese mismo producto llega con `principio_activo`, el catálogo actualiza su `principio_activo` automáticamente sin duplicar el producto y lo habilita para búsqueda pública.
- **IMP34-FR-014 (Límite de lote, atomicidad e idempotencia)**: Cada importación directa admite hasta 1 000 productos nuevos en el catálogo por lote (manteniendo hasta 5 000 filas totales por archivo). La aplicación del lote válido es atómica en una transacción PostgreSQL e idempotente mediante `Idempotency-Key` por farmacia: ante fallo transitorio y reintento con la misma clave o reenvío, no se duplican registros en catálogo, inventario ni movimientos.
- **IMP34-FR-015 (Conservación de caché, RLS, movimientos e historial)**: Cada cambio efectivo en inventario registra movimiento en `f02.movimiento` con `actor_usuario_id` responsable, cantidades y precios anterior/nuevo y motivo; tras el `COMMIT`, se invalida la caché Redis de búsqueda pública (`SearchInvalidator`). Todas las propuestas históricas de F02.2 se conservan accesibles como historial sin pérdida de datos.
- **IMP34-FR-016 (Panel del administrador — listado de importaciones)**: El administrador de plataforma (con 2FA verificado y sin conflicto de membresía con la farmacia) puede consultar el historial de importaciones mostrando farmacia, fecha, usuario responsable, conteos de agregados, actualizados, sin cambios y excluidos, y el detalle de productos nuevos creados en el catálogo. La respuesta y la base de datos garantizan que nunca se expongan precios ni existencias de la farmacia.
- **IMP34-FR-017 (Panel del administrador — desactivar producto)**: El administrador de plataforma puede ejecutar `"Desactivar producto"` con motivo obligatorio sobre productos erróneos del catálogo. El producto pasa a `INACTIVO` registrando auditoría inmutable (quién, cuándo y motivo), sale inmediatamente de la búsqueda pública (tras invalidar caché), queda bloqueado en BD para nuevas reservas (`f04.reserve_stock`) y no puede reactivarse ni modificarse por reimportaciones posteriores.

### Key Entities

- **Importación directa (`f02.importacion`)**: Registro de lote por farmacia y usuario con modo (`CONCILIACION` o `DIRECTA`), clave de idempotencia, estado y conteos agregados (`agregados`, `actualizados`, `sin_cambios`, `excluidas`, `conflictos_reserva`, `nuevos_catalogo`), sin almacenar el archivo binario ni precios/stock visibles al administrador.
- **Producto de catálogo (`f02.medicamento`)**: Ficha compartida normalizada por identidad (`nombre`, `concentracion`, `presentacion`, `forma_farmaceutica`, `clasificacion`, `laboratorio`, `marca`), con `principio_activo` opcional (`NULL` = `"Por completar"`), `origen_importacion_id` trazable y estado (`ACTIVO` / `INACTIVO`) con auditoría de desactivación.
- **Auditoría de estado de producto (`f02.medicamento_estado_auditoria`)**: Registro inmutable de desactivaciones ejecutadas por administradores de plataforma (actor, fecha, motivo, correlación).
- **Consejero opcional de columnas (`ColumnMappingAdvisorPort`)**: Puerto independiente en `inventario` con proveedor `Mock` por defecto y adaptador `Gemini` opcional con sanitización y cuota diaria Redis.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **IMP34-SC-001**: 100 % de las hojas y 1 000 filas de producto del archivo sintético equivalente a `FAR001` (etiquetas `x:` y ruta `/xl/tables/table1.xml`), así como `farma.xlsx` y archivos `.csv` UTF-8, se leen y analizan sin error 400.
- **IMP34-SC-002**: El detector determinista mapea correctamente el archivo sintético tipo `FAR001` en 0 llamadas externas (costo US$0) preservando las 1 000 combinaciones únicas de producto mediante `Unidades por envase`.
- **IMP34-SC-003**: Ante 4 escenarios simulados de Gemini (respuesta válida, inválida, caída/timeout y cuota Redis agotada), el 100 % de las respuestas inválidas o fallos caen al detector determinista sin error 500 y sin filtrar precios, cantidades ni PII en la petición saliente.
- **IMP34-SC-004**: 100 % de intentos de carga directa por roles no autorizados (trabajador sin `inventory.import.confirm`, dueño de otra farmacia o usuario ajeno) son rechazados por PostgreSQL RLS/funciones.
- **IMP34-SC-005**: Un reintento tras fallo o doble envío con la misma `Idempotency-Key` produce exactamente 0 duplicados en catálogo, inventario y movimientos.
- **IMP34-SC-006**: Lotes con >1 000 productos nuevos al catálogo se rechazan atómicamente con 0 inserciones parciales; filas con stock menor al comprometido (`CONFLICTO_RESERVA`) mantienen el inventario intacto en el 100 % de los casos.
- **IMP34-SC-007**: La vista de importaciones del administrador muestra 0 campos de precio o stock y un producto desactivado desaparece de la búsqueda pública, rechaza el 100 % de intentos nuevos de reserva y permanece `INACTIVO` tras reimportar el mismo archivo.

---

## Assumptions

- La moneda operativa de FarmaFind es soles peruanos (`PEN`); archivos con columna `Moneda` cuyo valor sea `PEN`, `S/`, `SOL` o `SOLES` (o vacía) son compatibles, mientras monedas extranjeras (`USD`, `EUR`, etc.) se excluyen por fila con motivo claro.
- Cuando un archivo no incluye columna de `clasificacion` ni condición de venta, se asigna `"No especificada"` en minúsculas normalizadas (`no especificada`) para cumplir el modelo del catálogo sin asumir venta libre ni con receta.
- La regla constitucional histórica que exige bloqueo total del archivo ante cualquier fila inválida o no conciliada se actualizará únicamente cuando Andre apruebe `propuesta-enmienda-constitution.md` (v3.0.0) antes de implementar `034b`.

---

## Decisiones tomadas y dudas abiertas para Andre

### Decisiones técnicas tomadas en Etapa 1
1. **División en `034a` y `034b`**: Permite validar y entregar la lectura de `FAR001`, el detector determinista y el puerto opcional Gemini (`034a`) sin esperar SQL ni enmienda constitucional, y luego ejecutar `034b` tras aprobar la enmienda v3.0.0 y las dos propuestas SQL.
2. **Normalización OOXML sin dependencias nuevas**: Se implementa sobre los bytes ZIP en memoria usando `node:zlib` (sin añadir paquetes nuevos a `package.json`, evitando riesgos de auditoría de dependencias).
3. **Unicidad de `FAR001` con `Unidades por envase`**: En `FAR001_Vida_Salud.xlsx` se comprobó que `(Principio activo, Concentración, Forma farmacéutica)` produce solo 200 combinaciones únicas sobre 1 000 filas, mientras que incluir `Unidades por envase` produce exactamente 1 000 combinaciones únicas. Por ello `Unidades por envase` se reconoce como campo opcional y compone la `presentacion` (p. ej. `tableta x 10`) cuando el archivo no trae columna `Presentación`.
4. **Reutilización de `f02.catalogo_revisor` para el panel del administrador**: `bootstrap-platform-admin.mjs` ya concede `catalogo_revisor` al `ADMINISTRADOR_PLATAFORMA`, permitiendo auditar importaciones y desactivar productos con 2FA y separación de conflictos sin crear roles ni tablas de concesión adicionales en producción.

### Dudas para confirmación de Andre antes de Etapa 2
- **D-01 (Gemini capa gratuita en Perú y privacidad)**: Los términos vigentes de *Unpaid Services* de la API de Gemini indican que, fuera del EEE/Reino Unido/Suiza, Google puede usar entradas y salidas de la capa gratuita para mejorar modelos y permite revisión humana (desvinculada de cuenta/proyecto), advirtiendo no enviar datos sensibles o personales. ¿Confirmas: (a) excluir muestras también en columnas detectadas de farmacia, código, contacto o personas (enviar solo el encabezado), (b) mantener `FARMAFIND_IMPORT_AI_ADVISOR=mock` apagado por defecto y (c) si la cuota de importación debe compartir el límite diario global `ai` de Redis (`250` llamadas/día) o usar un sub-límite propio (p. ej. `50` llamadas/día)? *(Recomendación: sí a (a) y (b), y sub-límite propio de `50`/día dentro del mismo `RedisDailyQuotaStore` para que las importaciones no agoten la cuota del asistente).*
- **D-02 (Rol `ADMINISTRADOR` de farmacia)**: La especificación pide que puedan importar directo el `DUEÑO` y los trabajadores con permiso `inventory.import.confirm` delegado, y que los demás roles no. ¿Confirmas excluir explícitamente al rol `ADMINISTRADOR` de farmacia en `f02.can_direct_import` (solo `DUENO` y `TRABAJADOR` con `inventory.import.confirm`), o debe poder importar si tiene dicha delegación? *(Recomendación: mantener literal la regla — solo `DUENO` y `TRABAJADOR` con `inventory.import.confirm` delegado).*
- **D-03 (Presentación compuesta desde `Unidades por envase`)**: Cuando un archivo trae `Unidades por envase` (ej. `10`) y `Forma farmacéutica` (ej. `tableta`) pero no columna `Presentación`, ¿confirmas componer `tableta x 10` (o `envase x 10` si falta forma) para distinguir presentaciones y evitar 800 falsos duplicados en `FAR001`? *(Recomendación: sí).*
- **D-04 (Secuencia de aprobación)**: ¿Deseas aprobar primero `034a` para implementarlo de inmediato, o aprobar también ahora la enmienda constitucional v3.0.0 y las propuestas SQL para avanzar de corrido con `034a` + `034b`?
