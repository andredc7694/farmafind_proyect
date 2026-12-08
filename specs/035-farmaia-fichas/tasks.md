# Tasks: FarmaIA con fichas revisadas (Spec 035)

**Input**: Design documents from `specs/035-farmaia-fichas/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/conversation-v2.2.openapi.yaml`, `contracts/fichas-excel-contract.md`, `propuesta-enmienda-constitution.md`

> **PUERTA BLOQUEANTE (ETAPA 1)**: Decisiones `D-01 = A` (JSON versionado, **0 SQL**), `D-02 = A` (enmienda `v3.1.0` corregida), `D-03 = A`, `D-04 = A` y `D-05 = B` (tope 2 concurrentes/instancia + aviso fijo en chat) registradas. **Ninguna tarea se ejecuta todavía**: primero Andre revisa la enmienda `v3.1.0` corregida en `propuesta-enmienda-constitution.md` y autoriza pasar a Etapa 2 (registrado en `approval.md`).
>
> **SQL confirmado (`D-01 = A`)**: **0 migraciones SQL y 0 cambios de RLS.**

---

## Phase 1: Gobernanza y configuración base (Setup)

- [ ] T001 Aplicar la enmienda constitucional MINOR `v3.1.0` corregida en `.specify/memory/constitution.md` (solo cuando Andre confirme su revisión final y autorice Etapa 2) y registrar `specs/035-farmaia-fichas/approval.md`
- [ ] T002 [P] Agregar configuración `FARMAFIND_AI_MAX_CONCURRENCY` (entero `1..10`, valor por defecto `2` según `D-05 = B`) en `backend/src/shared/external-services/config.ts`
- [ ] T003 [P] Crear archivo inicial vacío de fichas aprobadas de producción (`schemaVersion: "1.0"`, `medicamentos: []`, `sintomas: []`, `D-04 = A`) en `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` y fixtures sintéticas marcadas `alcance: 'TEST_ONLY'` en `backend/tests/assistant/fixtures/fichas-sinteticas-035.ts`

---

## Phase 2: Dominio puro — Política clínica, modelo de fichas, chequeo automático y misma presentación (Foundational)

**Purpose**: Reglas puras del módulo `asistente-ia` sin dependencias de red, BD ni Excel; bloquea todas las historias de usuario.

- [ ] T004 [P] Definir entidades `MedicationFicha` (`id` `^[a-z0-9-]{3,60}$`, `paraQueSirve` 20..600 chars, `advertenciasGenerales` 20..600 chars, `cuandoConsultar` 20..500 chars, `requiereReceta` `'SI'|'NO'|'SEGUN_PRESENTACION'`, `notaReceta` 10..240 chars, `consejoAlmacenamiento` 20..300 chars con texto general estándar de conservación y fecha de vencimiento, `estado`, `alcance`, `revisadoPor` 3..120 chars, `revisadoEl` ISO `YYYY-MM-DD`), `SymptomFicha` (`textoFijoRevisado` 40..900 chars, `opcionesUsoHabitual` 1..6 ítems, `cuandoAcudirMedico` 30..500 chars) y formateador determinista de texto literal + bloque no clínico en `backend/src/modules/asistente-ia/domain/ficha-model.ts`
- [ ] T005 [P] Implementar chequeo automático determinista `validateFichaSafety` y `validateGeneratedTextSafety` cubriendo fichas **y texto ampliado** (bloquea `DOSIS`, `DIAGNOSTICO`, `COMBINAR_MEDICAMENTOS`, `NINOS_EMBARAZO`, `PROMESA_CURACION`, `RECOMENDACION_PERSONAL` y `CAMPO_VACIO`) en `backend/src/modules/asistente-ia/domain/ficha-safety-linter.ts`
- [ ] T006 [P] Implementar comparador puro de misma presentación más económica `findSamePresentationCheaperOffers` (exige producto `ACTIVO`, `principioActivo` no vacío —excluyendo `"Por completar"`—, igualdad exacta de `principioActivo`, `concentracion` y `formaFarmaceutica` conocida vía `offerDosageForm` —excluyendo concentración/forma distinta o desconocida—, orden ascendente por precio real de BD, presentado como comparación de precios con aviso de consultar al químico farmacéutico y nunca como recomendación de cambio) en `backend/src/modules/asistente-ia/domain/same-presentation.ts`
- [ ] T007 Actualizar `classifyConversationSafety` (separando `URGENT` -> `REFUSE` duro para diagnóstico, dosis/posología, prescripción, **combinar/mezclar medicamentos**, sustitución terapéutica, tratamiento personal, embarazo, lactancia, bebés/niños/menores, interacciones personales y prompt injection -> `ALLOW` para uso general educativo y molestias comunes simples) y añadir `containsSensitivePii` (correos, teléfonos, DNI de 8 dígitos) en `backend/src/modules/asistente-ia/domain/conversation-policy.ts`
- [ ] T008 Actualizar contrato de conversación a versión `'2.2'` (`proveedor: 'mock' | 'gemini'`, `Citation.revisadoPor?: string`) en `backend/src/modules/asistente-ia/domain/conversation-contract.ts` y ampliar puertos (`ReviewedFichaCatalog`, `ConversationProvider.composeFromFicha?` con hechos no clínicos) en `backend/src/modules/asistente-ia/application/conversation-ports.ts`

