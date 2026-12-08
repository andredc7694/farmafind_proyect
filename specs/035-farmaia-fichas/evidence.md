# Evidencias reales de verificación: Spec 035 — FarmaIA con fichas revisadas

**Fecha**: 2026-12-08  
**Rama / Worktree**: `feat/035-farmaia-fichas` en `.cache/wt-035-farmaia-fichas`  
**Entorno**: Local Windows PowerShell, Node 24, modo `mock` / transporte HTTP simulado (**US\$0**, 0 llamadas pagadas a Gemini, 0 SQL nuevo, sin tocar DEMO `3000/5173`, producción ni `.env.production`).

---

## 1. Gobernanza y configuración
- `.specify/memory/constitution.md` actualizada a `v3.1.0` (`2026-12-08`) literalmente desde `specs/035-farmaia-fichas/propuesta-enmienda-constitution.md` (`a3ae707`).
- `specs/035-farmaia-fichas/approval.md` creada con aprobación expresa de Andre (`D-01..D-04 = A`, `D-05 = B`, `v3.1.0`, `T001`–`T024`).
- `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` inicializado vacío para producción (`medicamentos: []`, `sintomas: []`).
- **SQL nuevo**: `0` archivos (`D-01 = A`).

---

## 2. Verificaciones estáticas, arquitectura, compilación y contratos
- `npm run check` (`scripts/f03/check-project.mjs`): **OK** (`382 archivos JS, TypeScript estricto y límites modulares correctos`).
- `node scripts/f00/check-architecture.mjs --integrated`: **OK** (`0 violaciones en perfil integrado F00-F06`).
- `npm run build` (`backend` TS + `notifications` TS + `frontend` Vite): **OK** (`✓ built in 3.14s`).
- `npm run verify:contracts` (41 ops), `verify:contracts:f011` (26 ops), `verify:contracts:f041` (3 ops), `verify:contracts:f081` (3 ops): **OK**.

---

## 3. Pruebas automatizadas ejecutadas (resultados reales)
- **Asistente (backend + frontend, 35 archivos / 270 pruebas)**: **35/35 archivos, 270/270 pruebas en verde**:
  - `backend/tests/assistant/conversation-policy-035.unit.test.ts`: **40/40** (consultas educativas permitidas + batería clínica negativa obligatoria: dosis, diagnóstico, combinar medicamentos, embarazo/lactancia, niños/bebés, sustitución, tratamiento personal, prompt injection, urgencias SAMU 106 y detección PII).
  - `backend/tests/assistant/ficha-safety-linter.unit.test.ts`: **10/10** (verifica explícitamente que `"fuera del alcance de los niños"` en consejo de almacenamiento **NO** es bloqueado, mientras `"apto para niños"` y `"dáselo a tu hijo"` **SÍ** son bloqueados; además bloquea dosis, diagnóstico, combinar medicamentos, embarazo, promesas de curación y recomendaciones personales tanto en fichas como en texto ampliado).
  - `backend/tests/assistant/same-presentation-035.unit.test.ts`: **3/3** (misma presentación más barata con precios reales de BD, exclusión de producto sin principio activo `"Por completar"`, exclusión de producto `INACTIVO` y exclusión de concentración o forma distinta/desconocida).
  - `backend/tests/assistant/fichas-excel-workflow.unit.test.ts`: **3/3** (genera 26 borradores comunes + 8 síntomas, exporta `.xlsx`, reimporta solo filas `OK` con `revisadoPor` y fecha que superan el linter, 0 % exposición de no aprobadas y bloqueo de `TEST_ONLY` en `productionMode`).
  - `backend/tests/assistant/gemini-concurrency-035.unit.test.ts`: **3/3** (tope de 2 llamadas concurrentes por instancia + 3.ª a fallback sin romper las en vuelo, cuota diaria Redis sin bloqueo por contador local entre días UTC, payload 0 PII/sesión/historial y post-chequeo sobre texto ampliado).
  - `backend/tests/assistant/converse-fichas-035.unit.test.ts`: **5/5** (`¿Para qué sirve el paracetamol?` con ficha, consejo de almacenamiento, receta, misma presentación con horario BD y cita `revisadoPor`; redacción Gemini + fallback literal ante alucinación; síntoma fijo `"tengo un poco de fiebre"`; sin ficha -> declara ausencia + solo precios y farmacias BD; PII/clínica 0 llamadas a Gemini).
  - `frontend/tests/f081/chat-bubble-035.test.jsx`: **2/2** + regresión `chat-bubble.test.jsx` **11/11** + resto de suites frontend del asistente **16/16** + regresión backend F06/F06.1/F06.2/F02.2/F08.1/F09.1 **177/177**.
- **Servicios externos compartidos**: `backend/tests/shared/external-services-quota.test.ts`: **3/3**.

---

## 4. Generación de Excel de borradores fuera del repositorio
- Comando ejecutado: `node scripts/farmaia/generar-borradores-excel.mjs --out "C:\Users\andre\Documents\FarmaFind\farmaia-borradores-fichas-035.xlsx"`
- Resultado real:
  - Archivo generado fuera del repo: `C:\Users\andre\Documents\FarmaFind\farmaia-borradores-fichas-035.xlsx`
  - `medicamentosBorrador`: **26**
  - `sintomasBorrador`: **8**
  - `bloqueadosPorChequeo`: **0**
  - `publicadosEnCatalogo`: **0**

---

## 5. Pendiente fuera de este bloque
- Revisión humana externa del archivo `.xlsx` y posterior importación de las filas `OK` mediante `scripts/farmaia/importar-fichas-excel.mjs --in <archivo.xlsx> --write`.
- E2E en navegador sobre copia temporal `3001/5174` / aceptación humana (`acceptance.md`) y despliegue a producción (espera autorización expresa aparte de Andre; sin cambios en `.env.production` ni facturación).
