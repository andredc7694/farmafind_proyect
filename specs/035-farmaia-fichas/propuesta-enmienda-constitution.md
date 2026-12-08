# Propuesta de enmienda constitucional: FarmaIA con fichas revisadas y comparación de precios no clínica

**Estado**: PROPUESTA CORREGIDA pendiente de revisión y aprobación final de Andre (NO aplicada en `.specify/memory/constitution.md`).  
**Fecha**: 2026-12-08 (America/Lima).  
**Origen**: Mejora aprobada por Andre para `specs/035-farmaia-fichas` (`D-01 = A`, `D-02 = A` con corrección en Principio XIX, `D-03 = A`, `D-04 = A`, `D-05 = B`) y ajuste de alcance sobre información general no clínica (comparación de precios de misma presentación, consejos generales de almacenamiento/vencimiento, condición de receta y horario de farmacia).  
**Versión candidata**: **3.1.0** (**MINOR**, porque amplía y precisa de forma compatible los principios III y XIX sin eliminar ni relajar ninguna prohibición clínica, de privacidad, de seguridad ni de costos).

---

## 1. Motivo, fuentes y principios afectados

### Situación en Constitution `v3.0.0`
1. **Principio III — FarmaFind AI complementario e informativo** (líneas 33–55):
   - Habilita conversación informativa y descripciones educativas de clases de medicamentos y opciones de uso habitual asociadas a molestias comunes, exigiendo fuentes verificadas, autorizadas y revisadas por un profesional competente antes de exponerse a usuarios reales.
   - Exige búsqueda determinista como fuente de hechos, `MockAIProvider` predeterminado, LLM externo opcional detrás de un puerto configurable, límites de cuota/concurrencia/timeout, cero PII/datos clínicos personales y fallback.
2. **Principio XIX — Límites clínicos y veracidad de la IA** (líneas 276–295):
   - Prohíbe diagnosticar, prescribir, recomendar dosis, sustituir medicamentos, elegir tratamiento personal o inventar inventario/precios/disponibilidad.
   - Permite bajo F06.1 descripciones educativas de clases de medicamentos y opciones de uso habitual asociadas a molestias comunes respaldadas por fuentes verificadas y revisión profesional previa.

### Razón de la enmienda propuesta (`v3.1.0` corregida)
1. **Fichas educativas revisadas por medicamento individual y textos fijos de síntomas comunes**: precisa que FarmaIA puede responder consultas educativas generales («¿para qué sirve el paracetamol?», advertencias generales, cuándo consultar y si requiere receta) a partir de fichas revisadas por un profesional externo (flujo Excel con `OK / Corrección`, `revisado por` y fecha, sin crear usuario ni rol nuevo) y responder molestias comunes («tengo un poco de fiebre») mediante textos fijos revisados, manteniendo 0 % de exposición de borradores o fichas no aprobadas.
2. **Información general NO clínica y aclaración expresa sobre «sustituir medicamentos» en Principio XIX**:
   - Aclara que **mostrar productos del catálogo con el mismo principio activo, misma concentración y misma forma farmacéutica como comparación de precios más económica NO constituye «sustituir medicamentos»**, siempre que se presente exclusivamente como comparación de precios referenciales (obtenidos de PostgreSQL, excluyendo productos `"Por completar"` y desactivados), sin recomendación personal de cambiar de medicamento y manteniendo el aviso de consultar al químico farmacéutico.
   - Autoriza ampliar las respuestas con información general no clínica: consejos generales de almacenamiento y revisión de fecha de vencimiento, condición de receta según la ficha aprobada, y sugerencia informativa de farmacia con horario público si consta en la base de datos.
3. **Redacción acotada por LLM (capa gratuita, US\$0) y chequeo automático integral**: precisa que Gemini (sin facturación, tope de 2 llamadas concurrentes por instancia, cuota diaria compartida en Redis fail-closed, cero PII/sesión/historial) solo interpreta consultas permitidas y redacta usando exclusivamente la ficha aprobada e información general no clínica autorizada, sometiendo **también todo el texto ampliado** al chequeo automático que bloquea dosis, diagnóstico, combinar medicamentos, recomendación para niños o embarazadas y promesas de curación, con fallback al texto literal de la ficha.

