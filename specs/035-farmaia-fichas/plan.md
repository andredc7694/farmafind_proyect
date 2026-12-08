# Implementation Plan: FarmaIA con fichas revisadas (Spec 035)

**Branch**: `feat/035-farmaia-fichas` | **Date**: 2026-12-08 | **Spec**: [spec.md](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-035-farmaia-fichas/specs/035-farmaia-fichas/spec.md)  
**Input**: Feature specification from `specs/035-farmaia-fichas/spec.md`

> **ESTADO ACTUAL (ETAPA 1 — SOLO DOCUMENTACIÓN)**: Decisiones `D-01 = A`, `D-02 = A` (con corrección en Principio XIX), `D-03 = A`, `D-04 = A` y `D-05 = B` registradas junto con el alcance ampliado de información general no clínica. Ningún archivo de producción ha sido creado ni editado; `.specify/memory/constitution.md` **NO** ha sido modificada todavía. Etapa 2 solo comienza tras revisión final de Andre sobre `propuesta-enmienda-constitution.md` (`v3.1.0` corregida).

---

## Summary

Habilitar **FarmaIA con fichas revisadas** sobre `backend/src/modules/asistente-ia/` manteniendo Clean Architecture, costo **US\$0**, **0 SQL nuevo** (`D-01 = A`) y los límites clínicos del principio XIX:

1. **Corregir la política clínica (`domain/conversation-policy.ts`)**: separar emergencias (`URGENT`) y bloqueos clínicos duros (`REFUSE`: diagnóstico, dosis/posología, prescripción, **combinar medicamentos**, sustitución terapéutica, tratamiento personal, embarazo, lactancia, bebés/niños/menores, interacciones personales, prompt injection) de las preguntas educativas generales (`ALLOW`: «¿para qué sirve el paracetamol?», advertencias, receta y molestias comunes simples como «tengo un poco de fiebre»).
2. **Información general NO clínica + filtro estricto de misma presentación (`domain/same-presentation.ts` y `domain/ficha-model.ts`)**:
   - **(a) Misma presentación más económica**: comparar precios de productos activos del catálogo desde PostgreSQL que tengan **exactamente el mismo principio activo, misma concentración y misma forma farmacéutica conocida**, excluyendo obligatoriamente `"Por completar"` (`principioActivo` ausente/vacío), desactivados (`INACTIVO`) y cualquier concentración o forma distinta/desconocida; mostrarlo siempre como comparación de precios con aviso de consultar al químico farmacéutico y nunca como recomendación de cambiar de medicamento.
   - **(b) Consejos generales de almacenamiento y revisar fecha de vencimiento**: bloque educativo no clínico presente en las respuestas de medicamentos con ficha aprobada.
   - **(c) Si requiere receta (según la ficha) y farmacia sugerida con horario**: condición de receta tomada de la ficha aprobada + farmacia con menor precio/disponibilidad acompañada de su horario público de hoy (F07.1) si consta en PostgreSQL.
3. **Chequeo automático sobre fichas Y texto ampliado + ciclo Excel (`domain/ficha-safety-linter.ts`, `application/ficha-draft-workflow.ts`, `infrastructure/fichas-excel-adapter.ts`)**:
   - Bloqueo determinista de dosis, diagnóstico, **combinar medicamentos**, recomendación para niños o embarazadas/lactancia, promesas de curación, recomendaciones personales y campos vacíos — aplicado a borradores, filas Excel, carga del JSON aprobado y **todo texto ampliado redactado por Gemini**.
   - Generación de 20–30 borradores comunes del catálogo + 8–10 síntomas comunes (plantilla determinista + opción asistida por Gemini offline US\$0 sin datos personales, `D-03 = A`), exportación a `.xlsx` con `@excel.js/exceljs`, carga exclusiva de filas `OK` con `Revisado por` y fecha en `fichas-aprobadas.json` (`D-01 = A`, sin usuario ni rol de revisor).
   - Separación estricta `TEST_ONLY` (pruebas y DEMO) vs producción vacía hasta el Excel real (`D-04 = A`).
