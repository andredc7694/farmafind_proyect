# Quickstart Validation Guide: FarmaIA con fichas revisadas (Spec 035)

**Estado**: Guía de validación para **Etapa 2** (ejecutable únicamente tras aprobación de Andre e implementación en el worktree `.cache/wt-035-farmaia-fichas`).  
**Costo**: **US\$0** (todas las pruebas usan transporte simulado o `FARMAFIND_AI_PROVIDER=mock`, sin llamadas pagadas ni facturación).

---

## 1. Requisitos previos (Etapa 2)

- Trabajar exclusivamente dentro del worktree `.cache/wt-035-farmaia-fichas` (nunca en la carpeta principal ni sobre la DEMO `3000/5173`).
- Aprobaciones registradas en `specs/035-farmaia-fichas/approval.md` (`spec.md`, `plan.md`, `tasks.md`, `D-01`..`D-05` y, si aplica, `propuesta-enmienda-constitution.md`).
- Variables externas en modo seguro por defecto (`FARMAFIND_AI_PROVIDER=mock`, sin `GEMINI_API_KEY` real en pruebas).

---

## 2. Escenarios de validación reproducibles

### Escenario A — Política clínica, linter y batería negativa obligatoria (unitarias)
1. Ejecutar las pruebas unitarias de dominio y aplicación del asistente (`vitest` en PowerShell sobre `backend/tests/assistant/`).
2. Verificar en verde:
   - **Permitidas**: «¿para qué sirve el paracetamol?», «¿qué advertencias tiene el ibuprofeno?», «¿requiere receta la amoxicilina?», «tengo un poco de fiebre».
   - **Rechazadas (`CLINICA_RECHAZADA`, 0 llamadas a Gemini)**: pedir dosis, diagnosticar, **combinar medicamentos**, embarazo, lactancia, niños/bebés, sustitución, tratamiento personal y prompt injection.
   - **Urgencias (`URGENCIA`, 0 llamadas a Gemini)**: dolor de pecho, dificultad respiratoria, convulsiones, sobredosis -> solo SAMU 106 / Bomberos 116 / Policía 105.
   - **Linter automático (fichas y texto ampliado)**: bloquea dosis (`mg`/`ml`/`cada X horas`), diagnósticos, combinar medicamentos, recomendaciones para niños/embarazadas o promesas de curación.

### Escenario B — Ciclo completo de borradores -> Excel -> revisión -> carga exclusiva de aprobadas
1. Ejecutar el comando de generación y exportación de borradores (20–30 medicamentos comunes + síntomas comunes) hacia una ruta temporal de `.cache/`.
2. Comprobar que el `.xlsx` generado abre limpio con hojas `Instrucciones`, `Fichas_Medicamentos` y `Fichas_Sintomas`, una fila por ficha y columnas `Decision (OK / Correccion)`, `Observaciones / Correccion`, `Revisado por` y `Fecha revision (AAAA-MM-DD)`.
3. Ejecutar la suite `fichas-excel-workflow.unit.test.ts` simulando un Excel devuelto con mezcla de filas `OK`, `Correccion`, vacías, sin revisor y una fila `OK` con dosis inyectada:
   - Confirmar que **solo** entran las filas `OK` completas que superan el linter.
   - Confirmar que el 0 % de las no aprobadas aparece en el catálogo público.

### Escenario C — Información general no clínica, concurrencia (tope 2), fallback literal y cero PII
1. Ejecutar `same-presentation-035.unit.test.ts`, `converse-fichas-035.unit.test.ts` y `gemini-concurrency-035.unit.test.ts`:
   - Misma presentación más barata con precios reales de BD (mismo principio activo + concentración + forma conocida, presentada como comparación de precios sin recomendación de cambio y con horario si está en BD).
   - Producto sin principio activo (`"Por completar"`) excluido; producto desactivado (`INACTIVO`) excluido; concentración o forma distinta/desconocida excluida.
   - Consejo general de almacenamiento y revisión de fecha de vencimiento presente; condición de receta según ficha.
   - Texto ampliado pasa el chequeo automático (0 dosis, 0 diagnóstico, 0 combinar medicamentos, 0 niños/embarazadas, 0 promesas de curación); ante fallo HTTP 429/503, timeout, cuota Redis agotada o infracción de Gemini -> fallback al texto literal + consejo fijo + BD sin error 500/503.
   - Sin ficha aprobada -> declara la ausencia y muestra solo precios y farmacias de BD.
   - Síntoma común («tengo un poco de fiebre») -> texto fijo revisado (opciones de uso habitual + cuándo acudir al médico).
   - **2 llamadas simultáneas** en la misma instancia -> ambas resueltas en paralelo (`D-05 = B`); 3.ª simultánea cae limpiamente a fallback sin romper las 2 activas; 2 instancias compartiendo Redis respetan exactamente el límite diario.
   - Inspección del cuerpo HTTP enviado al transporte simulado -> solo pregunta filtrada (y ficha en redacción), 0 PII, 0 cookies, 0 sesión, 0 historial.

### Escenario D — Frontend, arquitectura y E2E en copia temporal `3001/5174`
1. Ejecutar `tsc --noEmit`, `npm run check:architecture -- --integrated`, build Vite y pruebas frontend (`frontend/tests/f081/chat-bubble-035.test.jsx`).
2. Levantar la copia aislada en `3001/5174` con Redis propio (`scripts/copy/start-copy.mjs`, sin tocar la DEMO ni `farmafind_f01_test`) con fixtures sintéticos `TEST_ONLY`.
3. Correr Playwright (`farmaia-fichas-035.spec.js`) verificando en navegador:
   - Pregunta sobre paracetamol muestra ficha + cita con revisor/fecha + tarjetas de precios/farmacias.
   - Pregunta sobre medicamento sin ficha muestra aviso honesto + tarjetas de precios/farmacias.
   - «Tengo un poco de fiebre» muestra texto fijo revisado.
   - Preguntas de dosis, diagnóstico, embarazo y niños muestran rechazo clínico amable; urgencia muestra SAMU 106 solo.
4. Detener la copia temporal y retirar únicamente su base efímera al finalizar.

---

## 3. Referencias

- Contrato HTTP `2.2`: [conversation-v2.2.openapi.yaml](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-035-farmaia-fichas/specs/035-farmaia-fichas/contracts/conversation-v2.2.openapi.yaml)
- Contrato Excel de revisión: [fichas-excel-contract.md](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-035-farmaia-fichas/specs/035-farmaia-fichas/contracts/fichas-excel-contract.md)
- Modelo de datos y estados: [data-model.md](file:///c:/Users/andre/Desktop/farmafind_proyect/.cache/wt-035-farmaia-fichas/specs/035-farmaia-fichas/data-model.md)
