# Evidence: Spec 037 — Rediseño integral del frontend (Fase 1)

**Fecha**: `2026-12-12`  
**Rama / Worktree**: `feat/037-rediseno-frontend` en `.cache/wt-037-rediseno-frontend` (desde `main` `71c9768`)  
**Alcance ejecutado**: **Fase 1 (`T001`–`T009`, `T010` en PR pendiente de revisión visual de Andre)** — Sistema de diseño Arctic Cyan, arquitectura CSS única, componentes base y avanzados, wrapper `chart.js` v4, 11+1 ilustraciones SVG de formas farmacéuticas, navegación por rol (`D-04 = A`), menú lateral colapsable, tema claro/oscuro/sistema y estilo base de la burbuja FarmaIA.  
**Reglas preservadas**: `0` cambios en `backend/`, `notifications/` ni migraciones SQL; `0` peticiones a CDN externos; `0` secretos; costo `US$0`; sin tocar DEMO (`3000/5173`), Redis `56379`, `farmafind_f01_test` ni producción.

---

## 1. Verificación estática, arquitectura, contratos y auditoría

| Verificación | Comando | Resultado real |
|---|---|---|
| Comprobación estática y límites modulares | `npm run check` | **OK** (`403` archivos JS, TypeScript estricto y límites modulares correctos) |
| Arquitectura integrada | `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Contratos OpenAPI | `verify:contracts`, `f011`, `f041`, `f081` | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |
| Dependencias frontend (`@fontsource-variable/inter`, `lucide-react`, `chart.js`) | `npm audit --workspace @farmafind/frontend` | **OK** (`0` vulnerabilidades) |
| Búsqueda de URLs CDN en `frontend/src` y `frontend/index.html` | `Select-String` sobre Google Fonts / unpkg / jsDelivr / cdnjs | **OK** (`0` coincidencias) |

---

## 2. Tamaño del paquete de producción (ANTES vs DESPUÉS)

Build de producción ejecutado con `VITE_APP_MODE=bootstrap` y `VITE_PUBLIC_SEARCH_PATH=/api/v1/busquedas` (`npm run build --workspace @farmafind/frontend`):

| Artefacto | ANTES (base `95f198c`) | DESPUÉS (Fase 1) | Variación |
|---|---:|---:|---:|
| `dist/index.html` | `0.62 kB` (`0.38 kB` gzip) | `0.78 kB` (`0.42 kB` gzip) | `+0.04 kB` gzip |
| `dist/assets/index-*.css` | `56.53 kB` (`15.12 kB` gzip) | `73.64 kB` (`18.12 kB` gzip) | `+3.00 kB` gzip |
| `dist/assets/index-*.js` | `495.43 kB` (`150.34 kB` gzip) | `513.83 kB` (`156.27 kB` gzip) | **`+5.93 kB` gzip** (muy por debajo del presupuesto ≤ `45 kB` gzip) |
| `dist/assets/leaflet-src-*.js` | `149.90 kB` (`43.48 kB` gzip) | `149.90 kB` (`43.48 kB` gzip) | `0.00 kB` |
| Fuente Inter local (`.woff2`, servida del propio sitio) | `0` archivos | `latin` `48.37 kB`, `latin-ext` `85.16 kB` (+ subsets opcionales cargados solo bajo `unicode-range`) | `0` peticiones CDN |

---

## 3. Pruebas reales ejecutadas (Vitest)

| Suite | Comando | Resultado real |
|---|---|---|
| Suite unitaria completa de frontend (mismo filtro que CI) | `node node_modules/vitest/vitest.mjs run frontend/tests/ --exclude '**/*.spec.js'` | **71/71 archivos · 362/362 pruebas pasadas** (`0` fallos, `0` omitidas) |
| Contraste WCAG AA claro y oscuro (`tokens.css` real) | `frontend/tests/f081/contrast.test.js` | **5/5 pasadas** (todos los pares Arctic Cyan y heredados ≥ 4.5:1 / 3:1 en ambos modos; paridad exacta `dark` = `prefers-color-scheme: dark`) |
| Navegación por rol (`D-04 = A`) y `Mi farmacia` | `frontend/tests/f081/navigation.test.js`, `frontend/tests/f071/mi-farmacia.test.jsx`, `frontend/tests/pharmacies/platform-navigation.test.jsx` | **9/9 + 11/11 + 3/3 pasadas** |
| Sistema de diseño Spec 037 (componentes, teclado, `reduced-motion`, 16 formas SVG, gráficos) | `frontend/tests/design/design-system-037.test.jsx` | **8/8 pasadas** (4 colores semánticos en `StatusBadge`, 16 formas → 11+1 SVG, navegación con flechas/Home/End en `Tabs`, `Stepper`/`ResponsiveTable`/`EmptyState`/`Skeleton`/`KpiCard`/`Toast`/`ConfirmDialog`, `SidebarLayout` colapsable + cajón móvil + `Escape` + retorno de foco, `ChartCanvas` sin animación bajo `prefers-reduced-motion: reduce` + tabla accesible, mappers `G-01`–`G-09`, verificación CSS `prefers-reduced-motion` y objetivos táctiles ≥ 44 px) |
| Tema y burbuja FarmaIA | `frontend/tests/f081/theme.test.jsx`, `frontend/tests/f081/chat-bubble.test.jsx`, `frontend/tests/f081/chat-bubble-035.test.jsx` | **9/9 + 11/11 + 2/2 pasadas** |
| Panel de farmacia con `SidebarLayout` | `frontend/tests/f081/panel.test.jsx` | **7/7 pasadas** |

---

## 4. Copia local aislada para revisión visual de Andre (`T010`)

- **Puertos y contenedores aislados**: Web `http://127.0.0.1:5174`, API `http://127.0.0.1:3001`, PostgreSQL 18.6 efímero en `127.0.0.1:55432` (**82/82 migraciones**, **Gate 6 = `0`** sobre 74 funciones `SECURITY DEFINER`), Redis 7 efímero en `127.0.0.1:16389`.
- **Comprobación HTTP real**: `GET http://127.0.0.1:5174/` -> `200`, `GET http://127.0.0.1:3001/health` -> `200`, `GET http://127.0.0.1:3001/api/v1/busquedas?q=paracetamol` -> `200`.
- **Entornos protegidos intactos**: DEMO (`3000/5173`), Redis `56379`, `farmafind_f01_test`, `.cache/f025-docker/mfa-key.local.txt` y producción no fueron tocados.

