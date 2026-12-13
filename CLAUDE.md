# FarmaFind — reglas permanentes para Claude Code

Responder siempre en español. Fuente de verdad: `.specify/memory/constitution.md` (v2.0.0). Si algo aquí la contradice, manda la Constitution.

## Stack obligatorio
- Frontend: React + Vite + JSX.
- Backend: Node + Express + TypeScript.
- PostgreSQL con RLS; Redis con Cache-Aside.
- Clean Architecture, Unit of Work, Transactional Outbox.
- Servicio de Notificaciones F05 independiente.

## Seguridad multi-tenant
- Ninguna farmacia accede a datos privados de otra.
- Nunca `BYPASSRLS`, nunca bypass de RLS, nunca permisos globales implícitos.
- El backend autoriza cada acción; la UI no es control de seguridad.

## Metodología SDD (Spec Kit)
- Spec, plan y tasks aprobados por Andre **antes** de escribir código.
- Nunca autoaprobar tareas de aceptación humana (p. ej. T038).
- No inventar resultados de pruebas, commits ni aprobaciones; registrar solo lo realmente ejecutado.

## Git (Constitution 2.0.0)
- Un commit por incremento probado. Un commit no equivale a aceptación funcional.
- Nunca force push. Nunca publicar secretos (`.env`, `.cache`, credenciales).
- Respetar las protecciones de GitHub: si exigen PR, usar PR.
- Commits: ver «Flujo de ramas» abajo (commit y push a ramas de trabajo autorizados; PR y merge a `main` siempre con confirmación explícita de Andre).

## Costos
- US$0 en APIs nuevas. No activar Gemini facturable, proveedores de pago ni AWS.
- F09 (AWS) solo manual y con autorización expresa de Andre.

## Datos
- Nunca tocar la base persistente `farmafind_f01_test`. Usar bases TEST efímeras.

