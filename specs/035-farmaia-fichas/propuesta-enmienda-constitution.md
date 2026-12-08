# Propuesta de enmienda constitucional: FarmaIA con fichas revisadas y redacción acotada con Gemini

**Estado**: PROPUESTA pendiente de aprobación humana expresa (NO aplicada).  
**Fecha**: 2026-12-08 (America/Lima).  
**Origen**: Mejora aprobada por Andre para `specs/035-farmaia-fichas` («FarmaIA con fichas revisadas»: responder preguntas educativas sobre medicamentos y síntomas comunes usando fichas aprobadas por un revisor externo en Excel, Gemini solo para entender y redactar sobre la ficha aprobada, precios/farmacias desde BD, costo US\$0, sin diagnóstico ni dosis).  
**Versión candidata**: **3.1.0** (**MINOR**, porque amplía y precisa de forma compatible la ampliación educativa ya existente en los principios III y XIX sin eliminar ni relajar ninguna prohibición clínica, de privacidad, de seguridad ni de costos).

---

## 1. Motivo, fuentes y principios afectados

### Situación en Constitution `v3.0.0`
1. **Principio III — FarmaFind AI complementario e informativo** (líneas 33–55):
   - Habilita conversación informativa y descripciones educativas de clases de medicamentos y opciones de uso habitual asociadas a molestias comunes, exigiendo fuentes verificadas, autorizadas y revisadas por un profesional competente antes de exponerse a usuarios reales.
   - Define arquitectura híbrida con búsqueda determinista como fuente de hechos, `MockAIProvider` predeterminado y LLM externo opcional detrás de un puerto configurable, con límites estrictos, cero PII/datos clínicos personales, fallback y revisión de condiciones vigentes y consentimiento/aviso antes de uso real.
2. **Principio XIX — Límites clínicos y veracidad de la IA** (líneas 276–295):
   - Prohíbe terminantemente diagnosticar, prescribir, recomendar dosis, sustituir medicamentos, elegir tratamiento personal o inventar precios/disponibilidad.
   - Dice actualmente: *«Como ampliación normativa exclusiva de F06.1, SE PERMITEN descripciones educativas de clases de medicamentos y opciones de uso habitual asociadas a molestias comunes, siempre que cada afirmación pertinente esté respaldada por fuentes farmacéuticas verificadas y por revisión profesional previa a su exposición a usuarios reales.»*

### Razón de la precisión propuesta (`v3.1.0`)
Spec 035 (`FarmaIA con fichas revisadas`) introduce cuatro precisiones operativas que conviene dejar trazadas expresamente en la Constitution para evitar ambigüedad interpretativa entre `v3.0.0`, `F06.1`, `F06.2` y `F09.1`:
1. **Fichas educativas revisadas por medicamento individual** (no solo clases de medicamentos para molestias comunes): permite responder preguntas generales como «¿para qué sirve el paracetamol?», cubriendo únicamente uso general, advertencias generales, cuándo consultar y condición de receta, siempre respaldadas por revisión profesional previa (`revisado por` y fecha) y chequeo automático anti-dosis/anti-diagnóstico/anti-curación.
2. **Flujo de borradores + revisión externa en Excel (sin usuario ni rol nuevo)**: aclara que el sistema puede generar borradores internos de fichas para facilitar la revisión profesional externa en formato Excel, siempre que ningún borrador o ficha no aprobada sea accesible ni visible al público bajo ninguna circunstancia.
3. **Redacción acotada por LLM sobre la ficha aprobada + texto fijo para síntomas comunes**: precisa que el proveedor LLM opcional (capa gratuita de Gemini, US\$0, sin facturación) puede usarse tanto para interpretar preguntas generales sin PII como para redactar en español basándose **exclusivamente** en los campos de una ficha de medicamento aprobada (con post-chequeo determinista y fallback al texto literal de la ficha), mientras los síntomas comunes usan **texto fijo revisado** y los precios/farmacias salen exclusivamente de la base de datos.
4. **Comportamiento ante ausencia de ficha aprobada**: formaliza que, si un medicamento no tiene ficha aprobada, FarmaIA declara esa ausencia y muestra únicamente precios referenciales y farmacias de la base de datos.

### Garantías constitucionales que permanecen 100 % intactas
- **Prohibición absoluta (Principio XIX)**: nunca diagnosticar, nunca prescribir, nunca recomendar dosis/posología, nunca sustituir medicamentos, nunca elegir un producto para una persona, y rechazo previo obligatorio de consultas sobre embarazo, lactancia, bebés/niños y situaciones clínicas individuales.
- **Urgencias**: prioridad máxima con números oficiales (SAMU 106, Bomberos 116, Policía 105) sin llamadas a LLM ni mezcla con tarjetas.
- **Datos y RLS (Principios VII y VIII)**: precios y farmacias solo desde herramientas públicas F03/F07; cero exposición de inventario privado, reservas o datos de otras farmacias.
- **Privacidad y Costos (Principios III, XII y XX)**: costo **US\$0** (capa gratuita sin facturación, `mock` por defecto en TEST/DEMO), cuotas diarias compartidas en Redis (`fail-closed`), y cero envío de datos personales, sesión o historial a terceros.

