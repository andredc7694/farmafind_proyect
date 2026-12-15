# Aprobación humana — Spec 037 (Rediseño integral del frontend)

## Etapa `037a` y autorización de Fase 1 · 2026-12-12

- **Aprobado por**: Andre (aprobación humana expresa el `2026-12-12`).
- **Revisión aprobada**: rama `feat/037-rediseno-frontend`, commit `95f198c` (`spec.md`, `plan.md`, `research.md`, `design-system.md`, `tasks.md`, `quickstart.md`, `checklists/requirements.md`).
- **Decisiones aprobadas**:
  - `D-01 = A`: `chart.js` v4 (MIT, US$0, registro modular tree-shaken) con wrapper propio `<ChartCanvas>` para React 19.
  - `D-02 = A`: `@fontsource-variable/inter` (fuente Inter autohospedada local, sin CDN).
  - `D-03 = A`: retirar el bloque técnico «FarmaFind — Bootstrap» de `/` en Fase 2 conservando `/bootstrap` y actualizando las 2 pruebas F00/F08.
  - `D-04 = A`: barra pública estricta con 4 enlaces (`Inicio`, `Buscar medicamentos`, `Farmacias`, `Registrar mi farmacia`) + acceso al panel desde `Mi cuenta` / menú lateral propio de farmacia y admin (sin rutas admin sueltas en la barra pública).
  - `D-05 = A`: gráfico comparador de precio unitario en el panel de comparación y como tarjeta plegable opcional en resultados con ≥ 2 ofertas comparables.
- **Alcance autorizado ahora**: **SOLO Fase 1** (`T001`–`T010`: sistema de diseño y estructura global), sin cambios de lógica, API, permisos ni validaciones; PR a `main` con CI en verde (sin merge todavía) y copia local aislada en puertos aparte para revisión visual de Andre en claro, oscuro, escritorio y celular.
- **Pendiente de aprobación posterior**: merge de Fase 1, Fases 2–6 y despliegue a producción.

## Aprobación de Fase 1 (`T010`) y autorización de Fase 2 · 2026-12-12

- **Aprobado por**: Andre tras revisión visual en copia local aislada (`127.0.0.1:5174`, claro/oscuro, escritorio/celular) el `2026-12-12`.
- **Autorización registrada**:
  - Marcar `T010` como aprobada.
  - Hacer merge de PR #56 a `main` mediante merge commit y actualizar carpeta principal por fast-forward.
  - Apagar y eliminar copia local aislada de Fase 1.
  - Ejecutar **Fase 2 (`T011`–`T018` — parte pública)** con PR + CI verde (sin merge) y nueva copia local aislada para revisión visual.
- **Sin despliegue a producción** (requiere autorización expresa aparte).

## Ajuste aprobado de Fase 2 (Opción A · retiro de `/search/mapa` y actualización de `D-04`) · 2026-12-12

- **Aprobado por**: Andre el `2026-12-12` antes de aprobar `T018`.
- **`D-04` actualizada (3 enlaces públicos)**: `Inicio`, `Buscar medicamentos` y `Registrar mi farmacia` (se quita «Farmacias» de la barra; `/search/mapa` y `/mapa` redirigen a `/search?vista=mapa`).
- **Unificación en `Buscar medicamentos` (`/search`)**: con el campo medicamento vacío y vista `Mapa`, lista y mapa de farmacias verificadas mediante endpoints F07 ya existentes (`createGeolocationClient`), radio simple `5 / 10 / 20 km` (`10` por defecto), sin latitud/longitud manuales, horario semanal completo (`PublicOpeningHours`) y enlace «Ver destino en OpenStreetMap» (`PharmacyDirections`), retirando `NearbyPharmacies.jsx` y sus pruebas obsoletas. Sin cambios en backend, API, permisos ni SQL.

## Aprobación de Fase 2 (`T018`) y autorización de Fase 3 · 2026-12-12

