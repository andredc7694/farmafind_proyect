# Feature Specification: Venta por envase, fracción y unidad

**Feature Branch**: `feat/036-venta-fraccionada`  
**Created**: 2026-12-09  
**Status**: Draft (Etapa `036a` — solo documentación, pendiente de aprobación de Andre)  
**Input**: Venta por envase, fracción y unidad con nombres automáticos según `forma_farmaceutica`, columnas opcionales en Excel y detector inteligente, precio siempre fijado por la farmacia + precio unitario de referencia solo para comparar y ordenar, mínimo por unidad editable en tabletas/cápsulas (S/ 2.50 por defecto), avisos no bloqueantes, stock guardado en unidades base y mostrado desglosado, reservas por nivel y cantidad, búsqueda pública y comparación de FarmaIA ordenadas por precio unitario de referencia, y migración verificada de datos existentes.

## División en dos etapas de implementación

Tras la aprobación de esta etapa documental (`036a`), la implementación se divide en **dos etapas secuenciales**:

1. **Etapa `036b` — Importación, inventario, configuración de mínimo, migración de datos y unificación de escritores de stock**
   - **Incluye**: US1 (matriz de niveles por `forma_farmaceutica`, detección de sinónimos en Excel, vista previa con avisos no bloqueantes, mínimo por unidad configurable por farmacia), US2 (almacenamiento de stock en unidad base, presentación desglosada «X cajas + Y tabletas», edición manual con los mismos datos, importación por conciliación, reemplazo de legados, worker de expiración, suspensión de farmacia `f025/020` y lectura de inventario en unidades base) y US6 (migración de datos existentes a solo envase en unidades base con verificación matemática en base efímera sobre copia de producción, incluyendo ensayo de suspensión con reservas activas).
   - **Regla de despliegue de `036b`**: las migraciones `f02/011`, `f04/012` y `f025/020` y **todo el código que escribe o lee stock** deben desplegarse juntos en el mismo release de `036b`, respaldados por una prueba automatizada que falle si algún escritor sigue operando en envases.
   - **Gobernanza previa requerida**: aprobación final de Andre sobre esta revisión de spec, plan, tasks y las 5 propuestas SQL de `sql/` (decisiones `D-01`–`D-05 = A` ya confirmadas el 2026-12-09; enmienda `v3.2.0` aprobada para aplicar al iniciar `036b`).

2. **Etapa `036c` — Reservas por nivel, búsqueda pública, FarmaIA y frontend**
   - **Incluye**: US3 (reservas por nivel y cantidad con descuento en unidades base, snapshot de precio del momento y validación estricta de stock suficiente y producto activo), US4 (búsqueda pública con solo las opciones disponibles con stock y orden/comparación por precio unitario de referencia), US5 (comparación de misma presentación en FarmaIA ordenada por precio unitario de referencia y mostrando opciones reales, sin tocar fichas ni reglas clínicas) y pantallas de frontend completas.
   - **Corte a producción**: los cambios de esquema y la conversión de datos existentes se despliegan a producción únicamente cuando `036b` y `036c` estén ambas integradas y verificadas, evitando cualquier estado intermedio con stock en unidades base sin soporte completo de búsqueda, reservas y frontend.

---

## Matriz normativa de niveles de venta por forma farmacéutica

Cada producto en el inventario de una farmacia puede ofrecer hasta **tres niveles de venta** cuyos nombres visibles los determina automáticamente el sistema según `forma_farmaceutica`:

| `forma_farmaceutica` | `ENVASE` (obligatorio) | `FRACCIÓN` (opcional, con $N$ unidades) | `UNIDAD` (opcional) | Mínimo por unidad (defecto S/ 2.50) |
|---|---|---|---|---|
| `tableta` | `caja` | `blíster` (permitida) | `tableta` (permitida) | Aplica |
| `capsula` | `caja` | `blíster` (permitida) | `cápsula` (permitida) | Aplica |
| `supositorio` | `caja` | `tira` (permitida) | `supositorio` (permitida) | No aplica |
| `ovulo` | `caja` | `tira` (permitida) | `óvulo` (permitida) | No aplica |
| `inyectable` | `caja` | No permitida | `ampolla` (permitida) | No aplica |
| `sobre` | `caja` | No permitida | `sobre` (permitida) | No aplica |
| `parche` | `caja` | No permitida | `parche` (permitida) | No aplica |
| `jarabe`, `suspension`, `solucion`, `gotas`, `spray`, `inhalador` | `frasco` | No permitida (solo envase) | No permitida (solo envase) | No aplica |
| `crema`, `gel`, `unguento` | `tubo` | No permitida (solo envase) | No permitida (solo envase) | No aplica |
| `''` (sin forma definida) | `envase` | No permitida (solo envase) | No permitida (solo envase) | No aplica |

---

## User Scenarios & Testing *(mandatory)*

### Etapa `036b`: Importación, inventario y migración de datos

#### User Story 1 - Importación Excel con columnas opcionales de fracción/unidad, sinónimos y avisos no bloqueantes (Priority: P1)

