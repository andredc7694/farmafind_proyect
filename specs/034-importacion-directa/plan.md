# Implementation Plan: Importación directa al inventario (Spec 034)

**Branch**: `feat/034-importacion-directa` | **Date**: 2026-12-08 | **Spec**: [spec.md](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-034-importacion-directa/specs/034-importacion-directa/spec.md)  
**Input**: Feature specification from `specs/034-importacion-directa/spec.md`

> **ESTADO ACTUAL**: `034a` (`T001`–`T014`) aceptado por Andre; `034b` (`T015`–`T029`), la enmienda constitucional `v3.0.0` y ambas migraciones SQL (`f02/010` con ajuste Opción A `ADD COLUMN IF NOT EXISTS principio_activo text` y `f04/011`) aprobados expresamente por Andre el 2026-12-08. Despliegue a producción pendiente de autorización aparte.

## Summary

Dividir la entrega en dos incrementos verificables:
1. **`034a` (Lectura y detección)**: Normalizar paquetes `.xlsx` en memoria (retirar prefijo `x:` en XML SpreadsheetML y resolver rutas absolutas de tablas en `.rels`, leer valor guardado de fórmulas sin evaluarlas, conservando límites, anti-zip-bomb y rechazo de macros/vínculos), mejorar el detector determinista (`column-detector.ts` con solo 3 campos obligatorios, limpieza automática, `Moneda`, `Unidades por envase`, `"No especificada"`), mostrar/editar mapeo previo reutilizando perfiles, y añadir un puerto independiente de ayuda opcional con Gemini (apagado por defecto, US$0, privacidad estricta y cuotas Redis).
2. **`034b` (Carga directa y panel del administrador)**: Tras aprobación de la enmienda constitucional v3.0.0 y de las propuestas SQL aditivas (`f02/010` y `f04/011`), habilitar vista previa directa de solo lectura, botón único `"Importar al inventario"` para `DUEÑO`, `ADMINISTRADOR` con `inventory.import.confirm` y `TRABAJADOR` con `inventory.import.confirm` validado en PostgreSQL (D-02), creación automática de catálogo hasta 1 000 nuevos/lote, estado `"Por completar"` sin principio activo y autocompletado posterior, exclusiones confirmadas sin frenar el resto, protección de reservas, idempotencia, invalidación de caché Redis, conservación de propuestas F02.2, y panel del administrador (sin precios ni stock) con acción `"Desactivar producto"`.

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 22/24) en backend; React + Vite + JavaScript/JSX en frontend; PostgreSQL 16+ con RLS; Redis 7+.  
**Primary Dependencies**: `@excel.js/exceljs@0.15.0`, `csv-parse@7.0.3`, `busboy@1.6.0`, `express@5.2.1`, `pg@8.23.1`, `redis@6.0.0`, `node:zlib` nativo para normalización ZIP/XML (sin agregar dependencias nuevas).  
**Storage**: PostgreSQL (esquemas `f01`, `f02`, `f03`, `f04`) + Redis (caché búsqueda F03 y cuotas diarias compartidas `RedisDailyQuotaStore`).  
**Testing**: Vitest (unitarias e integración con PostgreSQL efímero y Redis de prueba, transporte HTTP simulado para Gemini) + Playwright (E2E en copia temporal `3001/5174` con Redis propio).  
**Target Platform**: Linux/Windows local TEST/DEMO y contenedor Docker Lightsail en producción.  
**Project Type**: Monolito modular web (Clean Architecture en `backend/src/modules/*` + SPA `frontend/src/*`).  
**Performance Goals**: Lectura e inspección de archivo de 1 000–5 000 filas < 3 s; carga directa de 1 000 productos en una transacción PostgreSQL acotada; timeout de IA opcional <= 5 s con fallback determinista inmediato.  
**Constraints**: Costo US$0 (Gemini apagado por defecto; sin claves ni servicios nuevos de AWS); cero `BYPASSRLS`; cero `DROP CASCADE`; SQL aprobado inmutable por SHA-256 LF; sin acceso a bases DEMO ni Redis `56379`.  
**Scale/Scope**: Hasta 5 MB, 20 hojas, 50 columnas, 5 000 filas totales y hasta 1 000 productos nuevos al catálogo por lote de importación directa.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio / Regla | Estado en `034a` | Estado en `034b` | Nota |
|---|---|---|---|
| **I, XVII, XVIII (SDD + aprobaciones)** | Cumple | Cumple | Spec, plan, tasks y propuestas pendientes de aprobación expresa de Andre antes de programar. |
| **II, IV, V, VI (Módulos, Stack, Clean Architecture)** | Cumple | Cumple | Mantiene módulos separados; `inventario` usa puertos propios sin acoplarse a `asistente-ia` ni dependencias en `domain/`. |
| **VII, VIII (PostgreSQL oficial, RLS, sin BYPASSRLS)** | N/A (sin BD) | Cumple | `f02.can_direct_import` en `f01_policy_owner`; funciones `SECURITY DEFINER` bajo `f022_catalog` y `f04_stock_executor` (`NOLOGIN NOBYPASSRLS`), `FORCE RLS` en auditoría. |
| **IX (Redis Cache-Aside e invalidación post-commit)** | Cumple | Cumple | Invalidación tras `COMMIT` en carga directa y desactivación administrativa; cuotas Gemini en Redis fail-closed. |
| **XIII, XX (Pruebas, datos ficticios, privacidad, US$0)** | Cumple | Cumple | Fixture sintético sin subir `FAR001`; Gemini simulado y apagado por defecto; minimización estricta ante términos gratuitos de Gemini. |
| **Restricciones — Regla histórica de Inventario (líneas 330–337)** | **Cumple** | **CONFLICTO DECLARADO** | La regla actual exige que una fila inválida o no conciliada bloquee todo el archivo. **Resolución**: `propuesta-enmienda-constitution.md` (v3.0.0) lista para aprobación humana antes de implementar `034b`. |

