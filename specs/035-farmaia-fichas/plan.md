# Implementation Plan: FarmaIA con fichas revisadas (Spec 035)

**Branch**: `feat/035-farmaia-fichas` | **Date**: 2026-12-08 | **Spec**: [spec.md](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-035-farmaia-fichas/specs/035-farmaia-fichas/spec.md)  
**Input**: Feature specification from `specs/035-farmaia-fichas/spec.md`

> **ESTADO ACTUAL (ETAPA 1 — SOLO DOCUMENTACIÓN)**: Ningún archivo de producción ha sido creado ni editado. No se ha aplicado SQL ni enmienda constitucional ni tocado producción o `.env.production`. La implementación (Etapa 2) solo comienza tras aprobación expresa de Andre sobre `spec.md`, `plan.md`, `tasks.md`, las decisiones `D-01`..`D-05` y (si elige `D-02 = A`) `propuesta-enmienda-constitution.md`.

---

## Summary

Habilitar **FarmaIA con fichas revisadas** sobre el módulo `backend/src/modules/asistente-ia/` manteniendo Clean Architecture, costo **US\$0** y las prohibiciones clínicas del principio XIX:

1. **Corregir la política clínica (`domain/conversation-policy.ts`)**: separar emergencias (`URGENT`) y bloqueos clínicos duros (`REFUSE`: diagnóstico, dosis/posología, prescripción, sustitución, tratamiento personal, embarazo, lactancia, bebés/niños/menores, interacciones personales, prompt injection) de las preguntas educativas generales (`ALLOW`: «¿para qué sirve el paracetamol?», advertencias generales, si requiere receta, y molestias comunes simples como «tengo un poco de fiebre»).
2. **Chequeo automático y ciclo de fichas + Excel (sin roles ni usuarios nuevos)**: implementar el validador determinista (`domain/ficha-safety-linter.ts`) que bloquea dosis, diagnósticos y promesas de curación; generador de 20–30 borradores comunes del catálogo + síntomas comunes; exportador/importador `.xlsx` con `@excel.js/exceljs` (una fila por ficha, columnas `OK / Corrección`, `Revisado por`, `Fecha revisión`) que carga **solo** fichas aprobadas en el archivo JSON versionado (`D-01 = A`, **0 SQL nuevo**).
3. **Corregir el adaptador Gemini (`infrastructure/gemini-conversation-provider.ts`)**: eliminar el bloqueo `inFlight` de una sola llamada por instancia mediante un semáforo configurable (`maxConcurrency`, recomendado `4` en `D-05`), corregir el contador en memoria `this.calls` que no se reiniciaba al existir `quotaStore` diario en Redis, alinear timeout con `ConverseAssistant`, añadir `composeFromFicha(query, approvedFicha)` con prompt cerrado + cero PII/sesión/historial + post-chequeo determinista, y garantizar fallback al texto literal de la ficha ante cualquier fallo o falta de cuota.
4. **Orquestación `ConverseAssistant` + Frontend (`ChatBubble.jsx`)**:
   - Medicamento con ficha aprobada -> redacción Gemini acotada a la ficha (o texto literal en fallback/`mock`) + tarjetas de precios y farmacias desde PostgreSQL (F03/F07) + cita (`revisadoPor`, `revisadoEl`).
   - Medicamento sin ficha aprobada -> aviso explícito de ausencia de ficha revisada + solo tarjetas de precios y farmacias de BD.
   - Síntoma común aprobado («tengo un poco de fiebre») -> texto fijo revisado (opciones de uso habitual + cuándo acudir al médico) + cita, sin generación libre.
   - Contrato versionado `2.2` (`contracts/conversation-v2.2.openapi.yaml`) y ajustes mínimos en `ChatBubble.jsx` (mostrar `revisadoPor`, saltos de línea del texto literal y aviso transparente sobre IA externa y privacidad).