Como usuario autorizado de una farmacia (`DUEÑO`, o `ADMINISTRADOR`/`TRABAJADOR` con delegación `inventory.import.confirm`), quiero subir archivos Excel o CSV con o sin las columnas nuevas opcionales (`Unidades por fracción`, `Precio fracción`, `Precio unidad` y `Unidades sueltas en stock`), que el detector reconozca sus sinónimos habituales, que nunca invente precios de venta, que aplique mi mínimo configurado por unidad en tabletas y cápsulas y que muestre avisos claros sin bloquear las filas válidas.

**Why this priority**: La importación masiva es el canal principal con el que las farmacias cargan sus precios y existencias; debe soportar tanto archivos heredados tipo `FAR001` (solo envase) como plantillas nuevas con venta fraccionada sin generar fricción ni precios inventados.

**Independent Test**: Analizar y previsualizar tres archivos sintéticos: (a) un archivo tipo `FAR001` sin columnas nuevas (se acepta 100 % como solo envase), (b) un archivo con sinónimos (`Precio blíster`, `Precio x unidad`, `Tableta suelta`, `Unidades por blíster`, `Unidades sueltas`) que combina formas sólidas, inyectables, supositorios y jarabes, y (c) filas con precio unidad menor al mínimo (S/ 2.50), fracción más cara por unidad que unidad suelta, envase más caro por unidad que fracción, fracción con igual o más unidades que el envase y jarabe con precio de blíster/unidad. Verificar que el detector asigna cada columna, la vista previa emite los avisos exactos sin bloquear la carga y ningún precio se calcula automáticamente.

**Acceptance Scenarios**:

1. **Given** un archivo Excel equivalente a `FAR001` que no incluye las columnas opcionales de fracción, unidad ni unidades sueltas, **When** la farmacia lo analiza, previsualiza e importa, **Then** el sistema lo acepta como «solo envase», deduce `unidadesPorEnvase` para formas fraccionables (y fija `1` para formas líquidas/tópicas), convierte `Stock` (envases completos) a unidades base y guarda el inventario con cero regresiones sobre Spec 034.
2. **Given** un archivo con encabezados alternativos como `Precio blíster`, `Precio tira`, `Precio x unidad`, `Tableta suelta`, `Cant. por blíster`, `Sueltas en stock` junto a `Precio envase` y `Stock`, **When** se ejecuta el detector inteligente determinista, **Then** cada columna se asigna al campo correcto sin confundir `Precio envase` con `Precio unidad` ni `Stock` con `Unidades por envase` o `Unidades sueltas`, y el usuario puede revisar o ajustar el mapeo antes de la vista previa.
3. **Given** una fila de `tableta` o `capsula` cuyo `Precio unidad` es menor al mínimo configurado por la farmacia (S/ 2.50 por defecto), **When** se genera la vista previa y se confirma la importación, **Then** la vista previa muestra un aviso no bloqueante indicando que no se publicará por unidad por estar debajo del mínimo, pero el producto sí se importa con su envase (y fracción si corresponde).
4. **Given** filas con inconsistencias de precios o forma (fracción más cara por unidad que unidad suelta; envase más caro por unidad que fracción; fracción con igual o más unidades que el envase; forma líquida/tópica con precio de fracción o unidad; inyectable/sobre/parche con precio de fracción), **When** se genera la vista previa, **Then** cada caso produce un aviso claro que **no bloquea** el resto del archivo; en formas donde fracción o unidad no aplican, esos valores se ignoran y se avisa.

---

#### User Story 2 - Stock en unidad base, desglose legible, edición manual y mínimo editable por farmacia (Priority: P1)

Como responsable de inventario de una farmacia, quiero que el stock se guarde internamente en la unidad más pequeña, pero verlo y editarlo manualmente de forma natural («23 cajas + 7 tabletas», precios de envase/fracción/unidad y unidades por envase/fracción), y poder editar el mínimo por unidad de mi farmacia para tabletas y cápsulas, siempre respetando el stock ya comprometido por reservas activas.

**Why this priority**: Las farmacias operan mentalmente en cajas y unidades sueltas, pero la contabilidad exacta sin pérdidas por redondeo exige almacenar la unidad más pequeña; además cada farmacia define su propia política comercial para el mínimo de venta por unidad.

**Independent Test**: Cargar un producto `tableta x 100` con `23` cajas y `7` tabletas sueltas (total `2307` unidades base), verificar que se muestre como `"23 cajas + 7 tabletas"`, editar manualmente precios de fracción/unidad y stock verificando el rechazo ante un valor menor al comprometido, y cambiar el mínimo por unidad de la farmacia (p. ej. de S/ 2.50 a S/ 3.00) verificando su aislamiento RLS frente a otra farmacia.

**Acceptance Scenarios**:

1. **Given** un producto `tableta` con `100` unidades por envase, `23` cajas completas y `7` unidades sueltas, **When** se guarda por importación o edición manual, **Then** el sistema almacena `2307` unidades base y lo muestra en inventario como `"23 cajas + 7 tabletas"` (y para formas solo envase como `jarabe`, como `"23 frascos"`).
2. **Given** la pantalla de inventario propio de una farmacia, **When** un usuario con permiso `inventory.write` abre la edición manual de un producto, **Then** puede actualizar envases completos, unidades sueltas, unidades por envase, unidades por fracción y precios de envase, fracción y unidad (solo los niveles permitidos para esa `forma_farmaceutica`), visualizando en tiempo real los avisos no bloqueantes y registrando un movimiento auditable al guardar.
3. **Given** un producto con `250` unidades base comprometidas en reservas activas, **When** el usuario intenta guardar por importación o edición manual un stock físico total menor a `250` unidades base (p. ej. `2 cajas + 0 tabletas = 200`), **Then** el sistema rechaza el cambio (conflicto de reserva) sin alterar stock ni compromisos existentes.
4. **Given** una farmacia activa con mínimo por unidad por defecto de `S/ 2.50`, **When** el usuario autorizado (ver `D-01`) actualiza el mínimo de su farmacia (p. ej. a `S/ 1.50` o `S/ 3.50`), **Then** el cambio aplica únicamente a su farmacia (aislado por RLS), invalida la caché de búsqueda pública y se refleja inmediatamente en validaciones y publicación de venta por unidad para `tableta` y `capsula`.

---

#### User Story 6 - Migración segura y verificada de datos existentes a unidades base (Priority: P1)

Como operador responsable de FarmaFind en producción, quiero convertir todos los productos existentes del inventario y las reservas abiertas a unidades base dejando todos los productos como «solo envase», con una verificación matemática automatizada de que disponible, físico y comprometido equivalen exactamente a los valores previos en todas las farmacias antes de dar por válida la migración.

**Why this priority**: FarmaFind ya está en producción; cualquier error al convertir stock o reservas existentes causaría descalces de inventario o pérdida de integridad en reservas activas.

**Independent Test**: Restaurar una copia anónima o respaldo real de producción en una base PostgreSQL efímera (nunca sobre producción ni DEMO), ejecutar la migración en el orden oficial (`f01 -> f02 -> f03 -> f04 -> f05 -> f07 -> f025`) y comprobar que la verificación interna y el reporte post-migración confirman `0` diferencias en físico, comprometido y disponible por producto y por farmacia, `0` formas líquidas/tópicas con factor mayor a `1` y `100 %` de productos en modo solo envase.

**Acceptance Scenarios**:

1. **Given** inventario y reservas existentes en formato previo (expresados en envases), **When** se ejecuta la migración de datos en una transacción atómica, **Then** todos los productos quedan en modo solo envase (`precio_fraccion` y `precio_unidad` nulos), `unidades_por_envase` se deduce de `presentacion` solo para formas fraccionables (p. ej. `"tableta x 100"` -> `100`; si no se puede deducir o es forma líquida/tópica -> `1`), y `cantidad_fisica`, `cantidad_comprometida` y las reservas se escalan exactamente por ese factor.
2. **Given** cualquier discrepancia en la verificación post-conversión (diferencia en físico/comprometido/disponible por fila o por farmacia, o descalce entre `cantidad_comprometida` y suma de `unidades_base` de reservas `PENDIENTE`/`CONFIRMADA`), **When** finaliza el bloque de migración, **Then** la transacción se revierte completamente sin dejar cambios parciales.

---

### Etapa `036c`: Reservas, búsqueda pública, FarmaIA y frontend

#### User Story 3 - Reservas por nivel de venta y cantidad con descuento exacto en unidades base (Priority: P1)

Como cliente autenticado, quiero elegir el nivel de venta disponible (`caja`/`frasco`/`tubo`, `blíster`/`tira` o `tableta`/`cápsula`/`ampolla`/`sobre`/`supositorio`/`óvulo`/`parche`) y la cantidad deseada al crear una reserva, viendo solo las opciones que la farmacia vende y que tienen stock suficiente, y que la reserva conserve el precio vigente de ese momento y comprometa las unidades base exactas.

**Why this priority**: Cierra el ciclo transaccional de venta fraccionada manteniendo consistencia concurrente (DA02) y sin romper las reglas históricas de reservas (PENDIENTE/CONFIRMADA/ENTREGADA/CANCELADA/EXPIRADA).

**Independent Test**: Crear reservas concurrentes sobre el mismo producto con distintos niveles (envase, fracción y unidad), verificar que la suma comprometida nunca supera el stock físico en unidades base, que el precio del momento queda inmutable aunque la farmacia cambie precios después, y que entregar, cancelar o expirar libera o descuenta exactamente `unidades_base`.

**Acceptance Scenarios**:

1. **Given** un producto `tableta x 100` en una farmacia con `120` tabletas disponibles que vende caja (S/ 25.00), blíster x 10 (S/ 3.00) y tableta (S/ 2.50), **When** un cliente abre la pantalla de reserva, **Then** ve las 3 opciones con sus etiquetas automáticas y precios reales; si solo quedaran `15` tabletas disponibles, ve únicamente `blíster` y `tableta` (no `caja`, por stock insuficiente).
2. **Given** un cliente que reserva `2` blísters x 10 a `S/ 3.00` cada uno, **When** se confirma la creación de la reserva, **Then** se comprometen exactamente `20` unidades base en el inventario de esa farmacia, la reserva guarda inmutablemente `nivel = FRACCION`, `cantidad = 2`, `unidades_base = 20`, `precio_nivel = S/ 3.00` y `precio_total = S/ 6.00`, y un cambio posterior de precio de la farmacia no altera el monto guardado en esa reserva.
3. **Given** una reserva en estado `PENDIENTE` o `CONFIRMADA`, **When** se entrega (`ENTREGADA`), se cancela (`CANCELADA`) o expira por el worker (`EXPIRADA`), **Then** se descuentan o liberan exactamente las `unidades_base` comprometidas, una sola vez; cualquier intento de reservar un producto `INACTIVO`, un nivel no permitido por `forma_farmaceutica`, un nivel no publicado por la farmacia o una farmacia inactiva/ajena es rechazado en base de datos.

---

#### User Story 4 - Búsqueda pública con opciones reales publicadas y ordenamiento por precio unitario de referencia (Priority: P1)

Como ciudadano que busca medicamentos sin iniciar sesión, quiero ver en cada tarjeta únicamente las opciones reales que vende cada farmacia con stock suficiente y poder ordenar y comparar por «precio unitario de referencia» (claramente rotulado como referencial), sin exponer cantidades privadas de inventario.

**Why this priority**: Permite comparar de forma justa una farmacia que vende caja x 100 con otra que vende caja x 20 o blíster x 10, evitando confusiones y respetando que el precio de venta siempre es el que fijó la farmacia.

**Independent Test**: Buscar un principio activo con tres farmacias (una solo caja x 100 a S/ 20.00 -> ref. S/ 0.20/tab; otra caja x 20 a S/ 6.00 + blíster x 10 a S/ 3.50 -> ref. S/ 0.30/tab; otra con 5 tabletas sueltas en stock vendiendo solo caja x 100 -> NO aparece porque no tiene stock suficiente para su única opción publicada). Verificar orden `precio_asc`, etiquetas visibles, aviso referencial y ausencia total de conteos de stock privado en la respuesta HTTP.

**Acceptance Scenarios**:

1. **Given** varias farmacias activas con el mismo medicamento en presentaciones distintas, **When** el cliente busca y ordena por menor o mayor precio, **Then** el orden se calcula usando el «precio unitario de referencia» mínimo entre las opciones publicadas con stock de cada farmacia, y cada tarjeta muestra las opciones reales con sus precios exactos (p. ej. `Caja x 100: S/ 20.00`, `Blíster x 10: S/ 3.00`) más la etiqueta clara `Precio unitario de referencia: S/ 0.20 / tableta (solo referencia)`.
2. **Given** un producto cuyo stock disponible es `50` tabletas en una farmacia que vende únicamente por caja x `100` (sin fracción ni unidad habilitadas), **When** se ejecuta una búsqueda pública, **Then** esa oferta **no aparece** porque ninguna opción publicada tiene stock suficiente.
3. **Given** un producto «Por completar» (sin principio activo) o desactivado (`INACTIVO`), **When** se consulta la búsqueda pública, **Then** permanece completamente oculto (sin regresiones sobre Spec 034), y la respuesta nunca incluye `cantidadFisica`, `cantidadComprometida` ni `disponible`.

---

#### User Story 5 - Comparación de FarmaIA ordenada por precio unitario de referencia con opciones reales (Priority: P2)

Como usuario que consulta a FarmaIA por precios o comparación de misma presentación, quiero que FarmaIA ordene las ofertas por precio unitario de referencia y muestre las opciones reales publicadas por cada farmacia, manteniendo intactas las fichas revisadas y todas las reglas clínicas de Spec 035.

**Why this priority**: Asegura coherencia entre la búsqueda pública y el asistente informativo cuando existen envases de distinto tamaño, sin reabrir el alcance clínico aprobado en Spec 035.

**Independent Test**: Preguntar a FarmaIA por precios o comparación de misma presentación de un medicamento con ofertas en caja x 100 vs caja x 20 + blíster; comprobar que ordena por precio unitario de referencia, muestra en las tarjetas las opciones reales y el carácter referencial del precio unitario, y que toda la batería clínica y de fichas de Spec 035 sigue pasando sin cambios.

**Acceptance Scenarios**:

1. **Given** ofertas públicas activas de la misma presentación (mismo principio activo, concentración y `forma_farmaceutica`) con distintos tamaños de envase y opciones de fracción/unidad, **When** FarmaIA construye la comparación de misma presentación o respuesta de precios, **Then** ordena de menor a mayor por precio unitario de referencia y muestra las opciones reales publicadas por cada farmacia (sin inventar precios).
2. **Given** cualquier consulta educativa, síntoma común, emergencia o rechazo clínico cubierto por Spec 035, **When** el usuario conversa con FarmaIA, **Then** las fichas revisadas, la política clínica de 3 niveles, el chequeo automático y los límites clínicos funcionan exactamente igual que antes.

---

### Edge Cases