## Project Structure

### Documentation (this feature)

```text
specs/034-importacion-directa/
├── spec.md                              # Especificación dividida en 034a y 034b
├── plan.md                              # Este plan
├── research.md                          # Diagnóstico exacto de FAR001, términos Gemini e impacto BD
├── data-model.md                        # Modelo de dominio, SQL aditivo y matriz RLS
├── quickstart.md                        # Escenarios de validación reproducibles
├── propuesta-enmienda-constitution.md   # Propuesta v3.0.0 (NO aplicada)
├── checklists/
│   └── requirements.md                  # Checklist de calidad de spec
├── contracts/
│   └── direct-import.openapi.yaml       # Contratos OpenAPI de 034a y 034b
├── sql/
│   ├── f02_010_direct_import.sql        # SHA-256 LF: 9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820
│   └── f04_011_reserve_active_medication.sql # SHA-256 LF: 7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E
└── tasks.md                             # Tareas numeradas separadas en Bloque A (034a) y Bloque B (034b)
```

### Source Code (planned in Stage 2, after approval)

```text
backend/
├── migrations/                          # (Solo 034b, tras aprobación de SQL)
│   ├── f02/010_direct_import.sql
│   └── f04/011_reserve_active_medication.sql
├── src/
│   ├── shared/external-services/config.ts
│   ├── modules/inventario/
│   │   ├── domain/
│   │   │   ├── column-detector.ts       # (034a) 3 obligatorios, prioridades, Moneda, Unidades por envase
│   │   │   ├── importacion.ts           # (034a/b) limpieza precios, presentación compuesta, directa
│   │   │   └── column-advisor.ts        # (034a) validación estricta y sanitización de muestras IA
│   │   ├── application/
│   │   │   ├── ports.ts                 # (034a/b) puertos propios (ColumnMappingAdvisorPort, DirectImport...)
│   │   │   ├── inspect-import.ts        # (034a) umbral mínimo 3 campos + fallback IA opcional
│   │   │   ├── direct-import.ts         # (034b) vista previa solo lectura + ejecución idempotente
│   │   │   └── admin-catalog-imports.ts # (034b) listado admin + desactivar producto + invalidación
│   │   ├── infrastructure/
│   │   │   ├── xlsx-normalizer.ts       # (034a) normalizador OOXML en memoria (node:zlib)
│   │   │   ├── file-parser.ts           # (034a) normalización previa + valor guardado de fórmulas
│   │   │   ├── gemini-column-advisor.ts # (034a) adaptador opcional Gemini + cuota Redis + fallback
│   │   │   ├── direct-import-repository.ts # (034b) repositorio PostgreSQL bajo RLS
│   │   │   ├── admin-imports-repository.ts # (034b) llamadas SECURITY DEFINER admin
│   │   │   └── migrate.ts               # (034b) registrar hash aprobado de 010
│   │   └── presentation/
│   │       ├── import-router.ts         # (034a/b) analizar + rutas directas
│   │       └── admin-imports-router.ts  # (034b) rutas admin /plataforma/catalogo/...
│   └── identity-app.ts                  # (034a/b) cableado puertos y router admin
└── tests/
    ├── f02/                             # Unitarias e integración en bases efímeras (034a + 034b)
    └── f021/                            # Regresión farma.xlsx, CSV y límites

frontend/
├── src/
│   ├── inventory/
│   │   ├── ImportPreview.jsx            # (034a/b) tabla de mapeo editable + flujo único "Importar al inventario"
│   │   ├── DirectPreviewResults.jsx     # (034b) estados Nuevo / Se actualizará / Sin cambios / Excluida
│   │   ├── ExclusionConfirm.jsx         # (034b) confirmación explícita de exclusiones
│   │   ├── InventoryTable.jsx           # (034b) etiqueta "Por completar"
│   │   └── inventory-client.js          # (034a/b) clientes API + Idempotency-Key
│   └── inventory/CatalogReview.jsx      # (034b) pestaña/sección Importaciones y "Desactivar producto"
└── tests/
    └── ...                              # Pruebas unitarias Vitest + E2E Playwright en copia 3001/5174

scripts/
├── db/migrate-all.mjs                   # (034b) registrar hashes de f02/010 y f04/011 tras aprobación
└── f02/far001-synthetic.mjs             # (034a) generador de fixture sintético equivalente a FAR001
```

