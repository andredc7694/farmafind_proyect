# Propuesta (APLICADA — opción A) — cierre de SEC-EXC-DEV-2026-001

**Fecha de la propuesta original:** 2026-11-25 · **Verificación oficial y cierre aprobado por Andre:** 2026-11-28.
**Estado:** **APLICADA (RESUELTA).** Cierre registrado en [security-exception-dev-dependencies.md](security-exception-dev-dependencies.md) con evidencia completa en [ghsa-fc5q-39xc-vjpf-2026-11-28.json](ghsa-fc5q-39xc-vjpf-2026-11-28.json).

## Evidencia real verificada el 2026-11-28

### 1. Resultado de `npm audit` (proyecto completo y cada workspace)
Ejecutado en `.cache/wt-chore-higiene-pre-f09` (sobre `main` `689c2a2`):

| Comando | Resultado real |
|---|---|
| `npm audit` | `found 0 vulnerabilities` |
| `npm audit --omit=dev` | `found 0 vulnerabilities` |
| `npm audit --workspace=frontend` | `found 0 vulnerabilities` |
| `npm audit --workspace=backend` | `found 0 vulnerabilities` |
| `npm audit --workspace=notifications` | `found 0 vulnerabilities` |

### 2. Consulta oficial del aviso `GHSA-fc5q-39xc-vjpf` (`CVE-2026-112366`)
Consultado con `gh api /advisories/GHSA-fc5q-39xc-vjpf`:

- **Resumen oficial:** `Withdrawn Advisory: picomatch vulnerable to ReDoS through single-branch repeated extglobs`
- **Publicado:** `2026-10-19T18:32:12Z`
- **Retirado (`withdrawn_at`):** `2026-11-18T15:38:56Z` (actualizado `2026-11-19T16:07:41Z`)
- **Motivo oficial:** *«This advisory has been withdrawn because it is not a security issue.»* (referencia: `https://github.com/micromatch/picomatch/pull/235#issuecomment-6315749381`).
- **Rango registrado en el aviso:** `<= 4.0.7` (`first_patched_version: null`).
- **Versión en `package-lock.json`:** `node_modules/picomatch` = `4.0.7` (`dev=true`).

### Conclusión técnica
La versión instalada (`picomatch@4.0.7`, solo desarrollo) no cambió a una versión posterior porque el aviso oficial fue **retirado el 2026-11-18** por no constituir un problema de seguridad. Por eso `npm audit` da **0 vulnerabilidades** en todo el proyecto y en los tres workspaces (`frontend`, `backend`, `notifications`).

## Borrador de cierre preparado (sin aplicar — espera aprobación de Andre)

Si Andre aprueba la opción A, se añadirá el siguiente bloque en `docs/evidencias/integration/security-exception-dev-dependencies.md` y se actualizará su cabecera a **RESUELTA**:

```markdown
## Cierre de excepción (RESUELTA)
- **Estado:** RESUELTA (aprobado por Andre el YYYY-MM-DD).
- **Motivo:** El aviso `GHSA-fc5q-39xc-vjpf` (`CVE-2026-112366`) fue retirado oficialmente en GitHub Advisory Database el `2026-11-18T15:38:56Z` por no ser un problema de seguridad (*Withdrawn Advisory*).
- **Evidencia real (2026-11-28):** `npm audit`, `npm audit --omit=dev` y `npm audit --workspace={frontend,backend,notifications}` arrojaron `found 0 vulnerabilities`. `picomatch@4.0.7` sigue restringido a `dev=true` en `package-lock.json`.
```

## Opciones (recomendación primero)
- **A (recomendada) — Aprobar el cierre como «RESUELTA»:** aplicar el bloque anterior en `security-exception-dev-dependencies.md` y actualizar `ESTADO.md` y `specs/018-revision-integrada-test-demo/omissions.md`. Costo cero, sin cambios de código ni dependencias.
- **B — Mantener abierta hasta revisión posterior (máx. 2026-12-17):** no modificar `security-exception-dev-dependencies.md` todavía.
