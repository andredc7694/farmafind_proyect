# Propuesta de enmienda constitucional: Importación directa por lote con exclusiones confirmadas

**Estado**: PROPUESTA pendiente de aprobación humana expresa (NO aplicada).  
**Fecha**: 2026-12-08 (America/Lima).  
**Origen**: Solicitud de Andre para `specs/034-importacion-directa` («Carga directa sin aprobación del admin: fila inválida o repetida se excluye con motivo y NO frena el resto; pide confirmación antes de excluirlas»).  
**Versión candidata**: **3.0.0** (MAJOR, porque sustituye la exigencia histórica incompatible de rechazo completo del archivo ante una sola fila inválida o no conciliada).

---

## 1. Motivo, fuentes y principios afectados

### Conflicto detectado
La sección **Restricciones y continuidad documental** de `.specify/memory/constitution.md` (v2.0.0, líneas 330–337) establece actualmente:

> - Inventario DEBE incluir registro manual e importación obligatoria .xlsx/.csv con vista previa, validación y mapeo al catálogo general sin duplicidades. La plantilla propuesta contiene nombre, concentración, presentación, precio referencial y stock físico; las columnas reales DEBEN validarse con farmacias, sin suponer uniformidad. **La importación DEBE ser atómica por archivo: una fila inválida o no conciliada impide guardar todas y exige un reporte de errores.** Al confirmar se DEBEN revalidar compromisos concurrentes sin guardar físico inferior al comprometido. movimientos_inventario DEBE conservar producto, farmacia, cantidades anterior y nueva, motivo, responsable y fecha.

Asimismo, la línea 484 (`AC04–AC05`) menciona «importación atómica».

### Razón del cambio
En la operación real con archivos exportados por farmacias (como catálogos de 1 000+ filas), exigir que una única fila con error de formato, un duplicado interno o un conflicto puntual de stock comprometido impida cargar los 999 productos restantes genera fricción operativa severa y contradice el flujo requerido en `specs/034-importacion-directa` (incremento `034b`).

### Alcance y compatibilidad
- **Principios conservados intactos**:
  - **I, XVII, XVIII** (SDD Spec Kit y aprobaciones humanas).
  - **VII y VIII** (PostgreSQL oficial, RLS multi-tenant por farmacia, cero `BYPASSRLS`, validación de permisos en base de datos).
  - **IX** (Invalidación de caché Redis tras `COMMIT` de importación).
  - **XIII y XX** (Pruebas reales de aislamiento, concurrencia y datos ficticios/privacidad).
- **Garantías de inventario conservadas**:
  - La vista previa sigue siendo de solo lectura (no muta inventario ni catálogo).
  - Ninguna fila inválida, duplicada, desactivada por administración o con conflicto de reservas (`stock_fisico < cantidad_comprometida`) modifica el inventario ni las reservas activas.
  - La exclusión de filas observadas nunca es silenciosa: se muestra fila por fila con su motivo y exige confirmación explícita antes de aplicar el lote válido.
  - El lote de filas válidas confirmadas se ejecuta de manera **atómica en una transacción PostgreSQL** (o se aplica todo el lote válido con sus movimientos e idempotencia, o se revierte todo sin escrituras parciales).
  - Las propuestas históricas de F02.2 se conservan como historial.

---

## 2. Texto vigente vs. texto propuesto para ratificación

### Texto vigente (`.specify/memory/constitution.md`, líneas 330–337)
> - Inventario DEBE incluir registro manual e importación obligatoria .xlsx/.csv con vista previa, validación y mapeo al catálogo general sin duplicidades. La plantilla propuesta contiene nombre, concentración, presentación, precio referencial y stock físico; las columnas reales DEBEN validarse con farmacias, sin suponer uniformidad. La importación DEBE ser atómica por archivo: una fila inválida o no conciliada impide guardar todas y exige un reporte de errores. Al confirmar se DEBEN revalidar compromisos concurrentes sin guardar físico inferior al comprometido. movimientos_inventario DEBE conservar producto, farmacia, cantidades anterior y nueva, motivo, responsable y fecha.

### Texto propuesto (sustituye la viñeta anterior al ratificarse v3.0.0)
> - Inventario DEBE incluir registro manual e importación obligatoria .xlsx/.csv con vista previa de solo lectura, detección asistida/validación de columnas (mínimo nombre, precio y stock) y mapeo o alta controlada al catálogo general sin duplicidades. Las columnas reales DEBEN validarse con farmacias, sin suponer uniformidad. La importación directa autorizada DEBE ejecutarse de forma atómica por lote de filas válidas confirmadas, con idempotencia frente a reintentos y límite controlado de productos nuevos por lote (hasta 1 000): las filas inválidas, repetidas, desactivadas por administración o con conflicto de reservas NO DEBEN impedir guardar el resto válido, pero DEBEN mostrarse como excluidas con motivo explícito y exigir confirmación humana previa antes de excluirse. Productos nuevos sin principio activo PUEDEN ingresar al inventario como «Por completar», pero NO DEBEN exponerse en la búsqueda pública hasta completarse. Al confirmar se DEBEN revalidar compromisos concurrentes sin guardar físico inferior al comprometido (dejando intacta cualquier fila en conflicto). movimientos_inventario DEBE conservar producto, farmacia, cantidades anterior y nueva, motivo, responsable y fecha, invalidando la caché de búsqueda tras el commit. La administración de plataforma DEBE poder auditar importaciones (sin acceder a precios ni existencias privadas de la farmacia) y desactivar productos erróneos de forma irreversible por reimportación.

### Ajuste menor en `AC04–AC05` (línea 484)
Sustituir «importación atómica» por «importación atómica por lote válido con exclusiones confirmadas».

### Registro en `Governance` (se agregaría al ratificarse)
> La versión 3.0.0 reemplaza la regla de rechazo completo por archivo ante filas inválidas o no conciliadas por la importación directa atómica por lote de filas válidas con exclusiones visibles y confirmadas, alta controlada en catálogo (hasta 1 000 nuevos por lote), estado «Por completar» oculto de búsqueda pública sin principio activo y supervisión/desactivación administrativa sin exposición de precios ni stock. Ratificada expresamente por Andre el [FECHA] sobre `specs/034-importacion-directa/propuesta-enmienda-constitution.md`.

---

## 3. Impacto sobre requisitos y decisiones históricas y transición

1. **Antecedentes históricos (F02, F02.1, F02.2, F02.5)**: No se reescriben ni eliminan specs ni migraciones aprobadas previas. El modo histórico de conciliación y sus propuestas existentes permanecen como historial auditable; los códigos de requisito históricos F021/F022 conservan su trazabilidad.
2. **Transición**:
   - **Etapa 1 (actual)**: Redacción de la propuesta sin modificar `.specify/memory/constitution.md`.
   - **Etapa 2 (tras aprobación expresa de Andre)**: Incorporar la enmienda v3.0.0 en `.specify/memory/constitution.md`, aplicar las migraciones SQL aprobadas en bases efímeras e implementar `034b`, cubriendo pruebas de exclusión confirmada, límite >1 000 nuevos, conflicto de reservas, reintento idempotente, RLS y desactivación administrativa como evidencia de compatibilidad.