**Checkpoint Foundational**: Dominio puro compila sin violaciones de arquitectura y listo para historias de usuario.

---

## Phase 3: User Story 4 — Borradores del catálogo, chequeo automático, Excel y carga exclusiva de aprobadas (Priority: P1)

**Goal**: Generar 20–30 borradores de medicamentos comunes + síntomas comunes (`D-03 = A`: plantilla + opción asistida por Gemini offline US\$0 sin PII), validar con chequeo automático, exportar `.xlsx` legible (`OK / Corrección`) e importar únicamente filas `OK` con `Revisado por` y fecha al JSON versionado (sin usuario ni rol de revisor; 0 % exposición de no aprobadas).

**Independent Test**: Generación -> export `.xlsx` -> simulación de retorno mixto (`OK`, `Corrección`, vacía, sin revisor, y fila `OK` contaminada con dosis/combinación/niños) -> importación verificando 0 % exposición de no aprobadas.

- [ ] T009 [US4] Implementar lógica pura de generación de 20–30 borradores comunes del catálogo + 8–10 síntomas comunes (plantilla determinista + puerto opcional de borrador asistido por Gemini offline US\$0 sin datos personales, `estado: 'BORRADOR'`, validados con `validateFichaSafety`) y validación de filas devueltas en `backend/src/modules/asistente-ia/application/ficha-draft-workflow.ts`
- [ ] T010 [US4] Implementar adaptador Excel con `@excel.js/exceljs` (hojas `Instrucciones`, `Fichas_Medicamentos` con columna `Consejo de almacenamiento y vencimiento`, `Fichas_Sintomas`, una fila por ficha, columnas exactas de `contracts/fichas-excel-contract.md`, lista desplegable `OK / Correccion`, lectura segura sin macros ni vínculos externos y rechazo de filas sin `OK`, sin `Revisado por`, sin fecha válida o que fallen el linter) en `backend/src/modules/asistente-ia/infrastructure/fichas-excel-adapter.ts`
- [ ] T011 [US4] Implementar cargador estricto en memoria `FileReviewedFichaCatalog` (valida esquema, `estado === 'APROBADA'`, `revisadoPor`, fecha no futura, vigencia `vigenteHasta`, ausencia de conflictos y `validateFichaSafety` al arrancar; bloquea fichas `TEST_ONLY` cuando `productionMode === true`, `D-04 = A`) en `backend/src/modules/asistente-ia/infrastructure/reviewed-ficha-catalog.ts`
- [ ] T012 [P] [US4] Crear scripts CLI reproducibles (sin crear roles ni usuarios en BD) para generar/exportar borradores y para importar solo fichas aprobadas en `scripts/farmaia/generar-borradores-excel.mjs` y `scripts/farmaia/importar-fichas-excel.mjs`
- [ ] T013 [P] [US4] Agregar pruebas unitarias del chequeo automático (sobre fichas y texto ampliado: dosis, diagnóstico, combinar medicamentos, niños/embarazo, promesas de curación) y flujo completo de Excel (20–30 borradores, exportación, retorno mixto, 0 % exposición de no aprobadas y bloqueo `TEST_ONLY` en producción) en `backend/tests/assistant/ficha-safety-linter.unit.test.ts` y `backend/tests/assistant/fichas-excel-workflow.unit.test.ts`