### Prohibiciones constitucionales que permanecen 100 % intactas
- **Nunca** diagnosticar, prescribir ni indicar dosis/posología.
- **Nunca** recomendar **combinar medicamentos** ni evaluar interacciones personales.
- **Nunca** recomendar tratamientos ni medicamentos para **niños/bebés**, **embarazadas** o personas en lactancia.
- **Nunca** emitir promesas de curación ni elegir un medicamento para una persona.
- **Nunca** inventar precios, stock, horarios ni exponer productos `"Por completar"` o desactivados (`INACTIVO`).
- **Urgencias**: prioridad máxima y exclusiva (SAMU 106, Bomberos 116, Policía 105) sin llamadas a Gemini ni mezcla con tarjetas.
- **Privacidad y costo US\$0**: cero datos personales, sesión ni historial a Gemini; capa gratuita sin facturación; `mock` por defecto en TEST/DEMO.

---

## 2. Texto vigente vs. texto propuesto para ratificación (`v3.1.0`)

### A. Adición al Principio III (tras línea 55)
> Como evolución trazable de F06.1 (Spec 035 — FarmaIA con fichas revisadas), el módulo PUEDE responder consultas educativas generales sobre medicamentos individuales mediante fichas revisadas (uso general, advertencias generales, cuándo consultar y si requiere receta) y consultas sobre molestias comunes mediante textos fijos revisados (opciones de uso habitual y cuándo acudir al médico). Asimismo PUEDE complementar la respuesta con información general NO clínica: comparación de precios de productos activos del catálogo con el mismo principio activo, misma concentración y misma forma farmacéutica (excluyendo productos «Por completar» o desactivados, siempre desde PostgreSQL y sin recomendar cambiar de medicamento), consejos generales de almacenamiento y revisión de fecha de vencimiento, condición de receta según la ficha aprobada y farmacia pública con su horario si está registrado en la base de datos. El sistema PUEDE generar borradores internos y exportarlos para revisión profesional externa (archivo Excel con decisión explícita, nombre del revisor y fecha, sin crear usuario ni rol nuevo), pero NINGUNA ficha sin aprobación expresa ni validación automática anti-dosis/diagnóstico/combinación/curación DEBE exponerse al público. Cuando el proveedor LLM opcional (capa gratuita sin facturación, costo US\$0) esté habilitado, solo PUEDE recibir la consulta filtrada sin datos personales, sesión ni historial y, para redacción, únicamente la ficha aprobada y hechos públicos autorizados; todo texto redactado o ampliado DEBE pasar el chequeo automático de seguridad y, ante fallo, falta de cuota o incumplimiento, DEBE mostrarse el texto literal de la ficha revisada. Precios, farmacias y horarios DEBEN provenir siempre de PostgreSQL; si un medicamento carece de ficha aprobada, DEBE declararse esa ausencia y mostrar únicamente precios y farmacias públicos.

### B. Precisión y corrección en el Principio XIX (líneas 281–291)
- **Texto vigente**:
  > Las comparaciones DEBEN limitarse a información verificable y NO DEBEN presentarse como equivalencia terapéutica, sustitución de medicamentos o consejo clínico personalizado.
  > Como ampliación normativa exclusiva de F06.1, SE PERMITEN descripciones educativas de clases de medicamentos y opciones de uso habitual asociadas a molestias comunes, siempre que cada afirmación pertinente esté respaldada por fuentes farmacéuticas verificadas y por revisión profesional previa a su exposición a usuarios reales.
  > Esta excepción limitada a la prohibición de recomendar tratamientos del capítulo 9 histórico del maestro v2.0 NO permite diagnosticar, prescribir, recomendar dosis, elegir un producto o tratamiento para una persona, afirmar seguridad clínica sin respaldo ni usar información médica personal para decidir qué debe tomar un usuario.
