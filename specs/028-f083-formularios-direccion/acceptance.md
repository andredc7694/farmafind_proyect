# Aceptación 028 — F08.3 · Formularios de dirección y confirmaciones

**Decisión: ACEPTO.**

> «ACEPTO — Andre, 2026-11-28, tras revisión visual en la copia 3001/5174 con las cuentas de dueño, cliente y revisor».

## Resumen de lo aceptado
- **Mi farmacia:** dirección y provincia precargadas desde el perfil privado (D-01 = B), aviso «Tu propuesta está en revisión» con «Ver lo enviado» y «Corregir la propuesta» (D-02 = A), y mapa más grande centrado con zoom de calle (`zoom 16`).
- **Registrar mi farmacia:** tarjeta, campos en columna, textos de ayuda, listas de departamentos (25), provincias de Ayacucho (11) y distritos de Huamanga (16 importados de F03.1 sin duplicar), conservación/normalización de solicitudes existentes (D-05 = A) y estados explicados en lenguaje sencillo.
- **Mi perfil:** botón «✓ Guardado» («✓ Enviado» en Correo, D-03 = A) desactivado hasta volver a editar, aviso visible con lo que cambió, desaparición automática a los 6 segundos (D-04 = A) y errores persistentes.
- **Pruebas:** `npm run check`, build frontend, `verify:contracts`, `vitest run frontend/tests` (329/329), E2E heredados `f011-identity` (6/6), `f081-experience` (8/8) y `a11y` (4/4, 0 violaciones). Detalle en [evidence.md](./evidence.md).
