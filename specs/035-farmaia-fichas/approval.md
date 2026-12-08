# Aprobaciones registradas: Spec 035 — FarmaIA con fichas revisadas

## Aprobación de Etapa 1, decisiones D-01..D-05, enmienda v3.1.0 y autorización de Etapa 2
- **Responsable**: Andre
- **Fecha**: 2026-12-08 (America/Lima)
- **Revisión aprobada**: commit `a3ae707` en rama `feat/035-farmaia-fichas`
- **Decisiones aprobadas**:
  - `D-01 = A`: Archivo JSON versionado (`backend/src/modules/asistente-ia/data/fichas-aprobadas.json`), **0 SQL nuevo**.
  - `D-02 = A`: Enmienda constitucional MINOR `v3.1.0` aprobada y aplicada en `.specify/memory/constitution.md` con fecha `2026-12-08` (aclarando en Principio XIX que mostrar productos activos con el mismo principio activo, concentración y forma como comparación de precios sin recomendación personal NO es «sustituir medicamentos»).
  - `D-03 = A`: Borradores generados con plantilla determinista + opción asistida por Gemini (US\$0, sin datos personales).
  - `D-04 = A`: Fichas `TEST_ONLY` solo en pruebas y DEMO; producción vacía hasta importar el Excel real firmado.
  - `D-05 = B`: Tope de **2 llamadas concurrentes por instancia** en Gemini + aviso fijo actualizado en el chat.
- **Alcance autorizado**: `T001`–`T024`, incluyendo información general no clínica (misma presentación más económica desde BD sin `"Por completar"` ni `INACTIVO`, consejos generales de almacenamiento/vencimiento, condición de receta y farmacia con horario), generación de Excel de borradores fuera del repositorio, pruebas reales, PR, CI en verde y merge a `main`.
- **Fuera de esta autorización**: Despliegue a producción, cambios en `.env.production` y activación de facturación (esperan autorización aparte).
