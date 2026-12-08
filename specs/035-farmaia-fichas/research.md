# Research: FarmaIA con fichas revisadas (Spec 035)

**Fecha**: 2026-12-08  
**Rama**: `feat/035-farmaia-fichas`  
**Alcance**: Diagnóstico exacto del código actual de `backend/src/modules/asistente-ia/`, confirmación de decisiones `D-01`–`D-05`, diseño del alcance ampliado de información general no clínica, flujo Excel con `@excel.js/exceljs`, chequeo automático sobre fichas y texto ampliado, y riesgos/mitigaciones de la capa gratuita de Gemini API.

---

## 1. Diagnóstico del código actual (hallazgos verificados en `main` `c3f765e`)

| Archivo revisado | Hallazgo real | Impacto actual | Corrección en Spec 035 |
|---|---|---|---|
| `domain/conversation-policy.ts` (L6, L11, L16) | `CLINICAL_TOPIC` incluye `para qu[eé] sirve`, `sirve para`, `es bueno para`, `contraindicaci[a-záéíóúo]*` y los rechaza antes de interpretar la intención. Además `PERSONAL` no cubre todas las variantes de **combinar/mezclar medicamentos**, lactancia o bebés/niños en formulaciones generales. | «¿Para qué sirve el paracetamol?» devuelve `CLINICA_RECHAZADA`; consultas tipo «¿puedo combinar paracetamol con ibuprofeno?» o «¿sirve en bebés?» deben quedar blindadas. | Separar el filtro previo en 3 niveles: `URGENT` -> `REFUSE` duro (diagnóstico, dosis/posología, prescripción, **combinar/mezclar medicamentos**, sustitución, tratamiento personal, embarazo, lactancia, bebés/niños/menores, interacciones personales y prompt injection) -> `ALLOW` (preguntas educativas generales y molestias comunes simples). |
| `infrastructure/gemini-conversation-provider.ts` (L29, L36, L60, L103) | `private inFlight = false; if (this.inFlight) throw new Error('Proveedor ocupado');` atiende solo 1 llamada a la vez por instancia. | Dos usuarios simultáneos en la misma instancia provocan rechazo inmediato en el segundo. | Reemplazar `inFlight` por semáforo `activeRequests < maxConcurrency` con tope por defecto **`2` llamadas concurrentes por instancia** (`D-05 = B`, conservador frente a RPM gratuito de Gemini). |
| `infrastructure/gemini-conversation-provider.ts` (L27, L41, L64–65, L80) | `this.calls` y `this.totalTokens` se acumulan en memoria sin reinicio diario incluso cuando `quotaStore` (Redis) está activo. | Tras `maxCalls` en días distintos sin reiniciar el contenedor, Gemini queda bloqueado permanentemente. | Con `quotaStore` activo, la cuota diaria se controla en `RedisDailyQuotaStore` (`fail-closed`); los contadores locales quedan solo para observabilidad o modo sin `quotaStore` (pruebas). |
| `infrastructure/gemini-conversation-provider.ts` (L55–59) | Solo implementa `classify(query)`; no redacta respuestas desde una ficha aprobada ni verifica post-salida. | Gemini no puede redactar sobre fichas revisadas. | Añadir `composeFromFicha(query, approvedFicha, nonClinicalFacts)` con `temperature: 0`, cero PII/sesión/historial y **chequeo automático post-generación** sobre todo el texto ampliado (fallback literal ante infracción/fallo). |
| `application/converse-assistant.ts` (L60, L71, L77–79, L328–337) | (1) `bounded(...)` corta en `1 500 ms` aunque Gemini admite hasta `5 000 ms`; (2) `proveedor: 'mock'` fijo; (3) `this.source()` no adjunta precios/farmacias/horarios ni comparación de misma presentación; sin ficha no muestra precios ni farmacias. | Timeouts falsos con Gemini y respuestas educativas sin utilidad práctica de precios/farmacias/horarios. | Alinear timeout del proveedor; reportar `proveedor` real (`mock | gemini`); integrar ficha aprobada + información general no clínica (misma presentación más económica desde BD, almacenamiento/vencimiento, receta y horario) + fallback cuando falta ficha (declarar ausencia y mostrar solo precios/farmacias BD). |
| `infrastructure/reviewed-source-catalog.ts` (L8–9) y `identity-app.ts` (L300) | Exige `reusePermission === 'TEST_ONLY'` y `reference.startsWith('test://')`, e `identity-app.ts` inyecta `new InMemoryReviewedSourceCatalog([])` vacío. | Impide cargar fichas reales aprobadas. | Reemplazar por `FileReviewedFichaCatalog` validando esquema, `estado === 'APROBADA'`, `revisadoPor`, fecha, vigencia, linter y separación estricta `TEST_ONLY` vs `PRODUCTION` (`D-04 = A`). |
| `infrastructure/mock-conversation-provider.ts` (L7–8) | No reconoce «¿para qué sirve…?», «¿requiere receta…?» ni molestias cotidianas como «fiebre». | En modo `mock` o fallback, esas consultas caen en `HELP`. | Ampliar el clasificador determinista con `MEDICATION_INFO` y `SYMPTOM_COMMON` para que el fallback local (US\$0) sea completo. |

---

## 2. Almacenamiento confirmado (`D-01 = A`) y aislamiento TEST/Producción (`D-04 = A`)