## Estado y orden de trabajo (actualizado el 2026-11-28)
- **Aceptados e integrados en `main`:** F02.1 (#4), F01.1 (#5, #14), F04.1 (#6), F08.1 (#7), F01.2 (#8), revisión integrada TEST/DEMO (#9), CI (#10), F07.1 (#15), F03.1 (#16), F03.2 (#17), F07.2 (#18), F06.2 (#19), Sprint 2 (#21/#22), F08.2 (#24), F01.3 (#25/#26) y **F08.3 (#27)**.
- F02.5: **ACEPTADO CON OBSERVACIONES** (PR #20, `b0557d5`); T046, T057 y T063 marcadas. F025-RF23 sigue aplazada para la preparación de base de datos real.
- **Sin aceptar:** F06.1 (T030 y T044 pendientes, sin fuente clínica con revisor). F08 (spec 011) quedó cerrada como **SUPERSEDIDA por F08.1 (#7), F08.2 (#24) y F08.3 (#27)** (aprobado por Andre el 2026-11-28).
- **Orden actual:** higiene pre-F09 (paso 1 del plan hacia el despliegue). Siguiente prioridad técnica: spec 020 (`feat/f022-identidad-producto-catalogo`, con plan y SQL del commit `7f2d974` aún sin aprobar y pendiente de actualizar contra `main`). Andre decidió usar APIs reales de IA, mapas y correo al menor costo y comprar un dominio en los pasos 5 y 7 del plan; hasta llegar a esas puertas sigue vigente US$0.
- El detalle, el plan de 9 pasos hacia el despliegue y los pendientes están en `docs/seguimiento/ESTADO.md`.
- Al terminar cada bloque, actualizar `docs/seguimiento/ESTADO.md`: fecha, rama, commit, qué se hizo, pruebas ejecutadas con resultado real y pendientes.

## Modo de trabajo autónomo (autorizado por Andre, 2026-11-23)
Trabajar de forma continua y autónoma, deteniéndose **solo** en las puertas de aprobación. Responder en español sencillo.

**Docker y entorno TEST (autorización permanente):**
- Encender/apagar Docker Desktop y los contenedores TEST autorizados (`farmafind-f01-postgres`, `farmafind-f025-postgres`, `farmafind-f03-search`, archivos `compose.*.yaml`) cuando una prueba, DEMO o medición lo necesite. Si el motor no responde, intentar iniciar Docker Desktop y esperar.
- Al terminar cada bloque, detener los contenedores encendidos (excepto la DEMO mientras Andre la esté probando). Nunca `docker system prune`, ni borrar volúmenes, imágenes o contenedores existentes.
- Solo bases PostgreSQL TEST efímeras o fixtures marcados TEST. **Sobre `farmafind_f01_test`: ninguna escritura, migración ni borrado, ni de verificación.**
- Levantar la DEMO local (frontend, API, PostgreSQL, Redis) con farmacias ficticias Alfa y Beta y dejarla encendida hasta que Andre termine; entregar URL, usuarios, contraseñas y pasos sencillos.

**Entre puertas, hacer todo:** investigación, specs, planes, tasks, código, pruebas, evidencia y documentación. No pedir a Andre que ejecute comandos.
- Commit local al terminar cada bloque probado, con mensaje descriptivo, sin force push y sin secretos. Un cambio de código distinto = un commit distinto.
- Si una prueba falla: intentar corregir hasta 2 veces; si no, detenerse y explicar con opciones.
- No inventar resultados. RLS y contexto tenant transaccional siempre; cero acceso cruzado. US$0 en APIs nuevas; sin Gemini, pagos ni AWS (F09).

**Puertas (únicos momentos para detenerse):**
1. Aceptación final de cada incremento: la hace Andre en el navegador o sobre la DEMO/copia temporal. Nunca marcarla ni autoaprobarla. Al responder ACEPTO / ACEPTO CON OBSERVACIONES / RECHAZO: registrar en `acceptance.md`, marcar la tarea de aceptación, commit y continuar.
2. Push, PR o merge a `main`: antes, decir el método según las protecciones reales de GitHub y esperar confirmación.
3. Aprobación de `spec.md`, `plan.md` y `tasks.md` de cada incremento nuevo, uno por uno.
4. Decisiones de negocio o seguridad de cualquier incremento sin recomendación resoluble (p. ej. políticas de acceso, autenticación, datos sensibles o comportamiento frente al usuario): presentar opciones A/B/C con recomendación y esperar decisión de Andre.
5. Cualquier costo nuevo, servicio de pago, AWS, borrado de datos o cambio fuera del alcance autorizado.
6. Modificación arquitectónica o de seguridad de mayor alcance que el autorizado: presentar impacto y detenerse.

**No hacer:** declarar aceptadas F06.1 (dejarla pendiente en ESTADO.md hasta decisión de Andre) ni F08 (spec 011, cerrada como **SUPERSEDIDA** el 2026-11-28, no aceptada por separado). F02.1 ya está aceptada (PR #4) y F02.5 ya está **ACEPTADO CON OBSERVACIONES** (PR #20); las 2806 filas excluidas en sus cinco importaciones quedan para la spec 020.

**Formato de cada parada (máx. 15 líneas):** qué hice · pruebas ejecutadas y resultado real · qué debo aprobar/decidir (con recomendación) · qué haré después.

## Metodología Spec Kit por incremento (obligatoria, autorizada 2026-11-23)
- Skills en `.agents/skills/speckit-*` (specify, clarify, plan, tasks, analyze, implement, converge, checklist, constitution). Mi entorno no los detecta como invocables: **leer cada `SKILL.md` y seguirlo paso a paso**, generando los mismos archivos.
- Cada incremento nuevo va en carpeta nueva y numerada de `specs/` (siguiente libre: **029**; 028 = F08.3; la 020 está en la rama `feat/f022-identidad-producto-catalogo`; antes de crear una, comprobar también las ramas remotas). No reutilizar números ni tocar carpetas ya existentes.
- Flujo: a) specify → `spec.md` **[PUERTA: aprobación]** · b) clarify con opciones A/B/C y recomendación **[PUERTA: respuestas]** · c) plan → `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` **[PUERTA]** · d) tasks → `tasks.md` numeradas y enlazadas a requisitos **[PUERTA]** · e) analyze (corregir contradicciones antes de implementar) · f) implement por lotes; casilla solo con evidencia real en `evidence.md` · g) converge (diferencias contra la spec) · h) `acceptance.md`; la decisión final es de Andre, nunca mía.
- Cada aprobación de Andre se registra con fecha y alcance en `approval.md` del incremento **antes** de avanzar. No pasar de a→b, c→d ni d→f sin ella.
- Al presentar spec/plan/tasks para aprobar: resumen de máx. 15 líneas en lenguaje sencillo (qué se construye, qué queda fuera, riesgos, decisiones abiertas).
- Mantener `docs/seguimiento/ESTADO.md` con el paso de Spec Kit de cada incremento.