- **Producto solo-envase con residuo de unidades sueltas**: si una farmacia desactiva posteriormente la venta por unidad/fracción quedando `25` tabletas disponibles en una caja x `100`, no tiene stock suficiente para vender una caja (`25 < 100`), por lo que la oferta desaparece de búsqueda pública y rechaza reservas de envase hasta reponer stock o reactivar fracción/unidad.
- **Forma líquida o tópica con `Unidades por envase` en Excel (ej. `120` para 120 ml)**: para formas solo envase (`jarabe`, `suspension`, `solucion`, `gotas`, `crema`, `gel`, `unguento`, `spray`, `inhalador`, `''`), `unidadesPorEnvase` es siempre `1` para evitar multiplicar frascos por mililitros.
- **Excel antiguo con columna única `"Precio unitario"`**: si el archivo no tiene otra columna de precio de envase (`Precio envase`, `Precio caja`, `Precio`, `PVP`), `"Precio unitario"` sigue sirviendo como `precioReferencial` (compatibilidad hacia atrás con F02.1/034); cuando sí existe una columna de precio de envase, `"Precio unitario"` / `"Precio unidad"` se asigna a `precioUnidad`.
- **Precio fracción sin `Unidades por fracción` (o `< 2`)**: no bloquea la importación del envase; se ignora la fracción y se emite aviso no bloqueante.
- **Unidades sueltas mayores o iguales a `Unidades por envase` en Excel o edición manual** (p. ej. `2` cajas y `150` sueltas en caja x `100`): se suman limpiamente a unidades base (`2 * 100 + 150 = 350`) y se muestran normalizadas como `"3 cajas + 50 tabletas"`.
- **Cambio de mínimo por unidad con productos ya cargados**: si una farmacia sube su mínimo (p. ej. de S/ 2.50 a S/ 4.00), las tabletas/cápsulas con precio unidad < S/ 4.00 dejan de publicarse por unidad en búsqueda pública y rechazan nuevas reservas por unidad sin perder sus demás niveles (ver `D-04`).
- **Reservas concurrentes mezclando niveles**: 100 solicitudes simultáneas (ej. algunas por caja, otras por blíster, otras por tableta) sobre el mismo registro de inventario compiten por el mismo bloqueo de fila `FOR UPDATE`; el total de `unidades_base` comprometidas jamás excede `cantidad_fisica`.
- **Cambio de `unidadesPorEnvase` en edición manual con reservas abiertas**: las reservas activas ya guardan sus `unidades_base` inmutables; la edición manual solo permite guardar si el nuevo total en unidades base es mayor o igual a `cantidad_comprometida`, sin alterar las reservas existentes.
- **Panel administrativo**: en ningún endpoint o consulta de administración de plataforma (`list_admin_imports`, auditoría de catálogo) se exponen precios (de ningún nivel), mínimo de farmacia ni existencias.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema DEBE soportar hasta tres niveles de venta por producto en el inventario de cada farmacia: `ENVASE` (obligatorio), `FRACCION` (opcional, con $N \ge 2$ unidades) y `UNIDAD` (opcional).
- **FR-002**: El sistema DEBE determinar automáticamente las etiquetas visibles de cada nivel y los niveles permitidos a partir de `forma_farmaceutica` según la matriz normativa (tableta/cápsula: caja, blíster, tableta/cápsula; supositorio/óvulo: caja, tira, supositorio/óvulo; inyectable/sobre/parche: caja y ampolla/sobre/parche; líquidas/tópicas/spray/inhalador/sin forma: solo envase con etiqueta frasco, tubo o envase).
- **FR-003**: La importación de Excel/CSV DEBE aceptar cuatro columnas nuevas opcionales: `Unidades por fracción`, `Precio fracción`, `Precio unidad` y `Unidades sueltas en stock`; la columna `Stock` DEBE seguir significando envases completos y un archivo sin estas columnas (como `FAR001`) DEBE aceptarse íntegramente como «solo envase».
- **FR-004**: El detector inteligente determinista DEBE reconocer sinónimos habituales de las nuevas columnas (p. ej. `precio blíster`, `precio tira`, `precio x unidad`, `precio unidad`, `tableta suelta`, `unidades por blíster`, `unidades sueltas`) sin romper la detección de archivos heredados y manteniendo envío solo de encabezados (cero muestras) si se usa el consejero opcional.
- **FR-005**: El sistema NUNCA DEBE calcular ni inventar un precio de venta para envase, fracción o unidad; únicamente DEBE publicar los precios explícitamente definidos por la farmacia.
- **FR-006**: El sistema DEBE calcular aparte un «precio unitario de referencia» exclusivamente para ordenar y comparar ofertas, correspondiente al menor precio por unidad base entre las opciones publicadas con stock suficiente de esa farmacia, rotulado siempre como referencial.
- **FR-007**: El sistema DEBE aplicar un precio mínimo por unidad para `tableta` y `capsula` con valor por defecto de `S/ 2.50` (`250` céntimos), configurable por cada farmacia en su propio ámbito aislado por RLS.
- **FR-008**: Si una farmacia ingresa un `Precio unidad` inferior a su mínimo vigente en `tableta` o `capsula`, el sistema NO DEBE publicar la venta por unidad, DEBE mostrar un aviso en la vista previa o formulario y NO DEBE bloquear el guardado del envase ni de la fracción.
- **FR-009**: El sistema DEBE emitir avisos claros **no bloqueantes** en vista previa e inventario cuando: (a) la fracción resulte más cara por unidad que la unidad suelta; (b) el envase resulte más caro por unidad que la fracción; (c) la fracción tenga igual o más unidades que el envase (ver `D-02`); (d) una forma líquida/tópica/sin forma incluya precio de fracción/unidad o unidades sueltas (se ignoran y se avisa); o (e) inyectable/sobre/parche incluya datos de fracción (se ignoran y se avisa).
- **FR-010**: El sistema DEBE almacenar el stock físico y comprometido en la unidad base más pequeña (`envases * unidadesPorEnvase + unidadesSueltas`) y mostrarlo desglosado en lenguaje natural según `forma_farmaceutica` (p. ej. `"23 cajas + 7 tabletas"`, `"15 frascos"`).
- **FR-011**: La pantalla de inventario manual DEBE permitir editar los mismos campos de niveles de venta, precios, unidades por envase/fracción y stock desglosado (envases + sueltas), registrando movimiento auditable e invalidando la caché de búsqueda tras el commit.
- **FR-012**: El sistema DEBE validar que cualquier cambio de stock por importación o edición manual mantenga `cantidad_fisica >= cantidad_comprometida` en unidades base; si es menor, la fila se excluye por `CONFLICTO_RESERVA` en importación o se rechaza en edición manual sin pisar compromisos.
- **FR-013**: Al crear una reserva, el cliente DEBE elegir el nivel de venta (`ENVASE`, `FRACCION` o `UNIDAD`) y la cantidad entera positiva; si no se especifica nivel en llamadas heredadas, se asume `ENVASE`.
- **FR-014**: El sistema DEBE ofrecer y permitir reservar únicamente niveles autorizados para la `forma_farmaceutica`, publicados por la farmacia (respetando el mínimo vigente en tableta/cápsula), con stock disponible suficiente (`disponible_base >= cantidad * factor_nivel`) y sobre productos `ACTIVO` de farmacias `ACTIVA`.
- **FR-015**: Al crearse una reserva, el sistema DEBE comprometer atómicamente `unidades_base = cantidad * factor_nivel` bajo bloqueo transaccional y guardar de forma inmutable en la reserva el nivel, etiqueta, factor, `unidades_base`, precio por nivel del momento y precio total del momento.
- **FR-016**: La entrega, cancelación, expiración automática (`PgExpirationWorker`) y suspensión administrativa de farmacias (`f025.suspend_pharmacy`) DEBEN descontar o liberar exactamente `unidades_base` una sola vez, conservando todas las transiciones terminales, permisos y aislamiento RLS vigentes.
- **FR-022**: **Todos los escritores y lectores privados de stock** del sistema (importación directa, importación por conciliación `reconcileImportRows`/`ConfirmImport`, edición manual `reviewInventory`/`PgInventoryRepository.review`, reemplazo de legados `replaceLegacy`, creación/cierre de reservas `f04.reserve_stock_level`/`f04.close_reservation_stock`, worker de expiración `PgExpirationWorker`, suspensión de farmacia `f025.suspend_pharmacy` y lectura/resumen de inventario) DEBEN operar de forma uniforme en **unidades base** y desplegarse conjuntamente en `036b`, respaldados por una prueba automatizada que falle si cualquier escritor vuelve a escribir o descontar envases en lugar de unidades base.
- **FR-017**: La búsqueda pública DEBE exponer por cada oferta únicamente las opciones de venta publicadas con stock suficiente (etiqueta, unidades por nivel, precio real de la farmacia y precio unitario referencial) y ordenar por «precio unitario de referencia» cuando el cliente ordene por precio, sin exponer jamás cantidades privadas de stock.
- **FR-018**: Si ninguna opción publicada de un producto tiene stock suficiente en una farmacia, la oferta NO DEBE aparecer en la búsqueda pública ni en la consulta de opciones reservables.
- **FR-019**: FarmaIA DEBE ordenar la comparación de misma presentación (y respuestas de precios) por «precio unitario de referencia» y mostrar en sus tarjetas las opciones reales publicadas por cada farmacia, sin modificar fichas aprobadas ni reglas clínicas de Spec 035.
- **FR-020**: La migración de datos existentes DEBE convertir todos los productos actuales a solo envase, deducir `unidades_por_envase` de `presentacion` solo para formas fraccionables (en caso contrario `1`), convertir stock físico, comprometido y reservas a unidades base en una operación atómica y ejecutar una verificación automática que falle y revierta si cambia físico, comprometido o disponible equivalente en cualquier producto o farmacia.
- **FR-021**: El administrador de plataforma NO DEBE ver precios (de ningún nivel), mínimo de farmacia ni existencias; la importación directa, estado `"Por completar"`, desactivación irreversible por reimportación, ausencia de pagos en línea y costo US\$0 DEBEN permanecer intactos.

