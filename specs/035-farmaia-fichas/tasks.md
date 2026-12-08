# Tasks: FarmaIA con fichas revisadas (Spec 035)

**Input**: Design documents from `specs/035-farmaia-fichas/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/conversation-v2.2.openapi.yaml`, `contracts/fichas-excel-contract.md`, `propuesta-enmienda-constitution.md`

> **PUERTA BLOQUEANTE (ETAPA 1)**: Ninguna tarea de este archivo se ejecuta todavía. Requiere aprobación expresa de Andre sobre `spec.md`, `plan.md`, `tasks.md`, las decisiones `D-01`..`D-05` y (si aprueba `D-02 = A`) `propuesta-enmienda-constitution.md`, registrada en `specs/035-farmaia-fichas/approval.md`.
>
> **Nota SQL**: Bajo `D-01 = A` (recomendada), **no hay tareas SQL ni migraciones**. Si Andre elige `D-01 = B`, antes de empezar Etapa 2 se redactará la propuesta SQL con SHA-256 LF y se añadirá la fase correspondiente.

---

## Phase 1: Gobernanza y configuración base (Setup)

- [ ] T001 Aplicar la enmienda constitucional MINOR `v3.1.0` aprobada en `.specify/memory/constitution.md` (solo si Andre aprueba `D-02 = A`; si elige `D-02 = B`, registrar trazabilidad en `specs/035-farmaia-fichas/approval.md`)
- [ ] T002 [P] Agregar configuración opcional `FARMAFIND_AI_MAX_CONCURRENCY` (entero `1..10`, valor por defecto según `D-05`: `4` o `2`) en `backend/src/shared/external-services/config.ts`
- [ ] T003 [P] Crear archivo inicial vacío de fichas aprobadas de producción (`schemaVersion: "1.0"`, `medicamentos: []`, `sintomas: []`) en `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` y fixtures sintéticas `TEST_ONLY` en `backend/tests/assistant/fixtures/fichas-sinteticas-035.ts`

---

## Phase 2: Dominio puro — Política clínica, modelo de fichas y chequeo automático (Foundational)

**Purpose**: Reglas puras del módulo `asistente-ia` sin dependencias de red, BD ni Excel; bloquea todas las historias de usuario.

- [ ] T004 [P] Definir entidades `MedicationFicha` (`id` `^[a-z0-9-]{3,60}$`, `paraQueSirve` 20..600 chars, `advertenciasGenerales` 20..600 chars, `cuandoConsultar` 20..500 chars, `requiereReceta` `'SI'|'NO'|'SEGUN_PRESENTACION'`, `notaReceta` 10..240 chars, `estado`, `alcance`, `revisadoPor` 3..120 chars, `revisadoEl` ISO `YYYY-MM-DD`), `SymptomFicha` (`textoFijoRevisado` 40..900 chars, `opcionesUsoHabitual` 1..6 ítems, `cuandoAcudirMedico` 30..500 chars) y formateador determinista de texto literal en `backend/src/modules/asistente-ia/domain/ficha-model.ts`
- [ ] T005 [P] Implementar chequeo automático determinista `validateFichaSafety` y `validateGeneratedTextSafety` (bloquea dosis/posología `mg`/`ml`/`cada X horas`/`tabletas`, diagnósticos, promesas de curación, recomendaciones personalizadas y campos vacíos) en `backend/src/modules/asistente-ia/domain/ficha-safety-linter.ts`
- [ ] T006 Actualizar `classifyConversationSafety` (separando `URGENT` -> `REFUSE` duro para diagnóstico, dosis/posología, prescripción, sustitución, tratamiento personal, embarazo, lactancia, bebés/niños/menores, interacciones personales y prompt injection -> `ALLOW` para uso general educativo y molestias comunes simples) y añadir detector `containsSensitivePii` (correos, teléfonos, DNI de 8 dígitos) en `backend/src/modules/asistente-ia/domain/conversation-policy.ts`
- [ ] T007 Actualizar contrato de conversación a versión `'2.2'` (`proveedor: 'mock' | 'gemini'`, `Citation.revisadoPor?: string`) en `backend/src/modules/asistente-ia/domain/conversation-contract.ts` y ampliar puertos (`ReviewedFichaCatalog`, `ConversationProvider.composeFromFicha?`) en `backend/src/modules/asistente-ia/application/conversation-ports.ts`

**Checkpoint Foundational**: Dominio puro compila sin violaciones de arquitectura y está listo para las historias de usuario.

---

## Phase 3: User Story 4 — Borradores del catálogo, chequeo automático, Excel y carga exclusiva de aprobadas (Priority: P1)

**Goal**: Generar 20–30 borradores de medicamentos comunes + síntomas comunes, pasar chequeo automático, exportar `.xlsx` legible (`OK / Corrección`) e importar únicamente las fichas aprobadas con `revisado por` y fecha (sin usuario ni rol de revisor; 0 % exposición de no aprobadas).