## Carpeta aparte obligatoria (regla de Andre, 2026-11-28)
- Todo trabajo en una rama (código o documentos) se hace en una carpeta aparte (worktree **fuera del repositorio**, p. ej. `c:\Users\andre\Desktop\farmafind-wt-<rama>`), **nunca en la carpeta principal**, porque la DEMO (3000/5173) se sirve desde ella. En la carpeta principal solo `git pull --ff-only` en `main`.
- No crear worktrees en `.cache`: la prueba `f011-mailbox` exige que las carpetas «de fuera de .cache» estén realmente fuera, y dentro falla.
- Antes de `git worktree remove`: si se crearon uniones a `node_modules`, quitar primero **solo las uniones**, para no borrar los de la DEMO.

## Flujo de ramas definitivo (autorizado por Andre, 2026-11-23)
- **Un incremento, una rama:** `feat/<fase>-<nombre>`. Crearla al empezar el incremento, partiendo del `main` **actualizado**, y publicarla con **push** después de cada lote probado. No dejar commits solo en local. Push a ramas de trabajo: autorizado de forma permanente. Nunca force push.
- **Al aceptar Andre el incremento (Puerta 1), antes de pasar al siguiente:** integrar la rama en `main` con el método que permitan las protecciones reales de GitHub y la Constitution 2.0.0. Si exigen PR: abrir el PR con `gh`, verificar que pasen los controles y fusionarlo **solo cuando Andre lo confirme**. PR y merge a `main` son una puerta: pedir confirmación explícita **cada vez**, con el resumen de lo que se integra.
- **Después de integrar:** actualizar `main` local y **solo entonces** crear la rama del incremento siguiente.
- Usar `gh` (GitHub CLI) para PR y merge. Comprobar que esté instalado y con sesión; si falta, guiar a Andre para iniciar sesión por navegador (`gh auth login`). **Nunca pedir ni pegar tokens** en archivos ni chat.
- Excepción histórica: `feat/f011-identidad-personal` se creó desde `feat/f021-importacion-inteligente` (F02.1 aún no integrada en `main`).


## Modo de trabajo continuo (autorizado por Andre, 2026-11-23; reemplaza las paradas por lote)
- Trabajar de corrido: no detenerse entre lotes ni para informar avances. Encadenar lotes hasta terminar el incremento. Tras cada lote probado: actualizar `ESTADO.md` y hacer push, sin pedir nada.
- Detenerse solo cuando falte algo que solo Andre puede dar: aprobación de spec/plan/tasks, decisión de negocio o seguridad sin recomendación resoluble, aceptación humana del incremento, costo nuevo, algo destructivo o cambio fuera de alcance. Varias decisiones pendientes se agrupan en un solo mensaje con opciones A/B/C y recomendación.
- Si una puerta no bloquea el trabajo siguiente, seguir avanzando y dejar la pregunta anotada para la próxima respuesta.
- Decisiones menores y reversibles (sin impacto en seguridad, costos ni alcance): decidir con mejor criterio y registrarlas en `ESTADO.md` para revisión posterior.
- **PR permanente:** cuando Andre acepte un incremento, abrir su PR a `main` y fusionarlo con «merge commit» (sin squash, sin borrar la rama) sin otra confirmación, si el estado es MERGEABLE y CLEAN, no hay secretos y la regresión del incremento pasó. Después actualizar `main` local y crear la rama del siguiente. Avisar en dos líneas. Si hay conflicto, algo raro o verificación fallida: detenerse.
- Modo económico: pruebas por capas, E2E solo al final del incremento, salidas cortas, sin releer documentos grandes.
- Informes de parada: máximo 10 líneas, lenguaje sencillo.
