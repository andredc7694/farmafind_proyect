# Omisiones, riesgos y pendientes (revisión integrada, 2026-11-24)

No se declara producción ni puntaje docente. Lo siguiente queda **abierto o no ejecutado**:

| # | Tema | Estado | Quién decide |
|---|---|---|---|
| 1 | F02.5: T046, T057, T063 y F025-RF23 | Pendientes humanos; F02.5 **no aceptada** (D-02 = A) | Andre |
| 2 | MEJ-011 (asistente de solicitud) y sugerencias 3/4/11 | Fuera hasta cerrar F02.5 (D-03 = A) | Andre |
| 3 | F06.1 T030/T044 (sin fuente clínica con revisor); F08 sin declarar aceptada | Pendientes | Andre |
| 4 | `f05:rls` y `f061 integration` aislados | No reejecutados (base marcada / requiere servidor TEST); el chat F06.1 sí se cubre en E2E | — |
| 5 | E2E heredado `f04` | No reproducible: su fixture persistente devuelve 404 en el centro de atención; el comportamiento está cubierto por `f041` 4/4 y por `integrated-flow`. Reconstruir esa fixture | Claude (pequeño, opcional) |
| 6 | Fixtures TEST persistentes anteriores a F01.1 (F01 demo, F02, F03, F04, F07) | Se les aplicaron las migraciones pendientes (solo bases marcadas TEST, nunca `farmafind_f01_test`); la F01-demo recibió también F02/F03/F04 al ser migrada con el mismo asistente | — |
| 7 | Pruebas sensibles a carga del equipo | E2E con Argon2id intermitentes si el equipo está ocupado (se amplió el expect de f011 a 20 s) | — |
| 8 | CI/CD (criterio 12) | No existe pipeline de GitHub Actions; solo controles locales | Andre (alcance) |
| 9 | DNS/CDN y AWS (criterio 10, F09) | No realizado; F09 solo manual y con autorización expresa de costos | Andre |
| 10 | Correo/SMS, proveedor de IA real, contenido farmacológico real | No habilitados (simulador de archivo y `MockAIProvider`) | Andre |
| 11 | Excepción SEC-EXC-DEV-2026-001 (dependencias de desarrollo) | Vence **2026-12-17**; revisar antes | Andre |
| 12 | `SECURITY DEFINER` con propietario capaz de escribir tablas FORCE RLS | Válido en TEST; revisar (Gate 6) antes de cualquier base persistente | Andre |
| 13 | Informe final del curso | No redactado; esta carpeta sirve de insumo | Andre |

## Actualización 2026-11-28

Estado actualizado de los puntos anteriores tras los PR #10 a #27 (la tabla original de arriba se conserva intacta como registro histórico):

### Cerrados (total o en su alcance TEST/CI)
- **#8 CI/CD (criterio 12):** **Cerrado en alcance CI/TEST** con el pipeline de GitHub Actions en **PR #10** (`73d16db`, spec 019), ampliado con cobertura en **PR #21** (`229d2c3`). Sigue pendiente activar la protección de rama (D-03) en GitHub y el despliegue continuo (CD).
- **#1 F02.5 (T046, T057, T063):** **Cerrado parcialmente.** T046 fue aceptada en **PR #11** (`f270bbf`) y **F02.5 quedó ACEPTADO CON OBSERVACIONES** (T057 y T063 marcadas) en **PR #20** (`b0557d5`). Siguen abiertos **F025-RF23** (aplazada al paso 3 del plan hacia el despliegue) y las filas excluidas en importación (pasan a la spec 020).
- **#13 Informe final del curso (parcial):** El documento de entrega del Sprint 2 (IS-488) se integró en **PR #21** (`229d2c3`) y **PR #22** (`0f6e252`). El informe final completo del curso sigue pendiente (paso 9).

### Siguen abiertos
- **#2 MEJ-011 y sugerencias 3/4/11:** Siguen abiertos (destrabados tras PR #20; F08.3 **PR #27** mejoró los formularios de dirección y confirmaciones).
- **#3 F06.1 T030/T044 y F08 (spec 011):** F06.1 T030/T044 siguen pendientes sin fuente clínica con revisor. F08 (spec 011) quedó cerrada como **SUPERSEDIDA por F08.1 (#7), F08.2 (#24) y F08.3 (#27)** (aprobado por Andre el 2026-11-28).
- **#4 `f05:rls` y `f061 integration` aislados:** Siguen sin incorporarse al CI (el CI ejecuta RLS de F01/F02/F03).
- **#5 E2E heredado `f04`:** Sigue abierto (opcional; cubierto por `f041` y `integrated-flow`).
- **#6 Fixtures TEST persistentes anteriores a F01.1:** Registro informativo/histórico, sin acción pendiente.
- **#7 Pruebas sensibles a carga del equipo:** Nota operativa vigente (el falso positivo de la matriz F08.1 en CI se corrigió en **PR #23**, `d880c39`).
- **#9 DNS/CDN y AWS (F09):** Sigue abierto. Planificado en los pasos 7 y 8 del plan hacia el despliegue (Andre decidió comprar un dominio y configurar AWS de forma manual con autorización por recurso).
- **#10 Correo/SMS, proveedor de IA real y contenido farmacológico real:** Sigue abierto (hoy en simulador y `MockAIProvider`). Andre decidió conectar servicios reales de correo (SES), mapas e IA (Gemini) al menor costo en el paso 5 del plan hacia el despliegue.
- **#11 Excepción `SEC-EXC-DEV-2026-001` (vencía 2026-12-17):** **Cerrada como RESUELTA** (aprobado por Andre el 2026-11-28 en PR #28; aviso `GHSA-fc5q-39xc-vjpf` retirado oficialmente el `2026-11-18T15:38:56Z`, `npm audit` = 0 vulnerabilidades; evidencia en `docs/evidencias/integration/ghsa-fc5q-39xc-vjpf-2026-11-28.json`).
- **#12 `SECURITY DEFINER` sobre tablas `FORCE RLS` (Gate 6):** Sigue abierto; planificado en el paso 3 del plan hacia el despliegue (base de datos para uso real).
