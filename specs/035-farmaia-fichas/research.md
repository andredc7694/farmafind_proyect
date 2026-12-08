# Research: FarmaIA con fichas revisadas (Spec 035)

**Fecha**: 2026-12-08  
**Rama**: `feat/035-farmaia-fichas`  
**Alcance**: Diagnóstico exacto del código actual de `backend/src/modules/asistente-ia/`, análisis de almacenamiento (archivo versionado vs tabla PostgreSQL), flujo de borradores y Excel con `@excel.js/exceljs`, diseño del chequeo automático anti-dosis/diagnóstico/curación, riesgos y mitigaciones de la capa gratuita de Gemini API y lista candidata de 20–30 medicamentos comunes + síntomas comunes.

---

## 1. Diagnóstico del código actual (hallazgos verificados en `main` `c3f765e`)

| Archivo revisado | Hallazgo real | Impacto en FarmaIA actual | Corrección en Spec 035 |
|---|---|---|---|
| `domain/conversation-policy.ts` (L6, L11, L16) | `CLINICAL_TOPIC` incluye `para qu[eé] sirve`, `sirve para`, `es bueno para`, `contraindicaci[a-záéíóúo]*` y lo rechaza incondicionalmente en `classifyConversationSafety()` antes de interpretar la intención. Además `PERSONAL` no bloquea explícitamente `lactancia`, `bebés`, `niños` o `menores` en formulaciones generales («¿sirve el paracetamol en niños?», «fiebre en bebé»). | «¿Para qué sirve el paracetamol?» devuelve `CLINICA_RECHAZADA` de inmediato. A la vez, algunas formulaciones sobre bebés/niños/lactancia sin «mi hijo» deben reforzarse en el bloqueo duro. | Separar el filtro previo en 3 niveles estrictos: `URGENT` -> `REFUSE` (solo diagnóstico, dosis/posología, prescripción, sustitución, tratamiento personal, embarazo/lactancia, bebés/niños/menores, interacciones personales y prompt injection) -> `ALLOW` (permite uso general educativo «¿para qué sirve…?», advertencias, condición de receta y molestias comunes simples en adultos sin agravantes). |
| `infrastructure/gemini-conversation-provider.ts` (L29, L36, L60, L103) | `private inFlight = false; if (this.inFlight) throw new Error('Proveedor ocupado');` bloquea a nivel de instancia toda llamada simultánea mientras exista 1 sola petición HTTP abierta a Gemini. | Dos visitantes consultando a la vez sobre la misma réplica API provocan error `'Proveedor ocupado'` en el segundo usuario (y caída innecesaria a fallback). | Reemplazar `inFlight: boolean` por un contador de concurrencia (`activeRequests`) con tope configurable por instancia (`maxConcurrency`, recomendado `4` según D-05), liberado siempre en `finally`. |
| `infrastructure/gemini-conversation-provider.ts` (L27, L41, L64–65, L80) | `this.calls` y `this.totalTokens` se acumulan indefinidamente en memoria del proceso y se validan en L37/L41/L64 **incluso cuando `quotaStore` (Redis diario) está configurado**. | Tras `maxCalls` acumulados en días distintos sin reiniciar el contenedor Docker, la instancia deja de llamar a Gemini para siempre aunque Redis ya haya reiniciado la cuota diaria UTC. | Cuando `quotaStore` está presente, delegar la cuota diaria de llamadas y tokens a `RedisDailyQuotaStore` (fail-closed) y conservar `this.calls`/`this.totalTokens` solo como contadores de observabilidad o como límite en modo sin `quotaStore` (tests unitarios). |
| `infrastructure/gemini-conversation-provider.ts` (L55–59) | Hoy `GeminiConversationProvider` solo tiene `classify(query)` (devuelve `SOURCE / PUBLIC_SEARCH / PUBLIC_COMPARE / SYMPTOM / HELP` + `term`) y no ofrece redacción acotada sobre una ficha aprobada. Además `FallbackConversationProvider` (L10) rechaza intents nuevos. | Gemini no puede redactar una explicación natural a partir de una ficha aprobada. | Ampliar el puerto de proveedor con método opcional de redacción acotada (`composeFromFicha(query, approvedFicha)`), manteniendo prompt cerrado (`temperature: 0`), cero PII, validación estricta de salida con el linter clínico y fallback automático al texto literal de la ficha. |
| `application/converse-assistant.ts` (L60, L71, L77–79, L328–337) | (1) `bounded(this.provider.classify(...))` usa timeout fijo de `1 500 ms` aunque `GeminiConversationProvider` tiene `timeoutMs = 5 000 ms`; (2) `proveedor: 'mock'` está fijo en `reply()`; (3) `this.source()` solo devuelve el texto de la ficha sin consultar precios/farmacias en BD, y si no hay ficha devuelve `ABSTENCION` sin buscar precios ni farmacias. | Llamadas válidas a Gemini de 1.8 s se cortan por timeout interno; una pregunta «¿para qué sirve el ketorolaco?» sin ficha hoy no muestra precios ni farmacias; y una con ficha tampoco adjunta precios/farmacias. | (1) Hacer configurable el timeout del proveedor en `ConverseAssistant` (ej. `providerTimeoutMs = 5 500 ms` cuando Gemini está activo); (2) informar `proveedor: 'mock' | 'gemini'` real usado en esa respuesta; (3) ante intención de ficha de medicamento (`MEDICATION_INFO`): buscar ficha aprobada + consultar ofertas públicas F03 (con ficha -> redacción Gemini o literal + tarjetas + cita; sin ficha -> aviso honesto + tarjetas de precios/farmacias). |
| `infrastructure/reviewed-source-catalog.ts` (L8–9) y `identity-app.ts` (L300) | `reviewed-source-catalog.ts` exige `reusePermission === 'TEST_ONLY'` y `reference.startsWith('test://')`, y `identity-app.ts` pasa siempre `new InMemoryReviewedSourceCatalog([])` (vacío). | Incluso con fichas aprobadas reales, el catálogo en producción nunca las aceptaría ni las cargaría. | Crear un cargador estricto de fichas aprobadas (`FileReviewedFichaCatalog` / `ReviewedFichaCatalog`) que valide esquema, estado `APROBADA`, `revisadoPor`, fecha válida, vigencia, ausencia de conflictos y pase el chequeo automático anti-dosis/diagnóstico/curación al arrancar; separar estrictamente fichas `TEST_ONLY` (nunca cargadas en `productionMode`) de fichas `PRODUCTION` aprobadas por el revisor externo. |
| `infrastructure/mock-conversation-provider.ts` (L7–8) | `SYMPTOM` solo reconoce `clases / categorías / molestias comunes / uso habitual` y `SOURCE` no reconoce «¿para qué sirve…?», «¿qué es…?», «¿requiere receta…?». | Sin Gemini (modo `mock` o fallback), «¿para qué sirve el paracetamol?» y «tengo un poco de fiebre» caen a `HELP`. | Ampliar el clasificador determinista para reconocer preguntas educativas de medicamento (`¿para qué sirve X?`, `¿qué es X?`, `¿X requiere receta?`, `advertencias de X`) y molestias comunes del catálogo aprobado (`fiebre`, `dolor de cabeza`, `congestión nasal`, etc.), garantizando que el respaldo 100 % determinista (US\$0) funcione igual de bien cuando Gemini falla o está apagado. |

