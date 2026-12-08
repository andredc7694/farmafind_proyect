# Contrato del archivo Excel de revisión externa de fichas (Spec 035)

**Formato**: `.xlsx` (OOXML generado y leído con `@excel.js/exceljs@0.15.0`, sin macros, sin vínculos externos, sin fórmulas ejecutables).  
**Propósito**: Entregar borradores legibles a un revisor profesional externo (sin crear usuario ni rol en FarmaFind) y reimportar únicamente las fichas marcadas como aprobadas (`OK`) con `Revisado por` y `Fecha revisión`.

---

## 1. Hojas del libro `.xlsx`

1. **`Instrucciones`**: guía breve de 1 página para el revisor externo (qué revisar, prohibición absoluta de incluir dosis, diagnósticos o promesas de curación, cómo marcar `OK` o `Corrección`, y dónde colocar su nombre y fecha).
2. **`Fichas_Medicamentos`**: una fila por ficha de medicamento (20 a 30 filas iniciales).
3. **`Fichas_Sintomas`**: una fila por síntoma común (8 a 10 filas iniciales con texto fijo revisable).

---

## 2. Columnas de `Fichas_Medicamentos` (una fila por ficha)

| Col | Encabezado exacto | Origen | Obligatorio al importar `OK` | Descripción |
|---|---|---|---|---|
| A | `ID` | Sistema | Sí | Identificador estable (ej. `med-paracetamol`) |
| B | `Principio activo` | Sistema | Sí | Principio activo normalizado del catálogo |
| C | `Nombre visible` | Sistema | Sí | Nombre legible mostrado al usuario |
| D | `Sinonimos` | Sistema / Revisor | No | Sinónimos/marcas separados por `;` |
| E | `Para que se usa` | Borrador / Revisor | Sí (20..600 chars) | Uso educativo general; sin dosis ni promesas |
| F | `Advertencias generales` | Borrador / Revisor | Sí (20..600 chars) | Precauciones generales educativas |
| G | `Cuando consultar` | Borrador / Revisor | Sí (20..500 chars) | Cuándo acudir al médico o químico farmacéutico |
| H | `Requiere receta` | Borrador / Revisor | Sí (`SI` / `NO` / `SEGUN_PRESENTACION`) | Condición general de receta |
| I | `Nota de receta` | Borrador / Revisor | Sí (10..240 chars) | Explicación breve de receta |
| J | `Consejo de almacenamiento y vencimiento` | Borrador / Revisor | Sí (20..300 chars) | Consejo general no clínico de conservación y revisión de fecha de vencimiento |
| K | `Fuente de referencia` | Borrador / Revisor | Sí (5..240 chars) | Fuente farmacéutica verificable |
| L | `Chequeo automatico` | Sistema | Informativo | Estado previo al exportar (`APTO_BORRADOR`) |
| M | `Decision (OK / Correccion)` | **Revisor externo** | **Sí (`OK`)** | Lista desplegable: `OK` o `Correccion`. Cualquier otro valor o vacío NO se aprueba |
| N | `Observaciones / Correccion` | **Revisor externo** | No | Notas del revisor cuando pide corrección |
| O | `Revisado por` | **Revisor externo** | **Sí (3..120 chars)** | Nombre completo y/o colegiatura del profesional |
| P | `Fecha revision (AAAA-MM-DD)` | **Revisor externo** | **Sí (fecha válida)** | Fecha real de revisión (no futura) |
| Q | `Vigente hasta (AAAA-MM-DD)` | **Revisor externo** | No | Fecha opcional de vigencia |

---

## 3. Columnas de `Fichas_Sintomas` (una fila por síntoma común)

| Col | Encabezado exacto | Origen | Obligatorio al importar `OK` | Descripción |
|---|---|---|---|---|
| A | `ID` | Sistema | Sí | Identificador estable (ej. `sint-fiebre`) |
| B | `Sintoma comun` | Sistema | Sí | Nombre visible (ej. `Fiebre leve en adultos`) |
| C | `Claves de busqueda` | Sistema / Revisor | Sí (min 1) | Palabras clave separadas por `;` |
| D | `Texto fijo revisado` | Borrador / Revisor | Sí (40..900 chars) | Texto literal educativo con opciones de uso habitual |
| E | `Opciones de uso habitual` | Borrador / Revisor | Sí (1..6 ítems `;`) | Clases o principios activos de referencia |
| F | `Cuando acudir al medico` | Borrador / Revisor | Sí (30..500 chars) | Señales para acudir a evaluación médica |
| G | `Fuente de referencia` | Borrador / Revisor | Sí (5..240 chars) | Fuente sanitaria verificable |
| H | `Chequeo automatico` | Sistema | Informativo | Estado previo al exportar (`APTO_BORRADOR`) |
| I | `Decision (OK / Correccion)` | **Revisor externo** | **Sí (`OK`)** | Lista desplegable: `OK` o `Correccion` |
| J | `Observaciones / Correccion` | **Revisor externo** | No | Comentarios del revisor |
| K | `Revisado por` | **Revisor externo** | **Sí (3..120 chars)** | Nombre del profesional externo |
| L | `Fecha revision (AAAA-MM-DD)` | **Revisor externo** | **Sí (fecha válida)** | Fecha real de revisión (no futura) |
| M | `Vigente hasta (AAAA-MM-DD)` | **Revisor externo** | No | Vigencia opcional |

---

## 4. Reglas de importación estricta (cero exposición de no aprobadas)

1. El importador rechaza el archivo si supera límites seguros (5 MB, macros `vbaProject`, `externalLinks` o falta de hojas/encabezados requeridos).
2. Evalúa fila por fila:
   - Si `Decision (OK / Correccion)` no es exactamente `OK` (insensible a mayúsculas/espacios): **se omite** y se reporta como `NO_APROBADA` (`CORRECCION` o `SIN_DECISION`).
   - Si falta `Revisado por` o `Fecha revision` (o fecha inválida/futura): **se rechaza** la fila y se reporta el motivo.
   - Si el texto final (incluso tras ediciones del revisor, incluido el consejo de almacenamiento) falla `validateFichaSafety()` (dosis, diagnóstico, combinar medicamentos, recomendación para niños/embarazadas, promesa de curación o campo vacío): **se rechaza** la fila con la regla exacta disparada.
3. Solo las filas que superan todos los controles se escriben con `estado: 'APROBADA'` y `alcance: 'PRODUCTION'` en `fichas-aprobadas.json`, emitiendo un resumen verificable (`aprobadas`, `enCorreccion`, `rechazadasPorChequeo`, `sinDecision`).