---

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 22/24) en backend; React + Vite + JavaScript/JSX en frontend; PostgreSQL 16+ (solo lectura por herramientas públicas F03/F07 existentes); Redis 7+ (`RedisDailyQuotaStore` para cuotas compartidas de Gemini).  
**Primary Dependencies**: `@excel.js/exceljs@0.15.0` (ya instalado en `backend/package.json`), `express@5.2.1`, `pg@8.23.1`, `redis@6.0.0`. **Cero dependencias externas nuevas.**  
**Storage**: Bajo `D-01 = A` (recomendada), archivo JSON versionado `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` (**0 SQL nuevo**). Precios y farmacias siguen leyéndose de PostgreSQL vía F03/F07. Cuotas diarias de Gemini en Redis (`ff:quota:ai:*`).  
**Testing**: Vitest (unitarias y de integración con transporte HTTP simulado para Gemini y fixtures sintéticos `TEST_ONLY`) + Playwright (E2E en copia temporal `3001/5174` con Redis propio y proveedor `mock`/simulado, costo US\$0).  
**Target Platform**: Local TEST/DEMO (Windows/Linux) y contenedores Docker en Lightsail (`api-1`, `api-2`).  
**Project Type**: Monolito modular web (Clean Architecture en `backend/src/modules/asistente-ia/` + SPA `frontend/src/assistant/`).  
**Performance Goals**: Respuesta local/fallback `< 150 ms` (sin contar BD); llamada Gemini con timeout `<= 5 000 ms` alineado entre adaptador y caso de uso; carga concurrente de hasta `maxConcurrency` llamadas simultáneas por instancia sin contención innecesaria.  
**Constraints**: Costo **US\$0** (capa gratuita de Gemini sin cuenta de facturación; `FARMAFIND_AI_PROVIDER=mock` por defecto en TEST/DEMO); cero PII, cookies, sesión ni historial enviados a Gemini; 0 % exposición de fichas no aprobadas; sin usuario ni rol de revisor; sin cambios en producción ni `.env.production`.  
**Scale/Scope**: 20 a 30 fichas iniciales de medicamentos comunes del catálogo + 8 a 10 fichas fijas de síntomas comunes; 2 réplicas API compartiendo cuota diaria en Redis (`250` llamadas/día y `100 000` tokens/día por defecto).

---

## Constitution Check

*GATE: Evaluado pre-diseño (Fase 0) y post-diseño (Fase 1).*

| Principio / Regla | Estado | Detalle y trazabilidad |
|---|---|---|
| **I, XVII, XVIII (SDD + aprobaciones humanas)** | Cumple | Etapa 1 solo documentación; nada de código, SQL ni enmienda aplicada hasta aprobación expresa de Andre. |
| **II, IV, V, VI (Módulos, Stack, Clean Architecture)** | Cumple | Cambios encapsulados en `asistente-ia` y `frontend/src/assistant/`; `domain/` permanece 100 % puro (sin Express, `pg`, `redis` ni `exceljs`); herramientas F03/F07 accedidas solo por puertos públicos de solo lectura. |
| **III y XIX (IA informativa + límites clínicos)** | **Alineado con propuesta `v3.1.0`** | Se conservan intactas todas las prohibiciones (nunca diagnóstico, prescripción, dosis, sustitución ni tratamiento personal). Para precisión formal de fichas de medicamentos individuales, borradores Excel y redacción acotada con Gemini, se entrega propuesta aparte `propuesta-enmienda-constitution.md` (`v3.1.0`, **D-02**). |
| **VII y VIII (PostgreSQL oficial + aislamiento RLS)** | Cumple | Precios y farmacias salen siempre de herramientas públicas F03/F07; cero tablas nuevas y cero cambios de RLS bajo `D-01 = A`. Sin acceso a inventario privado ni reservas. |
| **IX (Redis Cache-Aside y cuotas)** | Cumple | `RedisDailyQuotaStore` mantiene política `fail-closed` compartida entre `api-1` y `api-2`. Si Redis falla, cae al texto literal de la ficha sin gastar ni romper. |
| **XII y XX (US\$0, privacidad y datos ficticios)** | Cumple | Capa gratuita sin facturación, `mock` por defecto, cero PII/sesión/historial a Gemini, fixtures `TEST_ONLY` estrictamente bloqueados en `productionMode`. |
| **XIII (Pruebas según riesgo)** | Cumple | Plan de pruebas cubre casos positivos, batería negativa obligatoria (dosis, diagnóstico, embarazo, niños, prompt injection, urgencias), linter de fichas, ida y vuelta Excel, concurrencia Gemini, inspección de payload sin PII, fallback y E2E en copia `3001/5174`. |
| **XV (Continuidad documental)** | Cumple | Conserva `specs/009`, `specs/025` y `specs/030` sin reescribir historia; versiona el contrato a `2.2` (`F061-FR-020`). |

---

## Project Structure

### Documentation (this feature — creado en Etapa 1)

```text
specs/035-farmaia-fichas/
├── spec.md                              # Especificación funcional, almacenamiento, riesgos Gemini, pruebas y D-01..D-05
├── plan.md                              # Este plan de implementación
├── research.md                          # Diagnóstico real del código, almacenamiento, Excel, linter y términos Gemini
├── data-model.md                        # Entidades de dominio, máquina de estados, JSON aprobado y evaluación SQL
├── quickstart.md                        # Guía reproducible de verificación (US$0)
├── tasks.md                             # Tareas numeradas y enlazadas a historias de usuario
├── propuesta-enmienda-constitution.md   # Propuesta aparte MINOR v3.1.0 (NO aplicada)
├── checklists/
│   └── requirements.md                  # Checklist de calidad de especificación
└── contracts/
    ├── conversation-v2.2.openapi.yaml   # Contrato HTTP versionado 2.2
    └── fichas-excel-contract.md         # Contrato de hojas, columnas y validación del archivo .xlsx
```