---

# Fase 2 — Parte pública y FarmaIA ordenada (`T011`–`T018`)

**Fecha**: `2026-12-12`  
**Rama / Worktree**: `feat/037-fase2-parte-publica` en `.cache/wt-037-fase2-parte-publica` (desde `main` `3d593d6`, tras merge commit de PR #56)  
**Alcance ejecutado**: `T011`–`T017` completadas (`T018` en PR con CI y copia aislada para revisión visual de Andre).  
**Reglas preservadas**: `0` cambios en `backend/`, `notifications/`, contratos OpenAPI ni SQL; `0` CDN; `0` secretos; costo `US$0`.

## 5. Verificación estática, contratos y tamaño del paquete (Fase 2)

| Verificación | Resultado real |
|---|---|
| `npm run check` | **OK** (`405` archivos JS, TypeScript estricto y límites modulares correctos) |
| `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Contratos OpenAPI (`verify:contracts`, `f011`, `f041`, `f081`) | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |
| Build Vite (`dist/assets/index-*.js`) | `538.30 kB` (`162.63 kB` gzip; `+6.36 kB` gzip respecto a Fase 1) |
| Build Vite (`dist/assets/ChartCanvas-*.js`, carga diferida `React.lazy`) | `178.58 kB` (`62.23 kB` gzip; cargado solo bajo demanda al mostrar gráficos) |
| Build Vite (`dist/assets/index-*.css`) | `79.23 kB` (`18.98 kB` gzip; `+0.86 kB` gzip respecto a Fase 1) |

## 6. Pruebas reales ejecutadas (Fase 2)

- Suite completa de frontend (`frontend/tests/`, excl. `*.spec.js`): **72/72 archivos · 366/366 pruebas en verde** (70/70 heredados actualizados para `D-03 = A`, limpieza de `TEST/DEMO`/`ficticio` y confirmación al cancelar solicitud + `design-system-037.test.jsx` 8/8 + nueva suite `frontend/tests/search/public-redesign-037.test.jsx` 4/4).
- Nueva suite `public-redesign-037.test.jsx`: verifica portada sin textos demo/Bootstrap con SVG propio, `OfferCard` con ilustración SVG automática por `formaFarmaceutica` (`tablet`/`bottle`), venta fraccionada + equivalencia referencial, gráfico `G-01` plegable en resultados y en panel de comparación (`D-05 = A`), `NearbyPharmacies` sin aviso TEST/DEMO y `ChatBubble` con respuesta ordenada (sello jade `Ficha revisada` -> uso habitual -> alerta ámbar `Acude al médico` -> tarjetas con SVG y venta fraccionada).
