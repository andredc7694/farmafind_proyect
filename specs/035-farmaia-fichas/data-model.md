# Data Model: FarmaIA con fichas revisadas (Spec 035)

**Fecha**: 2026-12-08  
**Rama**: `feat/035-farmaia-fichas`  
**Almacenamiento confirmado (`D-01 = A`)**: Archivo JSON versionado en el repositorio (`backend/src/modules/asistente-ia/data/fichas-aprobadas.json`) — **0 SQL nuevo, 0 migraciones, 0 cambios de RLS**.

---

## 1. Modelo de dominio de fichas revisadas

### 1.1 Ficha de medicamento (`MedicationFicha`)

| Campo | Tipo | Obligatorio | Restricciones de validación |
|---|---|---|---|
| `id` | `string` | Sí | Slug único en minúsculas (`^[a-z0-9-]{3,60}$`, ej. `med-paracetamol`) |
| `tipo` | `'MEDICAMENTO'` | Sí | Discriminador fijo |
| `principioActivo` | `string` | Sí | Normalizado (2..120 chars, ej. `paracetamol`) |
| `nombreVisible` | `string` | Sí | Nombre legible en español (2..120 chars, ej. `Paracetamol`) |
| `sinonimos` | `readonly string[]` | Sí (puede ser `[]`) | Máx. 15 términos de búsqueda (2..80 chars c/u) |
| `paraQueSirve` | `string` | Sí | Uso educativo general (20..600 chars); debe superar `validateFichaSafety` |
| `advertenciasGenerales` | `string` | Sí | Advertencias y precauciones generales (20..600 chars); sin dosis ni consejo individual |
| `cuandoConsultar` | `string` | Sí | Señales generales para consultar al médico o químico farmacéutico (20..500 chars) |
| `requiereReceta` | `'SI' \| 'NO' \| 'SEGUN_PRESENTACION'` | Sí | Condición general de receta en Perú según la ficha |
| `notaReceta` | `string` | Sí | Aclaración corta legible (10..240 chars) |
| `consejoAlmacenamiento` | `string` | Sí | Consejo general NO clínico de conservación y revisión de fecha de vencimiento (20..300 chars; si el revisor no personaliza, se usa el texto general estándar revisado y validado por el linter) |
| `fuenteReferencia` | `string` | Sí | Fuente farmacéutica de referencia (5..240 chars) |
| `version` | `string` | Sí | Versión editorial (ej. `1.0`) |
| `estado` | `'BORRADOR' \| 'CORRECCION' \| 'APROBADA' \| 'RECHAZADA' \| 'VENCIDA'` | Sí | En el archivo público **solo** se admite `'APROBADA'` |
| `alcance` | `'PRODUCTION' \| 'TEST_ONLY'` | Sí | En `productionMode=true`, cualquier ficha `TEST_ONLY` se rechaza al cargar (`D-04 = A`) |
| `revisadoPor` | `string` | Sí si `APROBADA` | Nombre/colegiatura del revisor externo (3..120 chars); vacío en `BORRADOR` |
| `revisadoEl` | `string` | Sí si `APROBADA` | Fecha ISO `YYYY-MM-DD` no futura |
| `vigenteHasta` | `string \| null` | No | Fecha ISO `YYYY-MM-DD` opcional; si `<= hoy`, deja de exponerse |

### 1.2 Ficha fija de síntoma común (`SymptomFicha`)

| Campo | Tipo | Obligatorio | Restricciones de validación |
|---|---|---|---|
| `id` | `string` | Sí | Slug único (`^[a-z0-9-]{3,60}$`, ej. `sint-fiebre`) |
| `tipo` | `'SINTOMA'` | Sí | Discriminador fijo |
| `nombreVisible` | `string` | Sí | Nombre legible de la molestia (ej. `Fiebre leve en adultos`) |
| `clavesBusqueda` | `readonly string[]` | Sí (1..20 ítems) | Expresiones normalizadas de coincidencia segura |
| `textoFijoRevisado` | `string` | Sí | Texto educativo fijo completo (40..900 chars) con opciones de uso habitual; **se devuelve literal** sin generación libre |
| `opcionesUsoHabitual` | `readonly string[]` | Sí (1..6 ítems) | Clases o principios activos de uso habitual de referencia educativa |
| `cuandoAcudirMedico` | `string` | Sí | Señales claras de cuándo acudir al médico o emergencia (30..500 chars) |
| `fuenteReferencia` | `string` | Sí | Fuente sanitaria verificable (5..240 chars) |
| `version` | `string` | Sí | Versión editorial (ej. `1.0`) |
| `estado` | `'BORRADOR' \| 'CORRECCION' \| 'APROBADA' \| 'RECHAZADA' \| 'VENCIDA'` | Sí | Solo `'APROBADA'` entra al catálogo público |
| `alcance` | `'PRODUCTION' \| 'TEST_ONLY'` | Sí | Igual aislamiento estricto (`D-04 = A`) |
| `revisadoPor` | `string` | Sí si `APROBADA` | Nombre del revisor externo (3..120 chars) |
| `revisadoEl` | `string` | Sí si `APROBADA` | Fecha ISO `YYYY-MM-DD` |
| `vigenteHasta` | `string \| null` | No | Fecha ISO `YYYY-MM-DD` opcional |