- **Aprobado por**: Andre tras revisión visual en copia local aislada (`127.0.0.1:5174`, con ajuste de Opción A) el `2026-12-12`.
- **Autorización registrada**:
  - Marcar `T018` como aprobada.
  - Hacer merge de PR #57 a `main` mediante merge commit y actualizar carpeta principal por fast-forward.
  - Apagar y eliminar copia local aislada de Fase 2.
  - Ejecutar **Fase 3 (`T019`–`T025` — cuenta y reservas del cliente)** con PR + CI verde (sin merge) y nueva copia local aislada para revisión visual. Avisar primero si se detectan pantallas obsoletas o duplicadas antes de retirarlas.
- **Sin despliegue a producción**.

## Aprobación de Fase 3 (`T025`) y autorización de Fase 4 (con Opción 2 condicionada) · 2026-12-12

- **Aprobado por**: Andre tras revisión visual en copia local aislada (`127.0.0.1:5174`) el `2026-12-12`.
- **Autorización registrada**:
  - Marcar `T025` como aprobada.
  - Hacer merge de PR #58 a `main` mediante merge commit y actualizar carpeta principal por fast-forward.
  - Apagar y eliminar copia local aislada de Fase 3.
  - **Opción 2 en Fase 4 (previa verificación por rol)**: verificar en código que `/farmacias/panel` cubre exactamente las mismas acciones y permisos que `/inventory`, `/ubicacion` y la administración de personal en `/identity` para `DUENO`, `ADMINISTRADOR` y `TRABAJADOR` (con sus delegaciones); si algún rol perdiera acceso o acción, detenerse y avisar antes de cambiar nada.
  - Ejecutar **Fase 4 (`T026`–`T034` — panel de farmacia)** con PR + CI verde (sin merge) y copia local aislada con datos suficientes para ver los gráficos.
- **Sin despliegue a producción**.

## Aprobación de Fase 4 (`T034`) · 2026-12-12

- **Aprobada por Andre el 2026-12-12** tras revisar la Fase 4b con todas sus correcciones. La aprobación cubre la Fase 4 completa y autoriza el merge commit del PR #59, el fast-forward de la carpeta principal y el cierre de la copia aislada.

## Corrección de Fases 2 y 3 · 2026-12-12

- Andre solicitó ejecutar T049–T054 con los patrones aprobados de la Fase 4 y las pantallas existentes. Confirmó que la operación de reservas se mantiene en el panel de farmacia y se enlaza desde Mis reservas. El nuevo PR queda abierto para su revisión.

## Aprobación de correcciones de Fases 2 y 3 · 2026-12-12

- Andre aprobó el PR #60 tras revisarlo en la copia local y autorizó su integración mediante merge commit y la actualización de main por fast-forward. Autorizó la Fase 5a (T035–T036) y conservar la copia local para reutilizarla.

## Aprobación de Fase 5a y autorización de Fase 5b · 2026-12-12

- Andre aprobó T035 y T036 tras revisar el PR #61 en la copia local. Autorizó el merge commit y el fast-forward de main, y la implementación exclusiva de T037 y T038 en una rama nueva, conservando la copia aislada y sus datos.

## Aprobación de Fase 5b · 2026-12-13

- Andre aprobó T037 y T038 tras revisar el PR #62 en la copia local y autorizó su integración mediante merge commit.

## Aprobación de la tanda pública A · 2026-12-13

- Andre aprobó la tanda A tras revisar el PR #63 en la copia y autorizó su integración mediante merge commit.

## Autorización del hub «Mi cuenta» · 2026-12-13

- Andre autorizó implementar la mejora descrita en su mensaje del 2026-12-13: Mi perfil como centro de cuenta, navegación agrupada, visibilidad por datos y capacidades existentes, menú desplegable simplificado, corrección del panel administrativo vacío y pruebas/documentación/PR abierto.
- Rama autorizada: `feat/037-mi-cuenta-hub`, basada en `main` después de los merges de PR #65 y #66. Solo frontend y documentación de Spec 037; sin cambios API, backend, datos, permisos, lógica de guardado, producción, DEMO ni despliegue.
- La revisión visual y aceptación siguen pendientes de Andre; esta autorización no las sustituye y no autoriza fusionar el PR nuevo.