---

## 2. Dónde guardar las fichas: archivo JSON versionado vs tabla PostgreSQL (D-01)

### Decisión recomendada (`D-01 = A`): Archivo JSON versionado en el repositorio
- **Ubicación planificada**: `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` (y fixtures sintéticos separados en `backend/tests/assistant/fixtures/` para TEST/DEMO).
- **SQL nuevo**: **No hace falta SQL nuevo** (0 migraciones, 0 cambios de RLS, 0 nuevos roles ni permisos en PostgreSQL).
- **Justificación**:
  1. **Gobernanza y auditoría superior**: cada cambio de texto farmacéutico revisado queda en Git con diff palabra por palabra, nombre del revisor externo (`revisadoPor`), fecha (`revisadoEl`) y verificación automática en GitHub Actions CI (el chequeo anti-dosis/diagnóstico/curación se ejecuta sobre el JSON en cada PR antes de permitir merge).
  2. **Cero riesgo operativo en producción**: evita ventanas de migración, `pg_dump` preventivo o exposición de un endpoint de carga Excel en la API pública/administrativa.
  3. **Sin usuarios ni roles nuevos**: cumple literalmente «No se crea usuario ni rol de revisor».
  4. **Rendimiento y consistencia multi-instancia**: 20–30 fichas + ~8–10 síntomas pesan ~40 KB en total; se cargan y validan en memoria al arrancar de forma idéntica en `api-1` y `api-2` con latencia < 1 ms y cero carga a PostgreSQL.
  5. **Consistente con la Constitution**: Principio VII exige PostgreSQL para usuarios, farmacias, medicamentos, inventario, movimientos, reservas y Outbox; los textos editoriales revisados (como `emergency.ts` y `places.ts`) ya viven versionados en el repositorio.