4. **Corregir el adaptador Gemini (`infrastructure/gemini-conversation-provider.ts`)**:
   - Reemplazar `inFlight` booleano por semáforo con tope de **2 llamadas concurrentes por instancia** (`D-05 = B`), delegar cuota diaria a `RedisDailyQuotaStore` (corrigiendo `this.calls` infinito), alinear timeout con `ConverseAssistant`, añadir `composeFromFicha(query, approvedFicha, nonClinicalFacts)` con prompt cerrado + cero PII/sesión/historial + post-chequeo automático sobre el texto ampliado, y fallback al texto literal de la ficha + bloque fijo de almacenamiento/vencimiento + tarjetas BD ante fallo, cuota agotada, exceso de concurrencia o infracción detectada.
5. **Orquestación `ConverseAssistant` + Frontend (`ChatBubble.jsx`)**: contrato versionado `2.2`, renderizado de `revisadoPor`, saltos de línea legibles, tarjetas con comparación de misma presentación y horario público, y actualización del aviso fijo en el pie del chat (`D-05 = B`).

---

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 22/24) en backend; React + Vite + JavaScript/JSX en frontend; PostgreSQL 16+ (solo lectura vía herramientas públicas F03/F07 existentes); Redis 7+ (`RedisDailyQuotaStore`).  
**Primary Dependencies**: `@excel.js/exceljs@0.15.0` (ya instalado en `backend/package.json`), `express@5.2.1`, `pg@8.23.1`, `redis@6.0.0`. **Cero dependencias externas nuevas.**  
**Storage**: Archivo JSON versionado `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` (**`D-01 = A`, 0 SQL nuevo**, 0 migraciones, 0 cambios de RLS). Precios, farmacias, horarios y filtros de catálogo (`estado = 'ACTIVO'`, `principio_activo IS NOT NULL`) salen de PostgreSQL vía F03/F07. Cuotas diarias de Gemini en Redis (`ff:quota:ai:*`).  
**Testing**: Vitest (unitarias/integración con transporte simulado y fixtures `TEST_ONLY`) + Playwright (E2E en copia aislada `3001/5174` con Redis propio, costo US\$0).  
**Target Platform**: Local TEST/DEMO (Windows/Linux) y Docker Lightsail (`api-1`, `api-2`).  
**Project Type**: Monolito modular web (Clean Architecture en `backend/src/modules/asistente-ia/` + SPA `frontend/src/assistant/`).  
**Performance Goals**: Respuesta local/fallback `< 150 ms` (sin BD); llamada Gemini con timeout `<= 5 000 ms` alineado entre adaptador y caso de uso; hasta **2 llamadas concurrentes por instancia** (`D-05 = B`).  
**Constraints**: Costo **US\$0** (capa gratuita sin facturación; `FARMAFIND_AI_PROVIDER=mock` por defecto en TEST/DEMO); cero PII/sesión/historial a Gemini; 0 % exposición de fichas no aprobadas ni `"Por completar"` ni `INACTIVO`; sin usuario ni rol de revisor; sin cambios en producción ni `.env.production`.  
**Scale/Scope**: 20–30 fichas iniciales de medicamentos comunes + 8–10 fichas fijas de síntomas comunes; 2 réplicas API compartiendo cuota diaria en Redis (`250` llamadas y `100 000` tokens/día por defecto, fail-closed).

---

## Constitution Check

*GATE: Evaluado pre-diseño (Fase 0) y post-diseño (Fase 1) tras respuestas `D-01`–`D-05`.*