## Propuestas SQL y hashes verificados (LF)

| Propuesta | Destino tras aprobación | SHA-256 sobre LF |
|---|---|---|
| `specs/034-importacion-directa/sql/f02_010_direct_import.sql` | `backend/migrations/f02/010_direct_import.sql` | `9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820` |
| `specs/034-importacion-directa/sql/f04_011_reserve_active_medication.sql` | `backend/migrations/f04/011_reserve_active_medication.sql` | `7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E` |

> Nota de orden en bases nuevas/CI: `f02/010_direct_import.sql` incluye `ADD COLUMN IF NOT EXISTS principio_activo text` (Opción A aprobada por Andre el 2026-12-08, propuesta en commit `3ba2f22`) porque `f02` se aplica antes que `f03/001_public_search.sql` al migrar desde cero. Es 100 % idempotente en bases existentes y con `f03/001`.

### Nota sobre alcance RLS en `f02.inventario` y `f02.movimiento`

- La migración aprobada `backend/migrations/f02/003_inventory.sql` ya otorga a `inventory.import.confirm` lectura, alta y cambio en `f02.inventario` (`inventario_lectura`, `inventario_alta`, `inventario_cambio`) y alta en `f02.movimiento` (`movimiento_alta`). En PostgreSQL las políticas RLS permisivas se combinan con `OR`, por lo que `010` **no** añade políticas nuevas sobre `f02.inventario` ni `f02.movimiento` (se eliminaron las 4 políticas redundantes y `f02.is_active_pharmacy_owner` para mantener la superficie mínima).
- El acceso fuera de importación para un actor que solo posee `inventory.import.confirm` ya existía a nivel RLS desde `003` y está protegido por la capa de autorización HTTP (`authorizeInventoryContext`, que exige `inventory.read`, `inventory.write` o `inventory.history` según el endpoint). Esto no es una corrección introducida por la spec 034.
- **Mejora futura opcional (fuera de spec 034):** encapsular o acotar las escrituras de `f02.inventario`/`f02.movimiento` durante importaciones mediante una migración dedicada si más adelante se decide retirar `inventory.import.confirm` de las políticas base de `003`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Enmienda constitucional v3.0.0 (reemplazar bloqueo total por archivo) | Requerimiento expreso de `034b`: una fila inválida, duplicada o con conflicto de reserva se excluye con confirmación sin frenar el resto | Mantener el bloqueo total hace inviable la carga directa de inventarios reales de farmacias |
| Migración aditiva `f04/011_reserve_active_medication.sql` | `f04.reserve_stock` actualmente no valida `f02.medicamento.estado = 'ACTIVO'` | Validar solo en backend permitiría reservas si cambia el estado concurrentemente o desde SQL |