- **Texto propuesto (sustituye el bloque anterior al ratificarse `v3.1.0`)**:
  > Las comparaciones DEBEN limitarse a información verificable de la base de datos y NO DEBEN presentarse como equivalencia terapéutica, sustitución de medicamentos ni consejo clínico personalizado. **Se aclara expresamente que mostrar productos activos del catálogo con el mismo principio activo, la misma concentración y la misma forma farmacéutica como comparación de precios más económica NO constituye «sustituir medicamentos»**, siempre que se excluyan productos «Por completar» o desactivados, NO incluya recomendación personal de cambiar de medicamento y conserve el aviso de consultar al químico farmacéutico.
  > Como ampliación normativa exclusiva de F06.1 y su evolución en Spec 035 (FarmaIA con fichas revisadas), SE PERMITEN descripciones educativas generales de medicamentos individuales (uso general, advertencias generales, cuándo consultar y condición de receta), textos fijos revisados de opciones de uso habitual y señales de consulta médica para molestias comunes, e información general NO clínica complementaria (consejos generales de almacenamiento y revisión de fecha de vencimiento, condición de receta según la ficha y datos públicos de farmacia/horario), siempre que cada ficha esté respaldada por revisión profesional previa documentada (revisor y fecha) y que tanto las fichas como todo texto ampliado superen controles automáticos antes de exponerse a usuarios reales.
  > Esta excepción limitada a la prohibición de recomendar tratamientos del capítulo 9 histórico del maestro v2.0 NO permite diagnosticar, prescribir, recomendar dosis, **recomendar combinar medicamentos**, recomendar para niños, bebés o embarazadas, emitir promesas de curación, elegir un producto o tratamiento para una persona, afirmar seguridad clínica sin respaldo ni usar información médica personal para decidir qué debe tomar un usuario.

### C. Registro en `Governance` (se añadiría al ratificarse `v3.1.0`)
> La versión 3.1.0 amplía y precisa de forma compatible los principios III y XIX para la Spec 035 («FarmaIA con fichas revisadas»): habilita fichas educativas revisadas de medicamentos individuales y textos fijos revisados para síntomas comunes, generación de borradores internos exportados a Excel para revisión profesional externa sin crear roles nuevos, redacción acotada por LLM en capa gratuita (US\$0, cero PII/sesión/historial) con chequeo automático sobre fichas y texto ampliado más fallback literal, e información general no clínica (comparación de precios de misma presentación —aclarando expresamente en XIX que mostrar el mismo principio activo, concentración y forma como comparación de precios sin recomendación personal NO es sustituir medicamentos—, consejos generales de almacenamiento/vencimiento, condición de receta y horario público desde PostgreSQL), manteniendo intactas las prohibiciones de dosis, diagnóstico, combinar medicamentos, recomendación para niños o embarazadas y promesas de curación. Ratificada expresamente por Andre el [FECHA] sobre `specs/035-farmaia-fichas/propuesta-enmienda-constitution.md`.

---

## 3. Impacto sobre requisitos históricos y transición

1. **Continuidad histórica (Principio XV)**: No se reescriben ni eliminan `specs/009` (F06.1), `specs/025` (F06.2) ni `specs/030` (F09.1). Esta aclaración en Principio XIX armoniza expresamente F06.2 `D-04` (comparación por mismo principio activo, concentración y forma) con Spec 035 y Spec 034b (exclusión de `"Por completar"` y productos `INACTIVO`).
2. **Transición**:
   - **Etapa 1 (actual)**: Esta propuesta corregida permanece en `specs/035-farmaia-fichas/propuesta-enmienda-constitution.md` para revisión final de Andre. `.specify/memory/constitution.md` **NO** ha sido modificada y permanece en `v3.0.0`.
   - **Etapa 2 (solo tras revisión y orden expresa de Andre)**: Aplicar `v3.1.0` en `.specify/memory/constitution.md`, implementar `T001`–`T024` y acreditar con pruebas automatizadas la exclusión de `"Por completar"` / desactivados / concentración o forma distinta, la presencia de consejos de almacenamiento/vencimiento y el bloqueo de dosis, diagnóstico, combinar medicamentos, niños, embarazadas y promesas de curación tanto en el filtro como en el chequeo automático del texto ampliado.