| Principio / Regla | Estado | Detalle y trazabilidad |
|---|---|---|
| **I, XVII, XVIII (SDD + aprobaciones humanas)** | Cumple | Etapa 1 solo documentación; `.specify/memory/constitution.md` permanece intacta en `v3.0.0` hasta revisión final de Andre sobre la enmienda corregida. |
| **II, IV, V, VI (Módulos, Stack, Clean Architecture)** | Cumple | Encapsulado en `asistente-ia` y `frontend/src/assistant/`; `domain/` (`conversation-policy`, `ficha-model`, `ficha-safety-linter`, `same-presentation`) permanece 100 % puro sin Express, `pg`, `redis` ni `exceljs`. |
| **III y XIX (IA informativa + límites clínicos)** | **Alineado con propuesta `v3.1.0` corregida** | `propuesta-enmienda-constitution.md` aclara expresamente en XIX que comparar precios de productos activos con el mismo principio activo, concentración y forma sin recomendación personal NO es «sustituir medicamentos», autoriza información general no clínica (almacenamiento/vencimiento, receta, horario) y refuerza prohibición de dosis, diagnóstico, combinar medicamentos, niños/embarazadas y promesas de curación cubriendo también el texto ampliado. |
| **VII y VIII (PostgreSQL oficial + aislamiento RLS)** | Cumple | **`D-01 = A`**: 0 SQL nuevo, 0 cambios de RLS. Precios, comparación de misma presentación y horarios salen siempre de herramientas públicas F03/F07 (excluyendo `"Por completar"` e `INACTIVO`). |
| **IX (Redis Cache-Aside y cuotas)** | Cumple | `RedisDailyQuotaStore` mantiene política `fail-closed` entre `api-1` y `api-2`. |
| **XII y XX (US\$0, privacidad y datos ficticios)** | Cumple | Capa gratuita sin facturación, `mock` por defecto, cero PII/sesión/historial a Gemini, `TEST_ONLY` estrictamente bloqueado en `productionMode` (`D-04 = A`), aviso fijo visible en chat (`D-05 = B`). |
| **XIII (Pruebas según riesgo)** | Cumple | Incluye todas las pruebas requeridas: misma presentación más barata con precios reales BD, exclusión de `"Por completar"` e `INACTIVO`, exclusión de concentración/forma distinta, consejo de almacenamiento presente, texto ampliado sin dosis/diagnóstico/combinación/niños/embarazo/curación, batería clínica negativa, Excel roundtrip, concurrencia tope 2 y E2E en copia `3001/5174`. |
| **XV (Continuidad documental)** | Cumple | Conserva `specs/009`, `specs/025`, `specs/030` y `specs/034` sin reescribir historia; versiona contrato a `2.2` (`F061-FR-020`). |

---

## Project Structure

### Documentation (this feature — Etapa 1)

```text
specs/035-farmaia-fichas/
├── spec.md                              # Especificación actualizada con D-01..D-05 y alcance no clínico
├── plan.md                              # Este plan de implementación
├── research.md                          # Diagnóstico real del código, almacenamiento, Excel, linter, no clínico y términos Gemini
├── data-model.md                        # Entidades, misma presentación, JSON aprobado (0 SQL) y contrato 2.2
├── quickstart.md                        # Guía reproducible de verificación (US$0)
├── tasks.md                             # Tareas T001–T024 numeradas y enlazadas a historias de usuario
├── propuesta-enmienda-constitution.md   # Propuesta corregida MINOR v3.1.0 (pendiente revisión final, NO aplicada)
├── checklists/
│   └── requirements.md                  # Checklist de calidad actualizado
└── contracts/
    ├── conversation-v2.2.openapi.yaml   # Contrato HTTP versionado 2.2
    └── fichas-excel-contract.md         # Contrato de hojas, columnas y validación del archivo .xlsx
```

> **SQL**: Confirmado `D-01 = A` (archivo JSON versionado): **0 archivos SQL nuevos** y sin cambios en `backend/migrations/`.

### Source Code (planificado para Etapa 2 — NADA escrito en Etapa 1)

