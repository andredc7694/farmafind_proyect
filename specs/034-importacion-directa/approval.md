# Registro de aprobaciones — Spec 034 (`feat/034-importacion-directa`)

## 2026-12-08 — Decisiones D-01..D-04 y aprobación de Incremento `034a`

- **Aprobado por:** Andre (respuesta expresa en conversación el 2026-12-08).
- **Alcance aprobado:** Únicamente **Incremento `034a` (`T001`–`T014`)**: normalización OOXML + lectura de valor guardado de fórmulas, fixture sintético tipo `FAR001`, detector determinista con 3 obligatorios y limpieza automática, y puerto opcional de ayuda con Gemini apagado por defecto (`US$0`, transporte simulado en pruebas).
- **Decisiones registradas:**
  - **D-01:** Sí — enviar solo encabezado también en columnas de farmacia, código, contacto o persona; interruptor apagado por defecto en el código (`FARMAFIND_IMPORT_AI_ADVISOR=mock`); sub-límite diario propio en Redis de `50` llamadas/día, separado del asistente (`import_ai`).
  - **D-02:** Incluir también al rol `ADMINISTRADOR` de la farmacia **solo** si tiene delegación activa `inventory.import.confirm` (`DUENO` entra siempre; `TRABAJADOR` solo con delegación activa).
  - **D-03:** Sí — componer `<forma o envase> x <unidades>` cuando falte columna `Presentación`.
  - **D-04:** `034a` (`T001`–`T014`) **APROBADO**. `034b`, las dos propuestas SQL (`f02_010_direct_import.sql` y `f04_011_reserve_active_medication.sql`) y la propuesta de enmienda constitucional (`v3.0.0`) **NO están aprobados todavía** y requieren revisión de los ajustes solicitados y aprobación expresa antes de ejecutarse.

## 2026-12-08 — Revisión de `034a` y ajuste final de superficie RLS en `f02_010_direct_import.sql`

- **`034a` (`T001`–`T014`):** **ACEPTADO** por Andre tras revisión.
- **Superficie RLS de `f02_010_direct_import.sql`:** Se retiraron las 4 políticas redundantes sobre `f02.inventario` y `f02.movimiento` (`inventario_lectura_directa`, `inventario_alta_directa`, `inventario_cambio_directo`, `movimiento_alta_directa`) y la función `f02.is_active_pharmacy_owner(uuid)`, conservando `f02.can_direct_import(uuid)` (D-02) y las políticas acotadas sobre `f02.importacion`, `f02.importacion_fila`, `f02.importacion_incidencia` y `f02.perfil_importacion`.
- **Aclaración RLS (sin presentarlo como corrección nueva):** El acceso de lectura y escritura sobre `f02.inventario` y alta en `f02.movimiento` para `inventory.import.confirm` ya existía en la migración aprobada `f02/003_inventory.sql` y está protegido fuera de importación por la capa HTTP (`authorizeInventoryContext`). Retirar o encapsular ese alcance en `003` queda anotado únicamente como mejora futura opcional, fuera de la spec 034.
- **SHA-256 (LF) vigentes pendientes de aprobación expresa para `034b`:**
  - `specs/034-importacion-directa/sql/f02_010_direct_import.sql`: `BF5CD31A3F42F0D52C12BD961AD35DE362D9996E4B0D5EDBD2E07223026C94A3`
  - `specs/034-importacion-directa/sql/f04_011_reserve_active_medication.sql`: `7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E`

## 2026-12-08 — Aprobación expresa de Andre para `034b` (`T015`–`T029`)

- **Aprobado por:** Andre (aprobación expresa en conversación el 2026-12-08).
- **Elementos aprobados:**
  - `backend/migrations/f02/010_direct_import.sql` (copia literal verificada tras ajuste de 1 línea `ADD COLUMN IF NOT EXISTS principio_activo text` aprobado como Opción A para compatibilidad de orden en bases nuevas/CI antes de `f03/001`, commit propuesta `3ba2f22`, SHA-256 LF `9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820`).
  - `backend/migrations/f04/011_reserve_active_medication.sql` (copia literal verificada, sin cambios, SHA-256 LF `7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E`).
  - Enmienda constitucional `v3.0.0` (`propuesta-enmienda-constitution.md`), ratificada en `.specify/memory/constitution.md` con fecha `2026-12-08`.
- **Límite de despliegue:** Prohibido aplicar SQL en producción o modificar `.env.production` sin autorización expresa posterior.