> **Nota SQL**: Bajo `D-01 = A` (recomendada), **no existe** carpeta `specs/035-farmaia-fichas/sql/` porque no hace falta SQL nuevo. Si Andre elige `D-01 = B`, se generará `specs/035-farmaia-fichas/sql/f06_001_fichas_revisadas.sql` con SHA-256 LF antes de iniciar Etapa 2.

### Source Code (planificado para Etapa 2 — NADA escrito en Etapa 1)

```text
backend/
├── src/
│   ├── shared/external-services/
│   │   └── config.ts                                      # Añadir maxConcurrency opcional para AI (default 4, D-05)
│   ├── modules/asistente-ia/
│   │   ├── data/
│   │   │   └── fichas-aprobadas.json                      # Catálogo versionado de aprobadas (arranca vacío en prod hasta Excel firmado)
│   │   ├── domain/
│   │   │   ├── conversation-policy.ts                     # Filtro 3 niveles (URGENT / REFUSE duro / ALLOW educativo) + detector PII
│   │   │   ├── conversation-contract.ts                   # Versión 2.2, proveedor 'mock'|'gemini', Citation.revisadoPor
│   │   │   ├── ficha-model.ts                             # Tipos de dominio (MedicationFicha, SymptomFicha, texto literal estructurado)
│   │   │   └── ficha-safety-linter.ts                     # Chequeo automático anti-dosis, anti-diagnóstico y anti-promesa de curación
│   │   ├── application/
│   │   │   ├── conversation-ports.ts                      # Ampliar ConversationProvider (composeFromFicha opcional) y ReviewedFichaCatalog
│   │   │   ├── converse-assistant.ts                      # Orquestación ficha + precios BD, síntoma fijo, sin ficha -> precios BD, timeout alineado
│   │   │   └── ficha-draft-workflow.ts                    # Casos de uso puros: generar borradores (20-30 meds + síntomas) e importar aprobadas
│   │   ├── infrastructure/
│   │   │   ├── gemini-conversation-provider.ts            # Semáforo concurrencia, fix this.calls con quotaStore, composeFromFicha + post-check
│   │   │   ├── fallback-conversation-provider.ts          # Fallback en classify y composeFromFicha (devuelve null -> texto literal)
│   │   │   ├── mock-conversation-provider.ts              # Reconocer «¿para qué sirve…?», receta, advertencias y síntomas comunes
│   │   │   ├── select-conversation-provider.ts            # Pasar maxConcurrency y timeoutMs
│   │   │   ├── reviewed-ficha-catalog.ts                  # Cargador validado de JSON aprobado (separa PRODUCTION vs TEST_ONLY, chequea vigencia y linter)
│   │   │   └── fichas-excel-adapter.ts                    # Exportación/importación .xlsx con @excel.js/exceljs (una fila por ficha, OK / Corrección)
│   └── identity-app.ts                                    # Cargar catálogo aprobado (vacío/real en prod, opcional TEST_ONLY en DEMO según D-04)
└── tests/
    └── assistant/
        ├── fixtures/fichas-sinteticas-035.ts              # Fichas ficticias marcadas TEST_ONLY para pruebas y DEMO
        ├── conversation-policy-035.unit.test.ts           # Permitidas + batería negativa (dosis, diagnóstico, embarazo, niños, injection, urgencia)
        ├── ficha-safety-linter.unit.test.ts               # Bloqueo automático de dosis, diagnósticos, promesas y campos vacíos
        ├── fichas-excel-workflow.unit.test.ts             # Generación 20-30 borradores, export .xlsx, import solo OK con revisor/fecha
        ├── converse-fichas-035.unit.test.ts               # Ficha+BD, fallback literal, sin ficha->BD, síntoma fijo, regresión F06.2
        └── gemini-concurrency-035.unit.test.ts            # Concurrencia >1, cuota compartida Redis, fix contador diario, payload 0 PII

scripts/
└── farmaia/
    ├── generar-borradores-excel.mjs                       # CLI: selecciona 20-30 meds comunes del catálogo + síntomas -> chequeo -> .xlsx
    └── importar-fichas-excel.mjs                          # CLI: valida .xlsx devuelto -> chequeo -> actualiza fichas-aprobadas.json (solo OK)

frontend/
├── src/assistant/
│   ├── ChatBubble.jsx                                     # Mostrar revisadoPor en Fuentes, saltos de línea legibles, aviso actualizado
│   └── chat-suggestions.js                                # Sugerencia educativa ejemplo (p. ej. «¿Para qué sirve el paracetamol?»)
└── tests/
    ├── f081/chat-bubble-035.test.jsx                      # Renderizado ficha + tarjetas + cita + síntoma fijo + rechazo clínico
    └── assistant/farmaia-fichas-035.spec.js               # E2E Playwright contra copia 3001/5174 con Redis propio (US$0)
```

