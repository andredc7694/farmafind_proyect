# Quickstart de validación — Importación directa (Spec 034)

> Guía de verificación para Etapa 2 (una vez aprobados spec, plan, tasks, enmienda v3.0.0 y propuestas SQL).  
> **Regla de entorno**: Nunca ejecutar contra las bases DEMO (`farmafind_f01_test_d0570879cf41`, `farmafind_f01_test_0e5a2f669e60`), ni contra `farmafind_f01_test`, ni contra Redis `56379`.

## Prerrequisitos

1. Worktree `.cache/wt-034-importacion-directa` en rama `feat/034-importacion-directa`.
2. Contenedores TEST (`farmafind-f025-postgres` en `127.0.0.1:55431` y Redis propio de pruebas en puerto separado del `56379`) únicamente al correr pruebas de integración / E2E.
3. Base PostgreSQL efímera nueva (`farmafind_f01_test_<12hex>`), migrada con `scripts/db/migrate-all.mjs --env=test`.

## Escenarios de verificación 034a (sin BD / sin enmienda)

1. **Normalización OOXML y fórmulas (`file-parser.ts`)**:
   - Generar archivo sintético equivalente a `FAR001` (hojas `Medicamentos` con 1 000 filas en tabla y `Información`, prefijo `x:` en XML, `Target="/xl/tables/table1.xml"`, más una celda fórmula con valor cacheado).
   - Verificar carga exitosa, preservación de `farma.xlsx` y `.csv`, y rechazo de zip bombs, macros (`vbaProject`), vínculos externos (`externalLinks`), objetos (`embeddings`) y contraseñas.
2. **Detección inteligente (`column-detector.ts`)**:
   - Verificar que solo `nombre`, `precioReferencial` y `cantidadFisica` son obligatorios.
   - Verificar que `Principio activo` sirve como `nombre` cuando no hay columna de nombre, `Stock simulado` gana a `Unidades por envase`, `Precio envase (PEN)` mapea a precio, `Moneda` se detecta como metadato y `Unidades por envase` preserva las 1 000 identidades únicas.
   - Verificar limpieza de `"S/ 10,50"`, `"10.5 PEN"`, redondeo a 2 decimales y clasificación `"No especificada"`.
3. **Gemini opcional simulado (`column-advisor`)**:
   - Con transporte simulado: probar respuesta válida, respuesta con columna inexistente (descartada), timeout/error 500 (respaldo determinista) y cuota Redis agotada (respaldo determinista). Verificar que el payload nunca incluye muestras de precio, cantidad, moneda, farmacia, código ni correos/teléfonos.

## Escenarios de verificación 034b (bases efímeras + copia 3001/5174)

1. **Autorización en BD**:
   - `DUEÑO` y `TRABAJADOR` con `inventory.import.confirm` importan directamente.
   - `TRABAJADOR` sin `inventory.import.confirm`, rol distinto o `DUEÑO` de otra farmacia reciben rechazo desde PostgreSQL RLS.
2. **Vista previa y carga directa atómica**:
   - Vista previa con 0 escrituras en BD mostrando `NUEVO`, `SE_ACTUALIZARA`, `SIN_CAMBIOS` y `EXCLUIDA` (incluyendo `CONFLICTO_RESERVA`).
   - Confirmación única `"Importar al inventario"` con confirmación explícita de exclusiones: actualiza inventario válido, deja intacta la fila en conflicto de reserva y los productos ausentes del Excel, registra movimientos con responsable e invalida caché Redis.
   - Producto nuevo sin principio activo entra como `"Por completar"` fuera de búsqueda pública y se autocompleta en una segunda importación con principio activo.
   - Reintento con la misma `Idempotency-Key` no duplica registros; lote con >1 000 nuevos es rechazado atómicamente.
3. **Panel del administrador**:
   - Lista importaciones sin precios ni stock y ejecuta `"Desactivar producto"`: desaparece de la búsqueda pública, rechaza nuevas reservas en `f04.reserve_stock`, audita actor/fecha/motivo y no se reactiva al reimportar.