### Key Entities

- **Configuración de venta de farmacia**: Parámetro por farmacia que almacena `precio_minimo_unidad_centavos` (defecto `250`, aplicable a `tableta` y `capsula`), responsable y fecha de última modificación, aislado por RLS.
- **Inventario por producto y farmacia**: Existencia privada de un medicamento en una farmacia, con stock físico y comprometido expresados en unidades base, `unidades_por_envase`, precio de envase obligatorio y configuración opcional de fracción (`unidades_por_fraccion`, `precio_fraccion_centavos`) y unidad (`precio_unidad_centavos`).
- **Opción de venta publicada (proyección pública)**: Representación de solo lectura de un nivel habilitado y con stock suficiente (`ENVASE`, `FRACCION` o `UNIDAD`) con su etiqueta automática, factor en unidades base, precio real fijado por la farmacia y precio unitario de referencia, sin conteos de stock.
- **Reserva por nivel**: Compromiso temporal de stock de un cliente en una farmacia que registra inmutablemente `nivel_venta`, `etiqueta_nivel`, `cantidad` (en ese nivel), `factor_unidades_base`, `unidades_base` comprometidas, `precio_nivel_centavos` y `precio_total_centavos` vigentes al momento de la solicitud.
- **Movimiento de inventario**: Registro inmutable de cambios de stock/precio que conserva la escala (`ENVASE` para registros históricos previos a 036; `BASE` con `unidades_por_envase` para registros nuevos) para garantizar trazabilidad sin reescribir historia.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de archivos compatibles con Spec 034 sin columnas nuevas (incluido el fixture equivalente a `FAR001` de 1 000 filas) se analizan e importan sin errores como «solo envase», con 0 regresiones en las pruebas de Spec 034.
- **SC-002**: El 100 % de las 16 formas farmacéuticas del catálogo (más forma vacía) resuelven exactamente sus etiquetas y niveles permitidos según la matriz normativa, ignorando con aviso todo dato de fracción o unidad en formas no aplicables.
- **SC-003**: El 100 % de las filas con `Precio unidad` inferior al mínimo de la farmacia en `tableta`/`capsula` quedan sin publicación por unidad, emiten aviso en vista previa y no impiden guardar envase ni fracción.
- **SC-004**: El 100 % de las pruebas de migración de datos sobre copia de producción en base efímera verifican `0` diferencias en físico, comprometido y disponible equivalente en todas las farmacias y `0` descalces entre `cantidad_comprometida` y reservas abiertas.
- **SC-005**: Bajo 100 solicitudes concurrentes de reserva combinando niveles (`ENVASE`, `FRACCION`, `UNIDAD`) sobre un stock acotado, el sistema produce `0` sobreasignaciones y `0` saldos negativos (`cantidad_fisica >= cantidad_comprometida` en el 100 % de ejecuciones).
- **SC-006**: El 100 % de intentos de acceso cruzado entre farmacias (lectura/edición de inventario, mínimo por unidad o reservas ajenas) o exposición de precios/stock al administrador de plataforma son rechazados (0 fugas RLS).
- **SC-007**: El 100 % de respuestas de búsqueda pública y FarmaIA omiten cantidades privadas de stock, muestran únicamente opciones con stock suficiente, ordenan comparaciones por precio unitario de referencia y mantienen en verde el 100 % de las pruebas clínicas y de fichas de Spec 035.
- **SC-008**: El incremento completo opera con costo incremental US\$0 y cero recursos AWS nuevos.