---

## Arquitectura del flujo conversacional (Etapa 2)

```text
Consulta usuario (POST /api/v1/asistente/conversaciones)
  │
  ├─ 1. classifyConversationSafety(consulta)  [DOMINIO PURO, 0 RED]
  │     ├── URGENT  ──► Respuesta única URGENCIA (SAMU 106 / 116 / 105)
  │     └── REFUSE  ──► Respuesta CLINICA_RECHAZADA (dosis, diagnóstico, embarazo, niños,
  │                     sustitución, tratamiento personal, prompt injection)
  │
  ├─ 2. hasSensitivePii(consulta)             [DOMINIO PURO]
  │     └── true    ──► Bloquea envío a Gemini; resuelve 100 % local (mock + texto literal)
  │
  ├─ 3. Clasificación de intención            [Gemini (si permitido y con cuota) -> fallback Mock]
  │     ├── SYMPTOM_COMMON (ej. «tengo un poco de fiebre»)
  │     │     ├── Ficha fija aprobada vigente ──► Devuelve texto fijo revisado LITERAL + cita (sin LLM)
  │     │     └── Sin ficha fija aprobada     ──► Abstención honesta + remitir a profesional
  │     │
  │     ├── MEDICATION_INFO (ej. «¿para qué sirve el paracetamol?»)
  │     │     ├── Buscar ofertas públicas en PostgreSQL (F03/F07, máx. 3 tarjetas)
  │     │     ├── Resolver ficha aprobada vigente (por principio activo / sinónimo)
  │     │     ├── SI hay ficha aprobada:
  │     │     │     ├── Si Gemini disponible y sin PII:
  │     │     │     │     composeFromFicha(consultaFiltrada, fichaAprobada)
  │     │     │     │     -> post-chequeo validateFichaSafety(salida)
  │     │     │     │     -> si OK: texto redactado (proveedor='gemini')
  │     │     │     │     -> si falla / timeout / cuota / post-check: texto literal de ficha (proveedor='mock')
  │     │     │     └── Si Gemini apagado o con PII: texto literal de ficha (proveedor='mock')
  │     │     │     └── Respuesta INFORMATIVA + tarjetas BD (si hay) + verTodas + cita FICHA (revisadoPor/fecha) + citas OFERTA_PUBLICA
  │     │     └── NO hay ficha aprobada (o borrador/vencida):
  │     │           └── Declara expresamente falta de ficha revisada + muestra SOLO tarjetas BD (o abstención/sugerencia si 0 ofertas)
  │     │
  │     └── Intenciones F06.2 (PRECIO / CERCANIA / HORARIO / ALTERNATIVA / AYUDA / SALUDO)
  │           └── Flujo existente F06.2 intacto (tarjetas BD, aclaraciones, «¿Quisiste decir…?»)
```

---

## Estrategia de pruebas y verificación

| Categoría | Aplicable | Evidencia esperada en Etapa 2 |
|---|---|---|
| **Unitarias de dominio** | Sí | `conversation-policy-035`, `ficha-safety-linter`, `ficha-model` (incluyendo todos los casos negativos exigidos: dosis, diagnóstico, embarazo, niños, lactancia, sustitución, urgencias, prompt injection). |
| **Unitarias de aplicación e infraestructura** | Sí | `converse-fichas-035`, `gemini-concurrency-035` (4 llamadas simultáneas, cuota compartida 2 instancias Redis, payload sin PII, timeout alineado, post-chequeo de alucinación), `fichas-excel-workflow` (roundtrip 20–30 borradores + filtro estricto `OK`). |
| **Integración PostgreSQL/RLS** | Regresión | Ningún cambio de esquema bajo `D-01 = A`; se ejecuta regresión de `conversation-isolation.integration.test.ts` y `conversation-f03-fallback.integration.test.ts` para acreditar cero regresión de aislamiento. |
| **Frontend unitarias** | Sí | `chat-bubble-035.test.jsx` (ficha + tarjetas + `revisadoPor`, síntoma fijo, rechazo clínico, aviso transparente). |
| **E2E Playwright** | Sí | Contra copia aislada `3001/5174` con Redis propio (`scripts/copy/start-copy.mjs`) y proveedor `mock`/simulado (US\$0), sin tocar DEMO `3000/5173`. |
| **Carga k6** | No aplicable a cambios de BD | Justificación: no introduce consultas SQL nuevas; la concurrencia de Gemini se verifica con pruebas deterministas de semáforo y Redis compartido. |
| **Arquitectura y build** | Sí | `tsc --noEmit`, `check:architecture --integrated`, build Vite y chequeo CI sobre `fichas-aprobadas.json`. |
