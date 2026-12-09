# Acceptance: Spec 036 — Venta por envase, fracción y unidad (`T036`)

**Fecha:** `2026-12-09`  
**Veredicto de Andre:** **ACEPTADO**  
**Código evaluado:** `main` en `a6d2262` (PR #53 Etapa `036b` + PR #54 Etapa `036c`, 82 migraciones cerradas, Gate 6 = `0`).

## Entorno de verificación
- Copia local aislada en puertos `127.0.0.1:3001` (API) y `127.0.0.1:5174` (Web), con PostgreSQL 18.6 efímero (`55432`) y Redis 7 efímero (`16389`), 3 usuarios de prueba locales (`FAR001`, `FAR002` y cliente).
- Producción, `.env.production`, DEMO (`3000/5173`), Redis `56379` y `farmafind_f01_test` no fueron tocados.
- Copia aislada apagada y eliminada (contenedores efímeros y worktree temporal `.cache/wt-t036-acceptance`) tras la aceptación.

## Flujo validado por Andre en navegador
- Importación Excel con avisos no bloqueantes y compatibilidad de archivo solo-envase.
- Inventario desglosado en envases + unidades sueltas.
- Edición manual de stock y precios por nivel.
- Configuración del precio mínimo por unidad por farmacia.
- Búsqueda pública mostrando opciones reales publicadas de ambas farmacias (`FAR001` y `FAR002`) y precio unitario de referencia.
- Reserva por blíster (`FRACCION`) desde cliente y entrega desde farmacia con descuento exacto en unidades base.
- Comparación en FarmaIA mostrando opciones reales y equivalencia referencial.

## Estado de despliegue
- **Sin despliegue a producción todavía.** Pendiente ensayo `T015` sobre `pg_dump` fresco de producción y autorización expresa aparte para el despliegue conjunto `036b + 036c`.
