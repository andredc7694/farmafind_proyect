# Registro de aprobaciones — Spec 034 (`feat/034-importacion-directa`)

## 2026-12-08 — Decisiones D-01..D-04 y aprobación de Incremento `034a`

- **Aprobado por:** Andre (respuesta expresa en conversación el 2026-12-08).
- **Alcance aprobado:** Únicamente **Incremento `034a` (`T001`–`T014`)**: normalización OOXML + lectura de valor guardado de fórmulas, fixture sintético tipo `FAR001`, detector determinista con 3 obligatorios y limpieza automática, y puerto opcional de ayuda con Gemini apagado por defecto (`US$0`, transporte simulado en pruebas).
- **Decisiones registradas:**
  - **D-01:** Sí — enviar solo encabezado también en columnas de farmacia, código, contacto o persona; interruptor apagado por defecto en el código (`FARMAFIND_IMPORT_AI_ADVISOR=mock`); sub-límite diario propio en Redis de `50` llamadas/día, separado del asistente (`import_ai`).
  - **D-02:** Incluir también al rol `ADMINISTRADOR` de la farmacia **solo** si tiene delegación activa `inventory.import.confirm` (`DUENO` entra siempre; `TRABAJADOR` solo con delegación activa).
  - **D-03:** Sí — componer `<forma o envase> x <unidades>` cuando falte columna `Presentación`.
  - **D-04:** `034a` (`T001`–`T014`) **APROBADO**. `034b`, las dos propuestas SQL (`f02_010_direct_import.sql` y `f04_011_reserve_active_medication.sql`) y la propuesta de enmienda constitucional (`v3.0.0`) **NO están aprobados todavía** y requieren revisión de los ajustes solicitados y aprobación expresa antes de ejecutarse.