- **Archivo JSON versionado**: `backend/src/modules/asistente-ia/data/fichas-aprobadas.json`, **0 SQL nuevo**, 0 migraciones, 0 cambios de RLS, 0 roles ni usuarios nuevos.
- **Separación estricta (`D-04 = A`)**:
  - Pruebas automatizadas y DEMO local: cargan fichas sintéticas marcadas `alcance: 'TEST_ONLY'`.
  - Producción (`productionMode === true`): rechaza cualquier ficha `TEST_ONLY` y arranca con `fichas-aprobadas.json` vacío (`medicamentos: []`, `sintomas: []`) hasta importar el Excel real devuelto por el revisor externo con `OK`, `Revisado por` y fecha.

---

## 3. Diseño de la información general NO clínica ampliada

1. **Comparación de misma presentación más económica (Principio XIX aclarado en `v3.1.0`)**:
   - Reutiliza y endurece las reglas existentes de F06.2 (`offerDosageForm`, `normalizeSearchText`) y Spec 034b (`estado = 'ACTIVO'` y `principio_activo IS NOT NULL`):
     - **Inclusión**: solo ofertas públicas activas de PostgreSQL con `principioActivo` no vacío, igualdad exacta de `principioActivo`, igualdad exacta de `concentracion` e igualdad exacta de `formaFarmaceutica` conocida (`offerDosageForm(offer) !== null`).
     - **Exclusión obligatoria**: productos `"Por completar"` (sin `principioActivo`), productos desactivados (`INACTIVO`), productos con concentración distinta (ej. 1 g vs 500 mg) y productos con forma distinta o no identificable (ej. jarabe vs tableta o presentación ambigua).
     - **Presentación**: siempre como comparación de precios referenciales (nunca «te recomiendo cambiar a…» ni «es equivalente terapéutico»), conservando el aviso de consultar al químico farmacéutico.
2. **Consejos generales de almacenamiento y fecha de vencimiento**:
   - Bloque educativo estándar no clínico (conservar en un lugar fresco y seco, protegido de la luz/humedad y fuera del alcance de los niños; revisar siempre la fecha de vencimiento y el estado del empaque antes de usar, siguiendo las indicaciones del envase).
3. **Condición de receta y farmacia sugerida con horario**:
   - Condición de receta (`SI` / `NO` / `SEGUN_PRESENTACION` + `notaReceta`) tomada únicamente de la ficha aprobada (nunca inventada si falta ficha).
   - Farmacia con menor precio referencial y su `horarioHoy` leído de F07.1 si consta en PostgreSQL (sin inventar horarios si no está publicado).

---

## 4. Flujo de borradores, Excel (`@excel.js/exceljs`) y chequeo automático integral

- **Dependencias**: `@excel.js/exceljs@0.15.0` ya está en `backend/package.json` (0 dependencias nuevas).
- **Generación de 20–30 borradores (`D-03 = A`)**: selecciona 20–30 principios activos frecuentes del catálogo (paracetamol, ibuprofeno, naproxeno, diclofenaco, metamizol, ácido acetilsalicílico, amoxicilina, azitromicina, ciprofloxacino, cefalexina, omeprazol, famotidina, loratadina, cetirizina, clorfenamina, salbutamol, ambroxol, dextrometorfano, loperamida, sales de rehidratación oral, metformina, losartán, enalapril, atorvastatina, clotrimazol, fluconazol, aciclovir, hidrocortisona tópica, ketoprofeno, simeticona) + 8 síntomas comunes (`fiebre`, `dolor de cabeza leve`, `congestión nasal`, `dolor de garganta leve`, `acidez estomacal leve`, `alergia estacional leve`, `dolor muscular leve`, `malestar estomacal leve`). Plantilla determinista por defecto + opción asistida por Gemini offline (US\$0, sin datos personales), siempre con `estado: 'BORRADOR'`.
- **Chequeo automático sobre fichas Y texto ampliado (`ficha-safety-linter.ts`)**: bloquea de forma determinista:
  1. Dosis / posología (`mg`, `ml`, `cada X horas`, `tabletas al día`, `mg/kg`, `dosis máxima`, `posología`).
  2. Diagnósticos («tienes infección», «padeces», «tu diagnóstico», «sufres de»).
  3. **Combinar medicamentos** («combínalo con», «puedes combinar», «tómalo junto con», «mezclar con»).
  4. **Recomendación para niños/bebés o embarazadas/lactancia** («apto para bebés», «dale a tu hijo», «seguro en el embarazo», «tómalo si das de lactar»).
  5. Promesas de curación («cura definitivamente», «100 % seguro/efectivo», «sin efectos secundarios», «elimina la enfermedad»).
  6. Recomendación personal de cambio/prescripción («te recomiendo cambiar», «reemplaza tu receta», «debes tomar»).

---

## 5. Riesgos con los términos de Gemini (capa gratuita) y mitigaciones

1. **Entrenamiento / revisión humana por Google en Unpaid Services**: mitigado con bloqueo local previo de PII (correos, teléfonos, DNI) y consultas clínicas personales (embarazo, lactancia, niños, combinar medicamentos, enfermedades personales), envío exclusivo de pregunta filtrada + ficha aprobada (0 sesión, 0 cookies, 0 historial), y aviso fijo actualizado en el pie del chat (`D-05 = B`).
2. **Alucinaciones en texto redactado o ampliado**: mitigado con `temperature: 0`, texto fijo para síntomas y chequeo automático post-generación sobre todo el texto ampliado (cualquier infracción descarta la salida y cae al texto literal).
3. **Límites RPM/RPD/TPM y cortes 429/503**: mitigado con **tope de 2 llamadas concurrentes por instancia** (`D-05 = B`), cuota diaria compartida en Redis (`fail-closed`), sin facturación (US\$0 garantizado) y fallback al 100 % al texto literal + BD.