---

## Assumptions

- Las 16 formas farmacéuticas válidas de `f02.medicamento.forma_farmaceutica` (más `''`) se conservan sin añadir ni eliminar valores de la lista cerrada de F02.2.
- Los pagos en línea, descuentos automáticos, combos y ventas con recetas digitales quedan fuera de alcance.
- Los registros históricos de `f02.movimiento` anteriores a Spec 036 se conservan inmutables (marcados en escala `ENVASE`) y no se reescriben; los nuevos movimientos registran escala `BASE`.
- La búsqueda pública mantiene Redis Cache-Aside con invalidación posterior al commit (incluyendo cambios en el mínimo por unidad de la farmacia) y fallback automático a PostgreSQL.
- El corte a producción solo se ejecuta tras ensayar las migraciones sobre una copia de producción en base efímera y contar con autorización explícita de Andre.

---

## Decisiones aprobadas por Andre (2026-12-09)

| ID | Tema | Decisión aprobada | Aplicación |
|---|---|---|---|
| **D-01** | ¿Quién puede editar el mínimo por unidad de la farmacia (defecto S/ 2.50)? | **A**: `DUEÑO` siempre y `ADMINISTRADOR` con delegación activa `inventory.write`. | Incorporada en `f02_011_fractional_inventory.sql` (`f02.can_manage_sale_settings`). |
| **D-02** | Ante el aviso no bloqueante `Unidades por fracción >= Unidades por envase`, ¿qué se guarda? | **A**: Se ignora la fracción (`NULL`, igual que en líquidas/tópicas), se importa el envase y se muestra el aviso. | Regla normativa para `036b` (importación y edición manual). |
| **D-03** | En búsqueda pública, ¿sobre qué precio aplican los filtros `precio mínimo` y `precio máximo`? | **A**: Sobre el precio real de cualquiera de las opciones publicadas con stock. | Incorporada en `f03_005_public_search_fractional.sql` y `f07_013_search_fractional_location.sql`. |
| **D-04** | Si una farmacia sube su mínimo por unidad con productos ya cargados debajo del nuevo mínimo | **A**: Se conserva el precio privado pero deja de publicarse y aceptar reservas por unidad automáticamente mientras esté debajo del mínimo vigente. | Incorporada en `f03_005`, `f07_013` y `f04_012` (`reserve_stock_level`). |
| **D-05** | Enmienda constitucional `v3.2.0` (`propuesta-enmienda-constitution.md`, MINOR compatible) | **A**: Aprobada por Andre; **todavía NO aplicada** en `.specify/memory/constitution.md` hasta autorización de inicio de `036b`. | Se aplicará en `T001` al arrancar `036b`. |