**Independent Test**: Ejecutar generación -> export `.xlsx` -> simulación de retorno con filas `OK`, `Corrección`, incompletas y con dosis -> importación y verificar que solo las `OK` válidas entran a `fichas-aprobadas.json`.

- [ ] T008 [US4] Implementar lógica pura de generación de 20–30 borradores comunes del catálogo + 8–10 síntomas comunes (todos `estado: 'BORRADOR'`, validados con `validateFichaSafety`) y validación de filas devueltas en `backend/src/modules/asistente-ia/application/ficha-draft-workflow.ts`
- [ ] T009 [US4] Implementar adaptador Excel con `@excel.js/exceljs` (hojas `Instrucciones`, `Fichas_Medicamentos`, `Fichas_Sintomas`, una fila por ficha, columnas exactas de `contracts/fichas-excel-contract.md`, validación desplegable `OK / Correccion`, lectura segura sin macros ni vínculos externos y rechazo de filas sin `OK`, sin `Revisado por`, sin fecha válida o que fallen el linter) en `backend/src/modules/asistente-ia/infrastructure/fichas-excel-adapter.ts`
- [ ] T010 [US4] Implementar cargador estricto en memoria `FileReviewedFichaCatalog` (valida esquema, `estado === 'APROBADA'`, `revisadoPor`, fecha no futura, vigencia `vigenteHasta`, ausencia de conflictos y `validateFichaSafety` al arrancar; bloquea fichas `TEST_ONLY` en `productionMode`) en `backend/src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.ts`
- [ ] T011 [P] [US4] Crear scripts CLI reproducibles (sin crear roles ni usuarios en BD) para generar/exportar borradores y para importar solo fichas aprobadas al JSON versionado en `scripts/farmaia/generar-borradores-excel.mjs` y `scripts/farmaia/importar-fichas-excel.mjs`
- [ ] T012 [P] [US4] Agregar pruebas unitarias de linter automático y flujo completo de Excel (20–30 borradores, exportación, retorno mixto `OK`/`Correccion`/vacía/sin revisor/con dosis inyectada, 0 % exposición de no aprobadas y bloqueo de `TEST_ONLY` en producción) en `backend/tests/assistant/ficha-safety-linter.unit.test.ts` y `backend/tests/assistant/fichas-excel-workflow.unit.test.ts`

---

## Phase 4: User Story 5 — Corrección del adaptador Gemini (concurrencia, cuotas Redis y privacidad) (Priority: P1)

**Goal**: Permitir múltiples llamadas concurrentes a Gemini por instancia, corregir el contador en memoria que no reinicia entre días cuando existe Redis, añadir redacción acotada sobre ficha aprobada con post-chequeo determinista y garantizar 0 PII/sesión/historial y costo US\$0.

**Independent Test**: 4 llamadas concurrentes resueltas en paralelo con transporte simulado; 2 instancias compartiendo `RedisDailyQuotaStore` respetando cuota exacta; inspección del payload enviado a Gemini confirmando 0 PII/sesión/historial.

- [ ] T013 [US5] Refactorizar `GeminiConversationProvider` para reemplazar `inFlight` booleano por semáforo `activeRequests < maxConcurrency`, usar `quotaStore` diario en Redis como fuente de verdad sin bloquear por `this.calls` acumulado, implementar `composeFromFicha(query, approvedFicha)` con prompt cerrado (`temperature: 0`, solo pregunta filtrada + ficha aprobada) y post-chequeo `validateGeneratedTextSafety`, en `backend/src/modules/asistente-ia/infrastructure/gemini-conversation-provider.ts`
- [ ] T014 [US5] Actualizar `FallbackConversationProvider` (admitiendo intents `MEDICATION_INFO` y `SYMPTOM_COMMON`, y fallback `composeFromFicha -> null` ante fallo/cuota/timeout) y `selectConversationProvider` (propagando `maxConcurrency` y `timeoutMs`) en `backend/src/modules/asistente-ia/infrastructure/fallback-conversation-provider.ts` y `backend/src/modules/asistente-ia/infrastructure/select-conversation-provider.ts`
- [ ] T015 [P] [US5] Agregar pruebas unitarias de concurrencia (`>= 4` llamadas paralelas, exceso a fallback), cuota compartida multi-instancia Redis (sin bloqueo por `this.calls`), post-chequeo ante alucinación de dosis en Gemini e inspección estricta de payload sin PII/sesión/historial en `backend/tests/assistant/gemini-concurrency-035.unit.test.ts`

---

## Phase 5: User Stories 1, 2 y 3 — Orquestación conversacional (medicamento con ficha, síntoma común fijo y sin ficha -> precios BD) (Priority: P1)