---

## Phase 4: User Story 5 — Corrección del adaptador Gemini (concurrencia tope 2/instancia, cuotas Redis y privacidad) (Priority: P1)

**Goal**: Atender hasta **2 llamadas concurrentes por instancia** (`D-05 = B`), corregir `this.calls` cuando existe `RedisDailyQuotaStore`, añadir `composeFromFicha` con prompt cerrado y post-chequeo automático sobre todo el texto ampliado, y garantizar 0 PII/sesión/historial y costo US\$0.

**Independent Test**: 2 llamadas concurrentes resueltas en paralelo y 3.ª cayendo a fallback sin interrumpirlas; 2 instancias compartiendo `RedisDailyQuotaStore`; payload con 0 PII/sesión/historial; alucinación en texto ampliado bloqueada y degradada a texto literal.

- [ ] T014 [US5] Refactorizar `GeminiConversationProvider` para reemplazar `inFlight` booleano por semáforo `activeRequests < maxConcurrency` (default `2`, `D-05 = B`), delegar cuota diaria a `quotaStore` Redis sin bloqueo perpetuo por `this.calls`, implementar `composeFromFicha(query, approvedFicha, nonClinicalFacts)` con `temperature: 0` (solo pregunta filtrada + ficha aprobada + hechos no clínicos) y post-chequeo `validateGeneratedTextSafety` sobre todo el texto ampliado en `backend/src/modules/asistente-ia/infrastructure/gemini-conversation-provider.ts`
- [ ] T015 [US5] Actualizar `FallbackConversationProvider` (admitiendo intents `MEDICATION_INFO` y `SYMPTOM_COMMON`, y fallback `composeFromFicha -> null` ante fallo/cuota/timeout/concurrencia) y `selectConversationProvider` (propagando `maxConcurrency=2` y `timeoutMs`) en `backend/src/modules/asistente-ia/infrastructure/fallback-conversation-provider.ts` y `backend/src/modules/asistente-ia/infrastructure/select-conversation-provider.ts`
- [ ] T016 [P] [US5] Agregar pruebas unitarias de concurrencia (`2` paralelas exitosas + `3.ª` cae a fallback sin romper las en vuelo), cuota compartida multi-instancia Redis (sin bloqueo por `this.calls`), post-chequeo sobre texto ampliado ante inyección de dosis/diagnóstico/combinación/niños/embarazo e inspección de payload sin PII/sesión/historial en `backend/tests/assistant/gemini-concurrency-035.unit.test.ts`

---

## Phase 5: User Stories 1, 2 y 3 — Orquestación conversacional e información general no clínica (Priority: P1)

**Goal**: Responder «¿para qué sirve el paracetamol?» con ficha revisada (Gemini o literal) + información general no clínica (misma presentación más barata desde BD sin `"Por completar"` ni `INACTIVO`, consejos de almacenamiento/vencimiento, condición de receta según ficha y farmacia con horario si está en BD), «tengo un poco de fiebre» con texto fijo revisado, y medicamentos sin ficha avisándolo y mostrando solo precios/farmacias BD.

**Independent Test**: Ejecutar suites de `same-presentation-035`, `conversation-policy-035` y `converse-fichas-035` cubriendo todas las historias, el alcance no clínico, las exclusiones estrictas y la regresión F06.2.