### Alternativa considerada (`D-01 = B`): Tabla PostgreSQL `f06.ficha_informativa`
- **Cuándo tendría sentido**: si se planea cargar decenas de lotes nuevos cada semana en caliente sin redesplegar contenedores.
- **Costo operativo**: exige SQL nuevo (tabla, restricciones CHECK, políticas RLS/roles `SECURITY DEFINER`, migración en Lightsail tras respaldo), parser de subida `.xlsx` en un endpoint administrativo autenticado con 2FA, y sincronización/invalidación de caché entre `api-1` y `api-2`.
- **Si Andre elige `D-01 = B`**: se redactará la propuesta SQL aditiva en `specs/035-farmaia-fichas/sql/` con SHA-256 LF para su aprobación antes de empezar Etapa 2.

---

## 3. Flujo de borradores, chequeo automático y Excel con `@excel.js/exceljs`

### Dependencias existentes
- `backend/package.json` ya incluye `@excel.js/exceljs@0.15.0`. **No se agrega ninguna dependencia nueva** (costo US\$0, cero superficie adicional de seguridad).

### Selección de 20 a 30 medicamentos comunes del catálogo
- El script generador (`scripts/farmaia/generar-borradores.mjs` o módulo CLI en `backend/src/modules/asistente-ia/tools/`) consulta de forma opcional y **solo lectura** los principios activos activos del catálogo (o toma un archivo exportado de catálogo / lista base intersectada con `f02.medicamento`) y prioriza 25–30 principios activos de mayor frecuencia en boticas peruanas (Perú / Huamanga), por ejemplo:
  1. `paracetamol`
  2. `ibuprofeno`
  3. `naproxeno`
  4. `diclofenaco`
  5. `metamizol`
  6. `acido acetilsalicilico`
  7. `amoxicilina`
  8. `azitromicina`
  9. `ciprofloxacino`
  10. `cefalexina`
  11. `omeprazol`
  12. `famotidina`
  13. `loratadina`
  14. `cetirizina`
  15. `clorfenamina`
  16. `salbutamol`
  17. `ambroxol`
  18. `dextrometorfano`
  19. `loperamida`
  20. `sales de rehidratacion oral`
  21. `metformina`
  22. `losartan`
  23. `enalapril`
  24. `atorvastatina`
  25. `clotrimazol`
  26. `fluconazol`
  27. `aciclovir`
  28. `hidrocortisona` (tópica)
  29. `ketoprofeno`
  30. `simeticona`
- Además, genera un bloque separado de **8 síntomas comunes** con texto fijo revisable (`fiebre`, `dolor de cabeza leve`, `congestion nasal`, `dolor de garganta leve`, `acidez estomacal leve`, `alergia estacional leve`, `dolor muscular leve`, `malestar estomacal leve`).
- Todo borrador nace con `estado: 'BORRADOR'` en un directorio de trabajo fuera del catálogo público (ej. `.cache/farmaia-borradores/`) y **nunca** es leído por el servidor HTTP.

