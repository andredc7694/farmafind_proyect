# FarmaFind: reglas para agentes

Lee primero [CLAUDE.md](CLAUDE.md), [estado del proyecto](docs/seguimiento/ESTADO.md) y la [Constitution vigente](.specify/memory/constitution.md). La Constitution prevalece ante conflictos. Confirma en esos documentos el estado y las aprobaciones actuales; no inventes resultados.

## Trabajo y Git

- Todo trabajo va en un worktree **fuera del repositorio** (p. ej. `c:\Users\andre\Desktop\farmafind-wt-<rama>`), no en `.cache`: la prueba `f011-mailbox` exige que las carpetas «de fuera de .cache» estén realmente fuera, y dentro falla. Nunca trabajes en la carpeta principal: desde ella se sirve la DEMO (puertos 5173/3000).
- `main` está protegida. Integra solo por PR con **merge commit**, únicamente si está `MERGEABLE`, `CLEAN`, CI está verde y no hay secretos. Sin force push, rebase ni squash.
- Al terminar, actualiza `main` en la carpeta principal solo mediante fast-forward y retira el worktree cuando corresponda.
- Agrupa commits por tareas relacionadas. Ejecuta solo las pruebas afectadas y registra resultados reales.
- Si un permiso es rechazado o algo falla dos veces, detente y pregunta.

## SDD y base de datos

- Sigue SDD con GitHub Spec Kit y las puertas de aprobación descritas en la Constitution.
- SQL nuevo: entrégalo solo como propuesta para revisión, acompañado de SHA-256 calculado sobre el archivo con finales de línea LF. No lo apliques antes de aprobarlo.
- Nunca edites migraciones aprobadas. No uses `DROP CASCADE`.

## Entornos protegidos

- No toques las bases DEMO `farmafind_f01_test_d0570879cf41` ni `farmafind_f01_test_0e5a2f669e60`, la base `farmafind_f01_test`, Redis en `56379` ni `.cache/f025-docker/mfa-key.local.txt`.
- Antes de migrar la DEMO: crea `pg_dump`, ensaya en una base efímera y registra una foto de conteos.
- Ejecuta E2E solo contra la copia en `3001/5174` con Redis propio.

## Seguridad y comunicación

- No incluyas secretos en el repositorio ni en logs. Mantén el costo en US$0 y no crees recursos de AWS.
- Informa de forma breve, sin pegar código.