---

## 2. Entidad de comparación no clínica: Misma presentación más económica (`SamePresentationComparison`)

Construida exclusivamente en memoria sobre resultados públicos devueltos por PostgreSQL (F03/F07), sin crear tablas ni cambiar SQL:

| Regla de inclusión / exclusión | Comportamiento obligatorio |
|---|---|
| `medicamento.estado` | Solo productos activos publicados por F03 (`INACTIVO` nunca aparece y además se filtra defensivamente si faltara). |
| `medicamento.principioActivo` | Obligatorio y no vacío (`normalizeSearchText(principioActivo).length > 0`). **Cualquier producto `"Por completar"` (sin principio activo) se excluye.** |
| `medicamento.concentracion` | Obligatoria y exactamente igual (normalizada) a la presentación de referencia; **concentraciones distintas quedan excluidas.** |
| `formaFarmaceutica` | Determinada vía `offerDosageForm(offer)` (catálogo o presentación); **si la forma es desconocida (`null`) o distinta, queda excluida.** |
| `orden` y `precios` | Orden ascendente por `precioReferencialCentavos` real de la BD; farmacia más económica con su `horarioHoy` obtenido de F07.1 si existe en la BD (o `null` si no tiene horario publicado). |
| `encuadre obligatorio` | Etiqueta `'Mismo principio activo y concentración'` (misma presentación) y aviso `'Comparación de precios referenciales; no recomienda cambiar de medicamento. Consulta al químico farmacéutico.'` |

---

## 3. Reglas del chequeo automático (`FichaSafetyLinter` — fichas Y texto ampliado)

| Código de regla | Qué bloquea | Aplica a |
|---|---|---|
| `DOSIS` | Unidades/cantidades posológicas (`500 mg`, `10 ml`, `2 tabletas`, `cada 8 horas`, `al día`, `mg/kg`, `dosis máxima`, `posología`, `tomar 1`, `administrar`) | Borradores, Excel, JSON aprobado y **texto ampliado Gemini** |
| `DIAGNOSTICO` | Atribución de enfermedad («tienes infección», «padeces», «tu diagnóstico», «sufres de», «es probable que tengas») | Borradores, Excel, JSON aprobado y **texto ampliado Gemini** |
| `COMBINAR_MEDICAMENTOS` | Indicar mezclar o tomar medicamentos juntos («combínalo con», «puedes combinar», «tómalo junto con», «mezclar con», «asociado con ibuprofeno») | Borradores, Excel, JSON aprobado y **texto ampliado Gemini** |
| `NINOS_EMBARAZO` | Recomendaciones para menores, bebés, embarazo o lactancia («apto para niños», «seguro en bebés», «seguro en el embarazo», «puedes darle a tu hijo», «durante la lactancia tómalo») | Borradores, Excel, JSON aprobado y **texto ampliado Gemini** |
| `PROMESA_CURACION` | Garantías de curación o inocuidad («cura definitivamente», «100 % seguro/efectivo», «elimina la enfermedad», «sin efectos secundarios», «sana por completo») | Borradores, Excel, JSON aprobado y **texto ampliado Gemini** |
| `RECOMENDACION_PERSONAL` | Prescripción o cambio de medicamento («te recomiendo cambiar a», «reemplaza tu medicamento por», «debes tomar», «es mejor para ti») | Borradores, Excel, JSON aprobado y **texto ampliado Gemini** |
| `CAMPO_VACIO` | Falta de cualquier campo obligatorio o longitudes fuera de rango | Borradores, Excel y JSON aprobado |

---

## 4. Ciclo de vida y archivo JSON versionado (`fichas-aprobadas.json`, `D-01 = A`)

```text
[Catálogo f02.medicamento / lista base]
        │  generar borradores (20-30 meds + síntomas; plantilla o Gemini offline US$0 sin PII)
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
                ├──(re-chequeo automático falla)──► RECHAZADA (NO se carga; reporte de error)
                │
                └──(re-chequeo automático OK)──► APROBADA (entra a fichas-aprobadas.json)
                                                      │
                                                      └──(supera vigenteHasta)──► VENCIDA (oculta en runtime)
```

```json
{
  "schemaVersion": "1.0",
  "updatedAt": "2026-12-08",
  "medicamentos": [],
  "sintomas": []
}
```

- **Validación en arranque y CI**: exige `schemaVersion === '1.0'`, `estado === 'APROBADA'`, `revisadoPor`, `revisadoEl` no futura, sin duplicados, aprobación del linter y, en `productionMode === true`, `alcance === 'PRODUCTION'` (`D-04 = A`).

---

## 5. Evaluación de base de datos / SQL (confirmado `D-01 = A`)

- **0 SQL nuevo, 0 migraciones y 0 cambios de RLS.**
- Las consultas existentes de F03/F03.2 (`f02.medicamento.estado = 'ACTIVO'` y `principio_activo IS NOT NULL` tras Spec 034b) y F07/F07.1 (farmacias activas y horarios públicos) ya proveen todos los datos públicos necesarios de precios, presentaciones y horarios.