**Goal**: Responder «¿para qué sirve el paracetamol?» con ficha revisada (Gemini o literal) + precios/farmacias BD, «tengo un poco de fiebre» con texto fijo revisado, y medicamentos sin ficha aprobada avisándolo y mostrando solo precios/farmacias BD, manteniendo toda la regresión F06.2.

**Independent Test**: Ejecutar suite de casos de uso `ConverseAssistant` cubriendo los 3 escenarios + fallback por fallo/cuota + batería negativa obligatoria + regresión F06.2.

- [ ] T016 [US1] [US2] [US3] Ampliar clasificador determinista `MockConversationProvider` para reconocer preguntas educativas de medicamentos («¿para qué sirve…?», «¿qué es…?», «¿requiere receta…?», advertencias) y molestias comunes del catálogo aprobado (`MEDICATION_INFO`, `SYMPTOM_COMMON`) en `backend/src/modules/asistente-ia/infrastructure/mock-conversation-provider.ts`
- [ ] T017 [US1] [US2] [US3] Actualizar `ConverseAssistant` para: (a) alinear timeout de `bounded(...)` con el timeout del proveedor; (b) bloquear envío a Gemini si `containsSensitivePii`; (c) resolver `MEDICATION_INFO` combinando ficha aprobada (redacción Gemini o fallback literal) + ofertas públicas PostgreSQL (`tarjetas` + `verTodas` + citas `FICHA` con `revisadoPor` y `OFERTA_PUBLICA`); (d) ante ausencia de ficha aprobada, declararlo explícitamente y mostrar solo precios/farmacias BD; (e) resolver `SYMPTOM_COMMON` con texto fijo revisado literal; y (f) reportar `proveedor` real (`'mock' | 'gemini'`) en `backend/src/modules/asistente-ia/application/converse-assistant.ts`
- [ ] T018 [US1] [US2] [US3] Conectar `FileReviewedFichaCatalog` (producción: `fichas-aprobadas.json`; DEMO/TEST según `D-04`) y el timeout alineado en la composición de `backend/src/identity-app.ts`
- [ ] T019 [P] [US1] [US2] [US3] Agregar pruebas unitarias de política clínica (permitidas + batería negativa obligatoria: dosis, diagnóstico, embarazo, lactancia, niños/bebés, sustitución, tratamiento personal, prompt injection, urgencias) y de orquestación completa en `backend/tests/assistant/conversation-policy-035.unit.test.ts` y `backend/tests/assistant/converse-fichas-035.unit.test.ts`

---

## Phase 6: Interfaz de usuario, regresión, E2E y cierre (Polish & Cross-Cutting)

- [ ] T020 [P] Actualizar `ChatBubble.jsx` y `chat-suggestions.js` para mostrar `revisadoPor` en `Sources`, preservar saltos de línea legibles en el texto literal de la ficha, actualizar preguntas sugeridas y añadir transparencia en el aviso fijo sobre uso opcional de IA externa sin historial ni datos personales en `frontend/src/assistant/ChatBubble.jsx` y `frontend/src/assistant/chat-suggestions.js`
- [ ] T021 [P] Agregar pruebas unitarias de frontend y verificar que las pruebas existentes de contrato (`conversation-core.test.ts`, `conversation.http.test.ts`, `f022-assistant-identity.test.ts`, `conversation-f062.test.ts`) se actualicen coherentemente a versión `2.2` sin relajar ninguna aserción de seguridad en `frontend/tests/f081/chat-bubble-035.test.jsx` y `backend/tests/assistant/`
- [ ] T022 Ejecutar verificación completa (compilación TS, `check:architecture --integrated`, build Vite, suites unitarias/integración afectadas, chequeo automático sobre `fichas-aprobadas.json`, y E2E Playwright `frontend/tests/assistant/farmaia-fichas-035.spec.js` contra copia aislada `3001/5174` con Redis propio, costo US\$0), registrar resultados reales en `specs/035-farmaia-fichas/evidence.md`, actualizar `docs/seguimiento/ESTADO.md` y entregar a Andre para aceptación humana (`acceptance.md`)

---

## Dependencies & Execution Order

- **Puerta previa obligatoria**: Aprobación de Andre (`D-01`..`D-05`, `spec.md`, `plan.md`, `tasks.md`, `propuesta-enmienda-constitution.md`).
- **Phase 1 (T001–T003)** -> **Phase 2 (T004–T007)** bloquea Phases 3, 4 y 5.
- **Phase 3 (US4: T008–T012)** y **Phase 4 (US5: T013–T015)** pueden ejecutarse en paralelo tras Phase 2.
- **Phase 5 (US1/US2/US3: T016–T019)** depende de T004–T007, T010, T013 y T014.
- **Phase 6 (T020–T022)** depende de Phase 5 (T020 puede adelantarse en paralelo tras T007).
- **MVP mínimo verificable**: Phases 1–5 (con `FARMAFIND_AI_PROVIDER=mock` y transporte simulado, US\$0).