---

## Inventario exhaustivo de escritores y lectores de stock auditados

Resultado de la auditoría completa sobre `backend/migrations/*/*.sql` y `backend/src/**/*.ts` (todos cubiertos obligatoriamente en el despliegue conjunto de `036b`, más la proyección pública nueva en `036c`):

| # | Componente / función | Archivo real | Operación sobre stock | Ajuste requerido en Spec 036 |
|---:|---|---|---|---|
| 1 | `f04.reserve_stock` / `f04.reserve_stock_level` | `backend/migrations/f04/011_reserve_active_medication.sql` | Suma `cantidad_comprometida` | Reemplazado en `f04/012` (`036b`): suma `unidades_base = p_quantity * factor`. |
| 2 | `f04.close_reservation_stock` | `backend/migrations/f04/007_stock_closure_guard.sql` | Resta `cantidad_comprometida` y `cantidad_fisica` (en entrega) | Reemplazado en `f04/012` (`036b`): resta `v_reservation.unidades_base` y registra movimiento `'BASE'`. |
| 3 | `f025.suspend_pharmacy` + `f04.guard_reservation_update` | `backend/migrations/f025/019_pharmacy_suspension.sql` | Resta `cantidad_comprometida` al cancelar reservas por suspensión | Reemplazado en `f025/020` (`036b`): `GRANT SELECT (unidades_base)` + resta `v_res.unidades_base` + reafirma trigger de inmutabilidad. |
| 4 | Importación directa | `backend/src/modules/inventario/{domain/direct-import.ts,application/direct-import.ts,infrastructure/direct-import-repository.ts}` | Inserta/actualiza `cantidad_fisica`, valida `cantidad_comprometida` | En `036b`: convierte `envases * unidadesPorEnvase + sueltas` a unidades base, guarda niveles y movimiento `'BASE'`. |
| 5 | Importación por conciliación (F02.1/F02.2) | `backend/src/modules/inventario/{domain/importacion.ts,application/preview-import.ts,application/confirm-import.ts,infrastructure/import-repository.ts}` | Persiste `f02.importacion_fila` y aplica vía `inventory.review` | En `036b`: deduce `unidadesPorEnvase`, convierte a unidades base, persiste columnas en `f02.importacion_fila` y aplica en escala `'BASE'`. |
| 6 | Edición manual de inventario | `backend/src/modules/inventario/{domain/inventario.ts,application/manual-review.ts,infrastructure/inventory-repository.ts,presentation/inventory-router.ts}` | Inserta/actualiza `cantidad_fisica`, valida `>= cantidad_comprometida` | En `036b`: acepta envases + sueltas + niveles (o unidades base explícitas), guarda unidades base y movimiento `'BASE'`. |
| 7 | Reemplazo de legados «sin laboratorio» (F02.2) | `backend/src/modules/inventario/infrastructure/inventory-repository.ts` (`replaceLegacy`) | Pone `cantidad_fisica = 0` si `cantidad_comprometida = 0` | En `036b`: mantiene guardia `committed > 0` y registra `f02.movimiento` con `escala_cantidad = 'BASE'` y `unidades_por_envase`. |
| 8 | Worker de expiración de reservas | `backend/src/modules/reservas/infrastructure/expiration-worker.ts` (`PgExpirationWorker`) | Resta `cantidad_comprometida` en reservas vencidas | En `036b`: lee y resta `row.unidades_base` en lugar de `row.cantidad`. |
| 9 | Lectura privada y resumen de inventario | `backend/src/modules/inventario/infrastructure/inventory-repository.ts` (`list`, `summary`, `movements`, `findLegacyReplacements`) | Lee `cantidad_fisica`, `cantidad_comprometida` | En `036b`: proyecta unidades base, desglose legible y calcula `sin_stock` según disponibilidad real de opciones publicadas. |
| 10 | Proyecciones públicas F03 / F07 | `backend/migrations/f03/002..004`, `backend/migrations/f07/003,010,011` | Lee `cantidad_fisica > cantidad_comprometida` (solo lectura) | En `036c`: reemplazado en el lector por `f03/005` + `f07/013` (filtra opciones con stock suficiente sin exponer conteos). |