```text
backend/
├── src/
│   ├── shared/external-services/
│   │   └── config.ts                                      # FARMAFIND_AI_MAX_CONCURRENCY (entero 1..10, default 2 según D-05=B)
│   ├── modules/asistente-ia/
│   │   ├── data/
│   │   │   └── fichas-aprobadas.json                      # Catálogo versionado de producción (arranca vacío hasta Excel real, D-04=A)
│   │   ├── domain/
│   │   │   ├── conversation-policy.ts                     # Filtro 3 niveles (URGENT / REFUSE duro incl. combinar medicamentos, niños, embarazo / ALLOW) + PII
│   │   │   ├── conversation-contract.ts                   # Versión 2.2, proveedor 'mock'|'gemini', Citation.revisadoPor, etiqueta comparación
│   │   │   ├── ficha-model.ts                             # MedicationFicha (+ consejoAlmacenamiento), SymptomFicha y texto literal + bloque no clínico
│   │   │   ├── ficha-safety-linter.ts                     # Chequeo automático sobre fichas Y texto ampliado (dosis, diagnóstico, combinar, niños/embarazo, curación)
│   │   │   └── same-presentation.ts                       # Comparación estricta: mismo principioActivo (no vacío) + concentración + forma conocida + ACTIVO
│   │   ├── application/
│   │   │   ├── conversation-ports.ts                      # ReviewedFichaCatalog, ConversationProvider.composeFromFicha? (con hechos no clínicos)
│   │   │   ├── converse-assistant.ts                      # Orquestación ficha + no clínico (misma presentación, almacenamiento, receta, farmacia+horario), síntoma fijo, sin ficha -> BD
│   │   │   └── ficha-draft-workflow.ts                    # Generación 20-30 borradores (plantilla + Gemini offline opcional D-03=A) + importación estricta OK
│   │   ├── infrastructure/
│   │   │   ├── gemini-conversation-provider.ts            # Semáforo tope 2/instancia (D-05=B), fix this.calls con Redis, composeFromFicha + post-check texto ampliado
│   │   │   ├── fallback-conversation-provider.ts          # Fallback en classify y composeFromFicha (-> null -> texto literal + bloque fijo no clínico)
│   │   │   ├── mock-conversation-provider.ts              # Reconocer «¿para qué sirve…?», receta, advertencias y síntomas comunes
│   │   │   ├── select-conversation-provider.ts            # Propagar maxConcurrency=2 y timeoutMs
│   │   │   ├── reviewed-ficha-catalog.ts                  # Cargador estricto JSON aprobado (valida linter, vigencia y bloquea TEST_ONLY en producción)
│   │   │   └── fichas-excel-adapter.ts                    # Export/import .xlsx con @excel.js/exceljs (una fila por ficha, OK / Corrección)
│   └── identity-app.ts                                    # Cargar catálogo aprobado (vacío/real en prod, TEST_ONLY en DEMO según D-04=A)
└── tests/
    └── assistant/
        ├── fixtures/fichas-sinteticas-035.ts              # Fichas ficticias marcadas TEST_ONLY
        ├── conversation-policy-035.unit.test.ts           # Permitidas + batería negativa (dosis, diagnóstico, combinar, embarazo, niños, injection, urgencia)
        ├── ficha-safety-linter.unit.test.ts               # Bloqueo sobre fichas Y texto ampliado (dosis, diagnóstico, combinar, niños/embarazo, curación)
        ├── same-presentation-035.unit.test.ts             # Misma presentación más barata con precios reales; excluye sin principio activo, INACTIVO, concentración/forma distinta
        ├── fichas-excel-workflow.unit.test.ts             # 20-30 borradores, export .xlsx, import solo OK con revisor/fecha, 0 % no aprobadas
        ├── converse-fichas-035.unit.test.ts               # Ficha + no clínico (almacenamiento, receta, misma presentación, horario), fallback literal, sin ficha->BD, síntoma fijo, regresión F06.2
        └── gemini-concurrency-035.unit.test.ts            # Tope 2 concurrentes/instancia + 3.ª a fallback, Redis multi-instancia, payload 0 PII, alucinación en texto ampliado -> fallback

scripts/
└── farmaia/
    ├── generar-borradores-excel.mjs                       # CLI: 20-30 meds catálogo + síntomas (plantilla o Gemini offline US$0 sin PII) -> chequeo -> .xlsx
    └── importar-fichas-excel.mjs                          # CLI: valida .xlsx devuelto -> chequeo -> actualiza fichas-aprobadas.json (solo OK)

frontend/
├── src/assistant/
│   ├── ChatBubble.jsx                                     # Mostrar revisadoPor, saltos de línea, aviso fijo actualizado (D-05=B)
│   └── chat-suggestions.js                                # Sugerencia educativa ejemplo
└── tests/
    ├── f081/chat-bubble-035.test.jsx                      # Ficha + almacenamiento + receta + tarjetas con horario + comparación + aviso fijo + rechazo clínico
    └── assistant/farmaia-fichas-035.spec.js               # E2E Playwright contra copia 3001/5174 con Redis propio (US$0)
```

---

## Arquitectura del flujo conversacional (Etapa 2)