---

## 2. Texto vigente vs. texto propuesto para ratificación (`v3.1.0`)

### A. Adición al Principio III (tras línea 55)
> Como evolución trazable de F06.1 (Spec 035 — FarmaIA con fichas revisadas), el módulo PUEDE responder consultas educativas generales sobre medicamentos individuales mediante fichas revisadas (uso general, advertencias generales, cuándo consultar y si requiere receta) y consultas sobre molestias comunes mediante textos fijos revisados (opciones de uso habitual y cuándo acudir al médico). El sistema PUEDE generar borradores internos y exportarlos para revisión profesional externa (p. ej. archivo Excel con decisión explícita, nombre del revisor y fecha, sin requerir rol ni usuario adicional), pero NINGUNA ficha sin aprobación expresa ni validación automática anti-dosis/diagnóstico/curación DEBE exponerse al público. Cuando el proveedor LLM opcional (capa gratuita sin facturación, costo US\$0) esté habilitado, solo PUEDE recibir la consulta filtrada sin datos personales, sesión ni historial y, para redacción, únicamente la ficha aprobada; ante fallo, falta de cuota o incumplimiento del chequeo de salida, DEBE mostrar el texto literal de la ficha revisada. Precios y farmacias DEBEN provenir siempre de PostgreSQL; si un medicamento carece de ficha aprobada, DEBE declararse esa ausencia y mostrar únicamente precios y farmacias públicos.

### B. Precisión en el Principio XIX (líneas 283–286)
- **Texto vigente**:
  > Como ampliación normativa exclusiva de F06.1, SE PERMITEN descripciones educativas de clases de medicamentos y opciones de uso habitual asociadas a molestias comunes, siempre que cada afirmación pertinente esté respaldada por fuentes farmacéuticas verificadas y por revisión profesional previa a su exposición a usuarios reales.
- **Texto propuesto**:
  > Como ampliación normativa exclusiva de F06.1 y su evolución en Spec 035 (FarmaIA con fichas revisadas), SE PERMITEN descripciones educativas generales de medicamentos individuales (uso general, advertencias generales, cuándo consultar y condición de receta) y textos fijos revisados de opciones de uso habitual y señales de consulta médica para molestias comunes, siempre que cada ficha esté respaldada por revisión profesional previa documentada (revisor y fecha) y supere controles automáticos contra dosis, diagnósticos y promesas de curación antes de exponerse a usuarios reales. Las consultas de dosis, diagnóstico, prescripción, sustitución, embarazo, lactancia, menores o idoneidad personal DEBEN seguir rechazándose antes de invocar al modelo externo.

### C. Registro en `Governance` (se añadiría al ratificarse `v3.1.0`)
> La versión 3.1.0 amplía y precisa de forma compatible los principios III y XIX para la Spec 035 («FarmaIA con fichas revisadas»): habilita fichas educativas revisadas de medicamentos individuales y textos fijos revisados para síntomas comunes, generación de borradores internos exportados a Excel para revisión profesional externa sin crear roles nuevos, redacción acotada por LLM en capa gratuita (US\$0, cero PII/sesión/historial) con fallback al texto literal de la ficha y precios/farmacias exclusivos de PostgreSQL, conservando intactas todas las prohibiciones clínicas del principio XIX. Ratificada expresamente por Andre el [FECHA] sobre `specs/035-farmaia-fichas/propuesta-enmienda-constitution.md`.

---

## 3. Impacto sobre requisitos históricos y transición

1. **Continuidad histórica (Principio XV)**: No se reescriben ni eliminan `specs/009` (F06.1), `specs/025` (F06.2) ni `specs/030` (F09.1). Spec 035 enmienda expresamente el bloqueo incondicional de «para qué sirve» y molestias simples que existía en `F061-FR-032`, `F062-FR-012` y `F091-FR-013`, dejando trazabilidad explícita y manteniendo todas las demás garantías.
2. **Transición**:
   - **Etapa 1 (actual)**: Esta propuesta permanece como documento pendiente de aprobación en `specs/035-farmaia-fichas/propuesta-enmienda-constitution.md`. `.specify/memory/constitution.md` permanece sin modificar en `v3.0.0`.
   - **Etapa 2 (tras aprobación expresa de Andre en D-02)**: Si Andre aprueba `D-02 = A`, se aplica esta enmienda (`v3.1.0`) en `.specify/memory/constitution.md` como primer paso de implementación y se verifican todas las evidencias de compatibilidad (batería clínica negativa incluyendo dosis/diagnóstico/embarazo/niños, chequeo automático de fichas, privacidad de payload Gemini, fallback literal y regresión F06.2).
