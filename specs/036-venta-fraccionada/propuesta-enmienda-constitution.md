# Propuesta de enmienda constitucional: Venta por envase, fracción y unidad

**Estado**: APROBADA por Andre el 2026-12-09 (`D-05 = A`), **aún NO aplicada** en `.specify/memory/constitution.md` (se aplicará en `T001` al autorizarse el inicio de la etapa `036b`).  
**Fecha**: 2026-12-09 (America/Lima).  
**Origen**: Alcance aprobado por Andre para `specs/036-venta-fraccionada` («Venta por envase, fracción y unidad»).  
**Versión candidata**: **3.2.0** (MINOR — ampliación normativa compatible; no retira ni contradice ningún principio de `v3.1.0`).

---

## 1. Motivo, fuentes y principios afectados

### Evaluación de compatibilidad con `v3.1.0`
Ningún principio central de `.specify/memory/constitution.md` (`v3.1.0`) entra en conflicto con la Spec 036:
- Se preservan intactos RLS multi-tenant, PostgreSQL como fuente oficial, Redis Cache-Aside, Unit of Work + Outbox, límites clínicos y fichas revisadas de FarmaIA (Spec 035), importación directa con exclusiones confirmadas y aislamiento administrativo (Spec 034), ausencia de pagos en línea y costo US\$0.
- Sin embargo, la Spec 036 establece reglas transversales permanentes sobre **Inventario, Búsqueda pública, Reservas y FarmaIA** que conviene dejar trazadas expresamente en **Restricciones y continuidad documental** (si Andre aprueba `D-05 = A`):
  1. Niveles de venta (`ENVASE` obligatorio; `FRACCIÓN` y `UNIDAD` opcionales) gobernados exclusivamente por `forma_farmaceutica`.
  2. Prohibición de calcular o inventar precios de venta (solo los que fija cada farmacia) junto con el cálculo separado de un «precio unitario de referencia» exclusivamente para ordenar y comparar, siempre marcado como referencia.
  3. Almacenamiento del stock físico y comprometido en la unidad base más pequeña conservando `disponible = físico - comprometido`, y reservas que comprometen/liberan unidades base según nivel y cantidad con precio inmutable del momento.
  4. Mínimo por unidad configurable por cada farmacia para tabletas y cápsulas (S/ 2.50 por defecto), impidiendo publicación/reserva por unidad debajo del mínimo sin bloquear el resto.

---

## 2. Texto propuesto para ratificación (solo si Andre aprueba `D-05 = A`)

### Precisión en `Restricciones y continuidad documental` (viñetas de Búsqueda, Stock/Reservas e Inventario)

Se propone añadir la siguiente viñeta compatible dentro de **Restricciones y continuidad documental** (sin alterar ni borrar ninguna viñeta histórica):

> - Cada farmacia PUEDE ofrecer hasta tres niveles de venta por producto según su `forma_farmaceutica`: `ENVASE` (obligatorio), `FRACCIÓN` (opcional en tabletas, cápsulas, supositorios y óvulos) y `UNIDAD` (opcional en tabletas, cápsulas, inyectables, sobres, parches, supositorios y óvulos); las formas líquidas, tópicas, spray, inhalador o sin forma definida SOLO admiten `ENVASE`. El sistema NUNCA DEBE calcular ni inventar un precio de venta: solo publica precios fijados expresamente por la farmacia, y calcula aparte un «precio unitario de referencia» únicamente para ordenar y comparar ofertas en búsqueda pública y en FarmaIA, siempre rotulado como referencial. En tabletas y cápsulas rige un mínimo por unidad configurable por farmacia (S/ 2.50 por defecto) bajo RLS; un precio unidad menor no se publica ni admite reservas por unidad, sin bloquear envase ni fracción. El stock físico y comprometido se almacena en la unidad más pequeña conservando `disponible = físico - comprometido`, sin stock negativo ni sobrescritura de compromisos; las reservas registran inmutablemente nivel, cantidad, unidades base y precio del momento, y la búsqueda pública expone únicamente opciones con stock suficiente sin revelar cantidades privadas.

### Registro en `Governance` (se agregaría al ratificarse `v3.2.0`)

> La versión 3.2.0 precisa de forma compatible las reglas de venta por envase, fracción y unidad (Spec 036): niveles permitidos y etiquetas derivadas de `forma_farmaceutica`, prohibición de calcular precios de venta frente al «precio unitario de referencia» para ordenar y comparar en búsqueda pública y FarmaIA, mínimo por unidad editable por farmacia en tabletas y cápsulas (S/ 2.50 por defecto), almacenamiento de stock en unidades base y reservas por nivel con precio inmutable del momento, conservando intactos RLS, aislamiento administrativo, límites clínicos de FarmaIA (v3.1.0), importación directa (v3.0.0) y costo US\$0. Ratificada expresamente por Andre el [FECHA] sobre `specs/036-venta-fraccionada/propuesta-enmienda-constitution.md`.

---

## 3. Transición y evidencias de compatibilidad

1. **Etapa `036a` (actual)**: Documento de propuesta sin modificar `.specify/memory/constitution.md`.
2. **Etapas `036b` y `036c` (solo tras aprobación de Andre)**: Si `D-05 = A`, incorporar `v3.2.0` en `.specify/memory/constitution.md`; demostrar compatibilidad mediante ensayo de migración de datos en base efímera sobre copia de producción (`0` diferencias), pruebas de concurrencia multinivel (`0` sobreasignación), matriz RLS y regresión completa de Spec 034 y Spec 035.
