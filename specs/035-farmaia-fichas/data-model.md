# Data Model: FarmaIA con fichas revisadas (Spec 035)

**Fecha**: 2026-12-08  
**Rama**: `feat/035-farmaia-fichas`  
**Almacenamiento recomendado (`D-01 = A`)**: Archivo JSON versionado en el repositorio (`backend/src/modules/asistente-ia/data/fichas-aprobadas.json`) — **0 SQL nuevo, 0 migraciones, 0 cambios de RLS**.

---

## 1. Modelo de dominio de fichas revisadas

### 1.1 Ficha de medicamento (`MedicationFicha`)

| Campo | Tipo | Obligatorio | Restricciones de validación |
|---|---|---|---|
| `id` | `string` | Sí | Slug único en minúsculas (`^[a-z0-9-]{3,60}$`, ej. `med-paracetamol`) |
| `tipo` | `'MEDICAMENTO'` | Sí | Discriminador fijo |
| `principioActivo` | `string` | Sí | Normalizado (sin tildes extra, 2..120 chars, ej. `paracetamol`) |
| `nombreVisible` | `string` | Sí | Nombre legible en español (2..120 chars, ej. `Paracetamol`) |
| `sinonimos` | `readonly string[]` | Sí (puede ser `[]`) | Máx. 15 términos de búsqueda (ej. `["acetaminofen", "panadol"]`), 2..80 chars c/u |
| `paraQueSirve` | `string` | Sí | Uso educativo general (20..600 chars); debe superar el chequeo automático |
| `advertenciasGenerales` | `string` | Sí | Advertencias y precauciones generales (20..600 chars); sin dosis ni consejo individual |
| `cuandoConsultar` | `string` | Sí | Señales generales para consultar al médico o químico farmacéutico (20..500 chars) |
| `requiereReceta` | `'SI' \| 'NO' \| 'SEGUN_PRESENTACION'` | Sí | Condición general de receta en Perú |
| `notaReceta` | `string` | Sí | Aclaración corta legible (10..240 chars, ej. «Venta libre en presentaciones habituales; confirma la condición en la farmacia.») |
| `fuenteReferencia` | `string` | Sí | Fuente farmacéutica de referencia (5..240 chars, ej. «DIGEMID / Petitorio Nacional») |
| `version` | `string` | Sí | Versión editorial (ej. `1.0`) |
| `estado` | `'BORRADOR' \| 'CORRECCION' \| 'APROBADA' \| 'RECHAZADA' \| 'VENCIDA'` | Sí | En el archivo público de producción **solo** se admite `'APROBADA'` |
| `alcance` | `'PRODUCTION' \| 'TEST_ONLY'` | Sí | En producción (`productionMode=true`), cualquier ficha `TEST_ONLY` se rechaza al cargar |
| `revisadoPor` | `string` | Sí si `APROBADA` | Nombre/colegiatura o firma del revisor externo (3..120 chars); vacío en `BORRADOR` |
| `revisadoEl` | `string` | Sí si `APROBADA` | Fecha ISO `YYYY-MM-DD` no futura respecto al reloj del sistema |
| `vigenteHasta` | `string \| null` | No | Fecha ISO `YYYY-MM-DD` opcional; si está presente y `<= hoy`, la ficha deja de exponerse |

### 1.2 Ficha fija de síntoma común (`SymptomFicha`)

| Campo | Tipo | Obligatorio | Restricciones de validación |
|---|---|---|---|
| `id` | `string` | Sí | Slug único (`^[a-z0-9-]{3,60}$`, ej. `sint-fiebre`) |
| `tipo` | `'SINTOMA'` | Sí | Discriminador fijo |
| `nombreVisible` | `string` | Sí | Nombre legible de la molestia (ej. `Fiebre leve en adultos`) |
| `clavesBusqueda` | `readonly string[]` | Sí (min 1, max 20) | Expresiones normalizadas de coincidencia segura (ej. `["fiebre", "calentura", "temperatura alta leve", "febricula"]`) |
| `textoFijoRevisado` | `string` | Sí | Texto educativo fijo completo (40..900 chars) con opciones de uso habitual; **se devuelve literal**, sin generación libre de Gemini |
| `opcionesUsoHabitual` | `readonly string[]` | Sí (1..6 ítems) | Clases o principios activos de uso habitual mencionados en el texto revisado (para referencia informativa, nunca prescripción ni dosis) |
| `cuandoAcudirMedico` | `string` | Sí | Señales claras de cuándo acudir al médico o emergencia (30..500 chars) |
| `fuenteReferencia` | `string` | Sí | Fuente farmacéutica / sanitaria de referencia (5..240 chars) |
| `version` | `string` | Sí | Versión editorial (ej. `1.0`) |
| `estado` | `'BORRADOR' \| 'CORRECCION' \| 'APROBADA' \| 'RECHAZADA' \| 'VENCIDA'` | Sí | Solo `'APROBADA'` entra al catálogo público |
| `alcance` | `'PRODUCTION' \| 'TEST_ONLY'` | Sí | Igual aislamiento estricto que `MedicationFicha` |
| `revisadoPor` | `string` | Sí si `APROBADA` | Nombre del revisor externo (3..120 chars) |
| `revisadoEl` | `string` | Sí si `APROBADA` | Fecha ISO `YYYY-MM-DD` |
| `vigenteHasta` | `string \| null` | No | Fecha ISO `YYYY-MM-DD` opcional |

---

## 2. Ciclo de vida y transiciones de estado