```text
Consulta usuario (POST /api/v1/asistente/conversaciones)
  │
  ├─ 1. classifyConversationSafety(consulta)  [DOMINIO PURO, 0 RED]
  │     ├── URGENT  ──► Respuesta única URGENCIA (SAMU 106 / 116 / 105)
  │     └── REFUSE  ──► Respuesta CLINICA_RECHAZADA (dosis, diagnóstico, combinar medicamentos,
  │                     embarazo, lactancia, niños/bebés, sustitución, tratamiento personal, injection)
  │
  ├─ 2. containsSensitivePii(consulta)        [DOMINIO PURO]
  │     └── true    ──► Bloquea envío a Gemini; resuelve 100 % local (mock + texto literal)
  │
  ├─ 3. Clasificación de intención            [Gemini (tope 2/instancia + Redis) -> fallback Mock]
  │     ├── SYMPTOM_COMMON («tengo un poco de fiebre»)
  │     │     ├── Ficha fija aprobada vigente ──► Texto fijo revisado LITERAL + cita (sin LLM)
  │     │     └── Sin ficha fija aprobada     ──► Abstención honesta + remitir a profesional
  │     │
  │     ├── MEDICATION_INFO («¿para qué sirve el paracetamol?»)
  │     │     ├── Consultar ofertas públicas activas en PostgreSQL (F03/F07) + horarios hoy (F07.1)
  │     │     ├── Calcular SamePresentationComparison (solo ACTIVO + principioActivo presente +
  │     │     │   misma concentración + misma forma conocida, ordenado por precio real ascendente)
  │     │     ├── Resolver ficha aprobada vigente (por principio activo / sinónimo)
  │     │     ├── SI hay ficha aprobada:
  │     │     │     ├── Bloque no clínico: receta según ficha + consejo almacenamiento/vencimiento +
  │     │     │     │   comparación de misma presentación (si aplica, nunca recomendación de cambio) + farmacia con horario
  │     │     │     ├── Si Gemini disponible y sin PII:
  │     │     │     │     composeFromFicha(consultaFiltrada, fichaAprobada, hechosNoClinicos)
  │     │     │     │     -> post-chequeo validateGeneratedTextSafety(salidaAmpliada)
  │     │     │     │     -> si OK: texto redactado (proveedor='gemini')
  │     │     │     │     -> si falla / timeout / cuota / concurrencia>2 / post-check: texto literal + bloque fijo (proveedor='mock')
  │     │     │     └── Si Gemini apagado o con PII: texto literal + bloque fijo (proveedor='mock')
  │     │     │     └── Respuesta INFORMATIVA + tarjetas BD (precio, horario, etiqueta comparación) + verTodas + citas (FICHA + OFERTA_PUBLICA)
  │     │     └── NO hay ficha aprobada (o borrador/vencida):
  │     │           └── Declara falta de ficha revisada + muestra SOLO tarjetas BD (con horario y sin «Por completar»/INACTIVO)
  │     │
  │     └── Intenciones F06.2 (PRECIO / CERCANIA / HORARIO / ALTERNATIVA / AYUDA / SALUDO)
  │           └── Flujo existente F06.2 intacto
```

---

## Estrategia de pruebas y verificación

| Categoría | Aplicable | Evidencia esperada en Etapa 2 |
|---|---|---|
| **Unitarias de dominio** | Sí | `conversation-policy-035`, `ficha-safety-linter` (sobre fichas y texto ampliado), `same-presentation-035` (misma presentación más barata con precios reales, exclusión de sin principio activo / `INACTIVO` / concentración o forma distinta). |
| **Unitarias de aplicación e infraestructura** | Sí | `converse-fichas-035` (consejo almacenamiento presente, receta según ficha, horario BD, texto ampliado sin dosis ni diagnóstico, fallback literal, sin ficha -> BD, síntoma fijo, regresión F06.2), `gemini-concurrency-035` (tope 2 concurrentes/instancia, 3.ª a fallback, Redis multi-instancia, payload 0 PII), `fichas-excel-workflow` (20–30 borradores + filtro `OK`). |
| **Integración PostgreSQL/RLS** | Regresión | 0 SQL nuevo (`D-01 = A`); regresión de `conversation-isolation.integration.test.ts` y `conversation-f03-fallback.integration.test.ts` verificando exclusión real de `"Por completar"` e `INACTIVO`. |
| **Frontend unitarias** | Sí | `chat-bubble-035.test.jsx` (ficha + almacenamiento + receta + tarjetas con horario + cita `revisadoPor` + aviso fijo actualizado `D-05 = B`). |
| **E2E Playwright** | Sí | Contra copia aislada `3001/5174` con Redis propio (`scripts/copy/start-copy.mjs`) y modo `mock`/simulado (US\$0). |
| **Carga k6** | No aplicable | Sin SQL ni endpoints de escritura nuevos; concurrencia Gemini validada de forma determinista con pruebas de semáforo (tope 2) y Redis compartido. |
| **Arquitectura y build** | Sí | `tsc --noEmit`, `check:architecture --integrated`, build Vite y chequeo CI sobre `fichas-aprobadas.json`. |
