# Aceptación — Spec 020 (F02.2: Identidad del producto y propuestas de catálogo)

**Veredicto:** ACEPTO CON OBSERVACIONES — Andre, 2026-11-29, tras revisión en la copia 3001/5174 con las cuentas de dueño, revisor de catálogo (con segundo factor) y cliente. Observaciones O-1 y O-2 corregidas antes del merge.

## Observaciones registradas y resueltas antes del merge
- **O-1:** El atajo «Asignar forma a los "Sin forma"» y el botón «Aplicar a vacíos» en `ProposePending.jsx` se muestran solo cuando hay al menos una fila sin forma farmacéutica (`dd01afe`).
- **O-2:** Se añadió el texto explicativo claro en «Proponer los pendientes al catálogo» indicando que los productos aún no existen en FarmaFind y podrán reimportarse al aprobarse (`dd01afe`).
- **Hallazgo en E2E (`f081-experience.spec.js`):** Al convivir ofertas antiguas sin forma y nuevas con forma (`tableta`), el asistente entraba en bucle al elegir `Paracetamol 500 mg`. Aprobada y aplicada la Opción A + caso mixto («Ver todas», sin botón para «sin forma») + seguro contra bucles en `converse-assistant.ts` y `offer-groups.ts` (`4001a64`, `ab6c946`), con pruebas unitarias obligatorias (a, b, c, d, e: 152/152).