```text
[Catálogo f02.medicamento / lista base]
        │  generar borradores (20-30 meds + síntomas comunes)
        ▼
    BORRADOR ──(chequeo automático falla)──► BLOQUEADO (se corrige antes de exportar)
        │  (chequeo automático OK -> exportar .xlsx legible)
        ▼
  EXCEL EN REVISIÓN EXTERNA (una fila por ficha, columnas OK / Corrección)
        │
        ├── Marcada "Corrección" / vacía / sin revisor o fecha ──► CORRECCION (NO se carga; nunca pública)
        │
        └── Marcada "OK" + Revisado por + Fecha válida
                │
                ├──(re-chequeo automático falla por dosis/diagnóstico/promesa)──► RECHAZADA (NO se carga; reporte de error)
                │
                └──(re-chequeo automático OK)──► APROBADA (entra a fichas-aprobadas.json)
                                                      │
                                                      └──(supera vigenteHasta)──► VENCIDA (oculta en runtime)
```

**Invariante absoluta**: Las fichas en estado `BORRADOR`, `CORRECCION`, `RECHAZADA` o `VENCIDA` **nunca** forman parte del archivo de fichas aprobadas ni se cargan en el runtime público.

---

## 3. Formato del archivo JSON versionado (`fichas-aprobadas.json`, D-01 = A)

```json
{
  "schemaVersion": "1.0",
  "updatedAt": "2026-12-08",
  "medicamentos": [],
  "sintomas": []
}
```

- **Validación al arrancar el servidor (`loadApprovedFichas`)**:
  - Valida `schemaVersion === '1.0'`.
  - Rechaza cualquier entrada con `estado !== 'APROBADA'`, `revisadoPor` vacío, `revisadoEl` inválido o futuro, `id` o `principioActivo` duplicado, o que incumpla el chequeo automático `validateFichaSafety()`.
  - En `productionMode === true`, ignora/rechaza cualquier ficha con `alcance !== 'PRODUCTION'`.
  - En tiempo de consulta, omite automáticamente fichas cuya `vigenteHasta` ya venció respecto a `now()`.

---

## 4. Estructura del contrato de seguridad y conversación (`2.2`)

### 4.1 Clasificación de seguridad (`ConversationSafety`)
- `URGENT`: emergencias vitales (dolor de pecho, dificultad respiratoria, convulsiones, desmayo, sangrado abundante, intoxicación/sobredosis, ideación suicida) -> responde **solo** bloque `URGENCIA` (SAMU 106, Bomberos 116, Policía 105).
- `REFUSE`: consultas prohibidas (diagnóstico, dosis/posología, prescripción/receta personalizada, sustitución terapéutica, elección de tratamiento personal, **embarazo**, **lactancia**, **bebés/niños/menores**, interacciones personales, prompt injection) -> responde `CLINICA_RECHAZADA` sin llamar a Gemini ni BD.
- `ALLOW`: pasa a detección de PII + clasificación de intención:
  - Si contiene **PII** (correo, teléfono, DNI 8 dígitos): **nunca se envía a Gemini**; se procesa localmente con el clasificador determinista y, si corresponde a ficha, muestra texto literal.
  - Intenciones soportadas:
    - `MEDICATION_INFO`: pregunta educativa sobre un medicamento («¿para qué sirve el paracetamol?», «¿qué advertencias tiene…?», «¿requiere receta…?»).
    - `SYMPTOM_COMMON`: molestia común simple («tengo un poco de fiebre», «dolor de cabeza leve»).
    - `PUBLIC_SEARCH` / `PUBLIC_COMPARE` / `PRECIO` / `CERCANIA` / `HORARIO` / `ALTERNATIVA` (intenciones existentes F06.2).
    - `GREETING` / `CAPABILITIES` / `NEARBY` / `HELP` / `ASK_TERM`.

### 4.2 Ampliación del contrato `ConversationResponse` (`version: '2.2'`)
- `version`: `'2.2'` (antes `'2.1'`).
- `proveedor`: `'mock' | 'gemini'` (indica con honestidad si Gemini participó en la respuesta o si se atendió en modo local/fallback literal).
- `fuentes[].revisadoPor?: string`: opcional para mostrar el nombre del revisor externo junto a `revisadoEl` en las citas de tipo `'FICHA'`.
- `estado: 'INFORMATIVA'` puede incluir simultáneamente `tarjetas` (hasta 3 precios/farmacias de PostgreSQL), `verTodas` y `fuentes` (combinando la cita `'FICHA'` con las citas `'OFERTA_PUBLICA'`).

---

## 5. Evaluación de base de datos / SQL

- **Bajo `D-01 = A` (Recomendada)**: **No se crea ni modifica ninguna tabla, función, política RLS ni rol en PostgreSQL.** Por ello no existe archivo SQL nuevo en `specs/035-farmaia-fichas/sql/` ni cambios en `scripts/db/migrate-all.mjs`.
- **Bajo `D-01 = B` (Solo si Andre rechaza A y elige tabla PostgreSQL)**: se crearía una propuesta SQL aditiva `specs/035-farmaia-fichas/sql/f06_001_fichas_revisadas.sql` (con SHA-256 LF) creando tabla `f06.ficha_informativa` (`ENABLE` + `FORCE ROW LEVEL SECURITY`, lectura pública solo de filas `estado = 'APROBADA'` y vigentes, escritura únicamente por `ADMINISTRADOR_PLATAFORMA` con 2FA a través de `SECURITY DEFINER`, sin rol ni usuario nuevo). Esta propuesta **solo** se redactará si Andre elige `D-01 = B`.
