# Quickstart & Validation Guide: Spec 037 — Rediseño integral del frontend

**Branch**: `feat/037-rediseno-frontend` | **Date**: 2026-12-12  
**Propósito**: Guía reproducible para validar cada una de las 6 fases en PowerShell y navegador sin tocar la DEMO principal (`5173/3000`) ni producción.

---

## Prerrequisitos

- Trabajar exclusivamente dentro del worktree `.cache/wt-<rama>` (nunca en la carpeta raíz del repositorio).
- Node `24.17.0` / npm `11.13.0` en PowerShell (no Git Bash para `vitest`).
- Para E2E de navegador (Fase 6 y revisiones visuales): usar únicamente una copia aislada en puertos **`3001/5174`** con PostgreSQL efímero y Redis propio (nunca tocar `farmafind_f01_test`, las bases DEMO ni Redis `56379`).

---

## Validación por fase (Fases 1 a 5)

1. **Verificación estática y compilación**:
   - `npm run check`
   - `npm run build`
2. **Contraste WCAG AA automático (claro, oscuro y sistema)**:
   - `npx vitest run frontend/tests/f081/contrast.test.js`
3. **Pruebas unitarias y de componentes de frontend**:
   - Fase 1: `npx vitest run frontend/tests/f081/ frontend/tests/design/`
   - Fase 2: `npx vitest run frontend/tests/search/ frontend/tests/geolocation/ frontend/tests/assistant/ frontend/tests/pharmacies/application-flow.test.jsx frontend/tests/f083/registrar-farmacia.test.jsx`
   - Fase 3: `npx vitest run frontend/tests/identity/ frontend/tests/f011-*.test.jsx frontend/tests/reservations/ frontend/tests/f083/perfil-guardado.test.jsx`
   - Fase 4: `npx vitest run frontend/tests/inventory/ frontend/tests/f021-*.test.jsx frontend/tests/f071/ frontend/tests/pharmacies/`
   - Fase 5: `npx vitest run frontend/tests/pharmacies/ frontend/tests/pharmacy-suspension.test.jsx frontend/tests/f072/ frontend/tests/inventory/f022-catalog-ui.test.jsx frontend/tests/inventory/direct-import-034b.test.jsx`
4. **Revisión visual humana (Andre) en navegador** sobre copia aislada `3001/5174`:
   - Alternar tema: `Según el dispositivo` → `Claro` → `Oscuro`.
   - Verificar anchos: escritorio (`1280×800`), tableta (`768×1024`) y celular (`375×812`).
   - Probar en modo `prefers-reduced-motion: reduce` desde DevTools.
   - Comprobar en DevTools → Red que **0 peticiones** salen a dominios CDN externos de fuentes o íconos.

---

## Validación integral (Fase 6)

1. **Suite completa frontend**: `npx vitest run frontend/tests`
2. **Contratos OpenAPI (confirmar 0 impacto en backend)**: `npm run verify:contracts`
3. **Accesibilidad automatizada (`axe-core` claro/oscuro en las 4 áreas) y teclado**:
   - Ejecutar Playwright contra copia aislada `E2E_BASE_URL=http://127.0.0.1:5174` sobre `frontend/e2e/a11y.spec.js` y `frontend/e2e/keyboard-037.spec.js`.
4. **Regresión E2E funcional** (copia aislada `3001/5174` con Redis propio):
   - `frontend/e2e/f081-experience.spec.js`, `frontend/e2e/f011-identity.spec.js`, `frontend/e2e/f022-catalog.spec.js`, `frontend/e2e/f041-reservations.spec.js` y `frontend/tests/inventory/fractional-sale.spec.js`.
5. **Auditoría de bundle**: revisar tamaños `dist/assets/*` reportados por `npm run build` y confirmar incremento JS gzipped ≤ 45 KB para gráficos e íconos, con `.woff2` local de Inter.
6. **Cierre limpio**: detener y eliminar la copia aislada (`3001/5174`) y su base/Redis efímeros al concluir la validación, sin `docker system prune`.