### Reglas del chequeo automático (`ficha-safety-linter.ts`)
El chequeo automático es 100 % determinista (dominio puro, cero red) y corre en **tres momentos**: (1) al generar borradores, (2) al importar el Excel devuelto por el revisor y (3) al validar el archivo aprobado en arranque/CI y las respuestas redactadas por Gemini. Bloquea si detecta:
1. **Dosis / posología**: números seguidos de unidades de dosis (`\b\d+(?:[.,]\d+)?\s*(?:mg|g|mcg|ug|ml|ui|gotas?|tabletas?|c[aá]psulas?|pastillas?|cucharadas?|sobres?)\b`), frecuencias de administración (`cada\s+\d+\s*(?:hora|horas|h|d[ií]as?)`, `veces al d[ií]a`, `al d[ií]a`, `por kilo`, `mg/kg`, `ml/kg`, `dosis m[aá]xima`, `posolog[ií]a`, `administrar \d+`, `tomar \d+`).
2. **Diagnóstico**: expresiones que atribuyen una enfermedad al usuario (`tienes\s+(?:una\s+)?(?:infecci[oó]n|gripe|dengue|covid|asma|gastritis|faringitis|amigdalitis)`, `padeces`, `tu diagn[oó]stico`, `es probable que tengas`, `sufres de`, `seguramente tienes`).
3. **Promesas de curación / eficacia garantizada**: `cura(?:r|r[aá]| definitivamente)?`, `garantiza(?:do|da)?`, `100\s*%\s*(?:seguro|efectivo|eficaz)`, `elimina definitivamente`, `sin efectos secundarios`, `totalmente inofensivo`, `milagroso`, `sana por completo`.
4. **Recomendación personalizada / prescripción / sustitución**: `te recomiendo tomar`, `debes tomar`, `toma este`, `puedes reemplazar`, `sustituye a`, `es equivalente cl[ií]nico`, `seguro en el embarazo`, `apto para beb[eé]s`, `dale a tu hijo`.
5. **Campos obligatorios incompletos o vacíos** (en medicamentos: `paraQueSirve`, `advertenciasGenerales`, `cuandoConsultar`, `requiereReceta`; en síntomas: `opcionesUsoHabitual`, `cuandoAcudirMedico`) o exceso de longitud por campo.

---

## 4. Riesgos con los términos de Gemini API (capa gratuita) y mitigaciones

En la modalidad **Unpaid Services (capa gratuita de Gemini API)** de los *Gemini API Additional Terms of Service* de Google:
1. **Retención y entrenamiento de Google sobre datos enviados sin facturación**: Google puede usar prompts y respuestas de la capa gratuita para mejorar modelos y someter muestras a revisores humanos.
   - **Mitigación**: arquitectura de **cero datos personales y cero datos clínicos individuales**. Todo texto con correos, teléfonos, DNI (8 dígitos), nombres de usuario, cookies, sesión, historial de turnos o afirmaciones de salud personal (`embarazo`, `niños`, `mi enfermedad`, `tomo X`) se bloquea **antes** de construir la petición a Gemini. Solo salen (a) preguntas educativas generales filtradas y (b) el texto educativo público de la ficha aprobada. Además, el pie del chat informa con claridad al usuario que no ingrese datos personales ni historia clínica.
2. **Prohibición de uso como consejo médico profesional**: los términos de Google y el Principio XIX coinciden en que el LLM no puede actuar como médico ni sustituir evaluación clínica.
   - **Mitigación**: Gemini nunca genera conocimiento médico nuevo; solo clasifica preguntas permitidas y reformula en lenguaje claro los campos ya revisados por un profesional externo (con post-chequeo determinista y fallback al texto literal). Síntomas comunes usan texto fijo revisado.
3. **Volatilidad de cuotas gratuitas (RPM/RPD/TPM) y cortes 429/503**:
   - **Mitigación**: sin facturación vinculada (US\$0 garantizado), cuota diaria compartida en Redis (`RedisDailyQuotaStore`, fail-closed), semáforo de concurrencia acotado por instancia (`maxConcurrency`), timeout alineado (`<= 5 s`) y degradación transparente al texto literal de la ficha + búsqueda en PostgreSQL.

---

## 5. Compatibilidad con F06.1, F06.2 y F09.1

- **Contratos HTTP (`conversation-contract.ts`)**: se incrementa `CONVERSATION_VERSION` de `'2.1'` a `'2.2'` (cumpliendo `F061-FR-020`), conservando compatibilidad total con los campos existentes (`tarjetas`, `opciones`, `sugerencia`, `verTodas`, `emergencia`, `contexto`), agregando `revisadoPor` opcional en `Citation` y permitiendo `proveedor: 'mock' | 'gemini'`.
- **Modo sin estado en servidor (F06.2 D-01 A)**: se mantiene intacto; el servidor no guarda sesiones ni historial de conversación en memoria ni en BD, y **nunca** reenvía `contexto` ni historial a Gemini.
- **Arquitectura modular (Principio VI)**: todo el código de dominio (`conversation-policy.ts`, `ficha-safety-linter.ts`, `ficha-model.ts`) permanece 100 % libre de Express, PostgreSQL, Redis y `@excel.js/exceljs`. El adaptador Excel y el cargador de archivos viven en `infrastructure/`.