## Aprobación visual del hub «Mi cuenta» (PR #69) · 2026-12-13

- Andre aprobó visualmente el PR #69 tras revisarlo en la copia local de revisión, en el commit `9bcbd0b`: Mi perfil como centro de cuenta, con la barra superior sin «Mis reservas».
- El PR se integró en `main`. Cubre `T058`.

## Aprobación visual de la Fase 6a · área Público (PR #70) · 2026-12-13

- Andre aprobó visualmente el PR #70 tras revisarlo en la copia local de revisión, en el commit `e84d835`, y autorizó su integración mediante merge commit (`4a4ea1c`).

Ninguna de las dos aprobaciones es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente, ni cubre las demás áreas de la Fase 6a.

## Aprobación visual de la Fase 6a · área Panel de farmacia (PR #73) · 2026-12-13

- Andre aprobó visualmente el PR #73 tras revisarlo en la copia local de revisión, en el commit `8046974`, y autorizó su integración mediante merge commit.
- No es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente, ni cubre las demás áreas de la Fase 6a.

## Aprobación visual de la Fase 6a · áreas Administración y Cuenta (PR #74) · 2026-12-13

- Andre aprobó visualmente el PR #74 tras revisarlo en el navegador, en el commit `8471144` (Administración y Cuenta), y autorizó su integración mediante merge commit.
- La corrección posterior de la última invitación (commit `4f0d7b6`) no la vio: quedó verificada solo con pruebas automáticas.
- No es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente.

## Aprobación visual de la Fase 6a · Limpieza final (PR #75) · 2026-12-13

- Andre aprobó visualmente el PR #75 tras revisarlo en el navegador, en el commit `154eba8` (Inicio, Búsqueda, Mi perfil, panel y administración, en claro y oscuro), y autorizó su integración mediante merge commit.
- El borrado posterior de `style.css` se verificó con pruebas y build, sin revisión visual.
- Con esto queda completada la Fase 6a. No es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente.

## Aprobación visual · E2E previas al despliegue (PR #76) · 2026-12-14

- Andre revisó en el navegador el commit `be3d7a3` (reservar sin sesión y botón «Contraer menú»), aprobó y autorizó su integración mediante merge commit.
- E2E: 40/40 casos en verde, repartidos en varias corridas (no en una sola), más 2 fallos conocidos que ya existen en producción (`71c9768`).
- No es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente. No autoriza despliegue.

## Aprobación visual · Búsqueda v2 (PR #78) · 2026-12-14

- Andre revisó la búsqueda en la copia de revisión con datos ficticios, en el commit `899e840`, aprobó y autorizó su integración mediante merge commit.
- Alcance: tarjeta compacta, «Mostrar 20 más», barra de precio de dos manijas y comparación de hasta tres ofertas. «También en: …» se queda por ahora.
- Las E2E no se repitieron tras los dos últimos cambios (gráfico retirado y aviso de la cuarta oferta).
- No es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente. No autoriza despliegue.

## Aprobación visual · Corrección del mapa de búsqueda (PR #80) · 2026-12-15

- Andre revisó en la copia de revisión el commit `b0e6150` (mapa que pinta completo y etiquetas de precio de farmacias cercanas sin superponerse), aprobó y autorizó su integración mediante merge commit.
- Alcance: `invalidateSize()` con `ResizeObserver` en el mapa de la barra lateral, la vista «Mapa», las páginas de farmacia y el selector de punto; etiquetas apiladas hacia arriba cuando chocan.
- Verificación automática: suite completa, `check` y `build` correctos; CI en verde.
- No es la aceptación humana final de la Spec 037 (`T048`), que sigue pendiente. No autoriza despliegue.
