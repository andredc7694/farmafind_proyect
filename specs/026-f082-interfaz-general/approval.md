# Aprobaciones 026 — F08.2 · Interfaz general

## 2026-11-28 · Pedido de Andre
Bloque A de correcciones de interfaz, **solo frontend** (sin SQL, migraciones, RLS, backend ni contratos; si algo lo exige, detenerse y avisar). Rama `feat/f082-interfaz-general`, spec 026. Probar solo en la copia 3001/5174 con `scripts/copy/start-copy.mjs`, nunca en la DEMO. Nada del avatar. US$0, sin force push.
Contenido: estilos base de `page-stack` y `card`; Revisar solicitudes (tarjetas, filtros, detalle visible, leyenda, botones en lenguaje normal, éxito en verde); ocultar «Selecciona tu farmacia» sin farmacias y «Segundo factor» a quien no corresponde; un solo «Mi perfil» en `/mi-perfil` en tarjetas; tema como ícono en la cabecera.
Paso 1: spec, plan y tasks, commit y parar. Paso 2 solo tras su aprobación.

## 2026-11-28 · Spec, plan y tasks aprobados
- Andre: «Apruebo spec, plan y tasks de 026-f082-interfaz-general (commit 3f9f314)» con D-01 = A, D-02 = A (cierre con Escape o clic fuera, teclado) y **D-03 = B** (alta del segundo factor como sexta tarjeta «Seguridad» en `/mi-perfil`, solo revisores de la plataforma; fuera de `/identity`).
- Condiciones: la verificación del código al iniciar sesión sigue siempre visible para quien el servidor la exija (con prueba); «revisor» = revisor de la plataforma, un trabajador con `GEO_LOCATION_REVIEW` delegado no ve el segundo factor (con prueba); guardar Mi perfil con tema OSCURO lo deja en OSCURO (con prueba); el avatar no se toca.
- Autoriza el Paso 2: implementar, `npm run check`, pruebas del frontend y suites afectadas, commit y push de la rama (sin PR), copia 3001/5174 con datos ficticios. No tocar la DEMO.

## 2026-11-28 · Aceptación (T022)
- «Aceptado por Andre el 2026-11-28 tras revisión visual en la copia 3001/5174 con las cuentas cliente, dueño, trabajador y revisor».
- Autoriza cerrar el bloque: E2E heredados, PR, merge con merge commit (si MERGEABLE, CLEAN, CI en verde y sin secretos) y limpieza de la copia.