- [ ] T017 [US1] [US2] [US3] Ampliar `MockConversationProvider` para reconocer preguntas educativas de medicamentos («¿para qué sirve…?», «¿qué es…?», «¿requiere receta…?», advertencias) y molestias comunes del catálogo aprobado (`MEDICATION_INFO`, `SYMPTOM_COMMON`) en `backend/src/modules/asistente-ia/infrastructure/mock-conversation-provider.ts`
- [ ] T018 [US1] [US2] [US3] Actualizar `ConverseAssistant` para: (a) alinear timeout de `bounded(...)` con el timeout del proveedor; (b) bloquear envío a Gemini si `containsSensitivePii`; (c) resolver `MEDICATION_INFO` combinando ficha aprobada + información general no clínica (comparación `findSamePresentationCheaperOffers` desde BD sin `"Por completar"` ni `INACTIVO`, consejo de almacenamiento/vencimiento, condición de receta según ficha y farmacia con `horarioHoy` desde F07.1 si consta en BD) con redacción Gemini validada por el linter o fallback literal; (d) ante ausencia de ficha aprobada, declararlo explícitamente y mostrar solo precios/farmacias/horarios BD; (e) resolver `SYMPTOM_COMMON` con texto fijo revisado literal; y (f) devolver `proveedor` real (`'mock' | 'gemini'`) en `backend/src/modules/asistente-ia/application/converse-assistant.ts`
- [ ] T019 [US1] [US2] [US3] Conectar `FileReviewedFichaCatalog` (producción: `fichas-aprobadas.json` vacío hasta Excel real; DEMO/TEST: fixtures `TEST_ONLY`, `D-04 = A`) y el timeout alineado en `backend/src/identity-app.ts`
- [ ] T020 [P] [US1] Agregar pruebas unitarias dedicadas de comparación de misma presentación en `backend/tests/assistant/same-presentation-035.unit.test.ts`: (1) misma presentación más barata con precios reales de BD (etiquetada como comparación de precios, sin recomendar cambio); (2) producto sin principio activo (`"Por completar"`) excluido; (3) producto desactivado (`INACTIVO`) excluido; (4) concentración distinta o forma farmacéutica distinta/desconocida excluida
- [ ] T021 [P] [US1] [US2] [US3] Agregar pruebas unitarias de política clínica (permitidas + batería negativa: dosis, diagnóstico, **combinar medicamentos**, embarazo, lactancia, niños/bebés, sustitución, tratamiento personal, prompt injection, urgencias) y de orquestación completa (consejo de almacenamiento presente, condición de receta, horario BD, texto ampliado sin dosis ni diagnóstico, fallback literal, sin ficha -> BD, síntoma fijo y regresión F06.2) en `backend/tests/assistant/conversation-policy-035.unit.test.ts` y `backend/tests/assistant/converse-fichas-035.unit.test.ts`

---

## Phase 6: Interfaz de usuario, regresión, E2E y cierre (Polish & Cross-Cutting)

- [ ] T022 [P] Actualizar `ChatBubble.jsx` y `chat-suggestions.js` para mostrar `revisadoPor` en `Sources`, preservar saltos de línea legibles en texto literal y bloque no clínico, actualizar preguntas sugeridas y actualizar el aviso fijo en el pie del chat informando uso opcional de IA externa sin historial ni datos personales (`D-05 = B`) en `frontend/src/assistant/ChatBubble.jsx` y `frontend/src/assistant/chat-suggestions.js`
- [ ] T023 [P] Agregar pruebas unitarias de frontend (`frontend/tests/f081/chat-bubble-035.test.jsx`) y actualizar pruebas de contrato existentes (`conversation-core.test.ts`, `conversation.http.test.ts`, `f022-assistant-identity.test.ts`, `conversation-f062.test.ts`) a versión `2.2` sin relajar ninguna aserción de seguridad
- [ ] T024 Ejecutar verificación completa (`tsc --noEmit`, `check:architecture --integrated`, build Vite, suites unitarias/integración afectadas incluyendo regresión RLS/F03, chequeo automático sobre `fichas-aprobadas.json`, y E2E Playwright `frontend/tests/assistant/farmaia-fichas-035.spec.js` contra copia aislada `3001/5174` con Redis propio, costo US\$0), registrar resultados reales en `specs/035-farmaia-fichas/evidence.md`, actualizar `docs/seguimiento/ESTADO.md` y entregar a Andre para aceptación humana (`acceptance.md`)

---

## Dependencies & Execution Order

- **Puerta previa obligatoria**: Revisión final de Andre sobre `propuesta-enmienda-constitution.md` (`v3.1.0` corregida) y orden expresa para iniciar Etapa 2.
- **Phase 1 (T001–T003)** -> **Phase 2 (T004–T008)** bloquea Phases 3, 4 y 5.
- **Phase 3 (US4: T009–T013)** y **Phase 4 (US5: T014–T016)** pueden correr en paralelo tras Phase 2.
- **Phase 5 (US1/US2/US3: T017–T021)** depende de T004–T008, T011, T014 y T015.
- **Phase 6 (T022–T024)** depende de Phase 5 (T022 puede adelantarse en paralelo tras T008).
