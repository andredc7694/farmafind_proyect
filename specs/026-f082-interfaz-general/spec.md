# Spec 026 — F08.2 · Interfaz general (Bloque A de correcciones)

**Rama:** `feat/f082-interfaz-general` (desde `main` `d880c39`) · **Fecha:** 2026-11-28 · **Estado:** borrador, espera aprobación de Andre.
**Tipo:** enmienda de interfaz de F08.1 (`specs/016`), F02.5 (`specs/012`, pantalla del revisor), F01.1 (`specs/014`, perfil y segundo factor) y F07.1 (`specs/021`, página `/mi-perfil`).
**Alcance:** **solo frontend.** No se toca SQL, migraciones, RLS, backend ni contratos OpenAPI. El servidor sigue autorizando todo; la interfaz no es un control de seguridad.

## Contexto
Varias pantallas (Revisar solicitudes, Registrar mi farmacia, Mi farmacia, `/mi-perfil`) usan las clases `page-stack` y `card`, que no tienen estilos en `frontend/src/style.css`: el contenido sale pegado al borde, a todo lo ancho y con los campos en fila. Además el perfil está duplicado, el selector de tema está metido en formularios y menús, y algunas secciones aparecen a cuentas que no las usan.

## Historias de usuario

### US1 — Pantallas ordenadas (estilos base) · P1
Como cualquier usuario, quiero que las páginas se vean como tarjetas centradas y los formularios en columna, en claro, oscuro y celular.
- **F082-FR-001** `main.page-stack` se muestra como la tarjeta de `.bootstrap`: ancho máximo centrado, márgenes, fondo de superficie, borde, sombra y bordes redondeados. Un `page-stack` dentro de otro no repite márgenes ni marco.
- **F082-FR-002** `.card` es una tarjeta interna (superficie, borde, radio, relleno) separada de las demás.
- **F082-FR-003** Dentro de `page-stack`, los formularios van en columna con la etiqueta encima del campo; campos, listas desplegables y botones con el mismo aspecto que en `.bootstrap` (mínimo 44 px de alto).
- **F082-FR-004** Las casillas (checkbox) quedan a la izquierda de su texto, en la misma línea, en todas las pantallas afectadas.
- **F082-FR-005** Todo usa las variables de color existentes, así que funciona en tema claro y oscuro; en pantallas de ≤ 700 px los márgenes se reducen y nada se sale de la pantalla.
- **F082-FR-006** Ninguna otra pantalla empeora (Revisar ubicaciones, Panel de farmacia, búsqueda, inventario, reservas, identidad).
- Cubre el pendiente del 2026-11-26 «márgenes de Revisar solicitudes y Mi perfil».

### US2 — Revisar solicitudes más clara · P1
Como revisor de la plataforma, quiero ver las solicitudes como tarjetas, filtrarlas y entender qué hace cada botón.
- **F082-FR-007** Cada solicitud es una tarjeta que se ve clicable (botón accesible), con nombre comercial y el estado como etiqueta de color con texto (no solo color).
- **F082-FR-008** Filtros por estado: Todas, Pendientes, En revisión, Corrección pedida, Aprobadas, Rechazadas, Canceladas. Usan el parámetro `estado` que **ya existe** en `GET /platform/pharmacy-applications` (sin cambio de contrato).
- **F082-FR-009** Al abrir una solicitud, el detalle aparece de forma visible (panel junto a la lista en computadora; arriba de la lista en celular) y recibe el foco; muestra todos los datos que ya devuelve la API: nombre comercial, estado, representante, contacto, RUC (si hay), dirección, distrito, provincia, departamento y documentos adjuntos (tipo y tamaño; sin descargarlos, como hoy). Un botón «Cerrar» vuelve a la lista.
- **F082-FR-010** Leyenda corta y sencilla de estados:
  - **Pendiente:** el dueño la envió y nadie la ha tomado todavía.
  - **En revisión:** un revisor la tomó y ya puede decidir.
  - **Corrección pedida:** se devolvió al dueño para que corrija; al reenviarla vuelve a Pendiente.
  - **Aprobada:** se creó la farmacia y el dueño ya puede entrar a su panel. Es final.
  - **Rechazada:** no se aprobó; no admite más decisiones. Es final.
  - **Cancelada:** el dueño la retiró. Es final.
- **F082-FR-011** Botones en lenguaje normal, con una línea que dice qué hace cada uno (mismas acciones y reglas que hoy):
  - Pendiente → **«Tomar para revisar»** (`INICIAR_REVISION`): pasa a En revisión.
  - En revisión → **«Aprobar»** (`APROBAR`): crea la farmacia y da acceso al dueño. **«Rechazar»** (`RECHAZAR`): cierra la solicitud. **«Pedir corrección»** (`OBSERVAR`): la devuelve al dueño con tu motivo.
  - El motivo sigue siendo obligatorio (8 a 500 caracteres) y se explica que el dueño lo verá.
- **F082-FR-012** El mensaje «Decisión registrada…» se muestra como éxito (verde, `role="status"`); los errores siguen como alerta.
- **F082-FR-013** Accesible: navegable con teclado, etiquetas de los filtros con estado presionado (`aria-pressed`), contraste suficiente en claro y oscuro, foco visible.

### US3 — Mostrar solo lo que corresponde a cada cuenta · P1
- **F082-FR-014** «Selecciona tu farmacia» se oculta cuando la cuenta no tiene ninguna farmacia (cliente normal, revisor). Aparece sola cuando ya tiene al menos una: al aceptar una invitación (ya se recarga) y al volver a la pestaña después de que aprueben su farmacia (se vuelve a pedir la lista al recuperar el foco). En Inventario y Ubicación, sin farmacias, se muestra un aviso corto en lugar de la sección vacía.
- **F082-FR-015** «Segundo factor (administradores de la plataforma)» solo se muestra a las cuentas que la web reconoce como revisoras de la plataforma (las mismas comprobaciones que ya usan los enlaces «Revisar solicitudes» y «Revisar ubicaciones»). La verificación del código al iniciar sesión (`MFA_PENDIENTE`) no cambia y sigue apareciendo a quien el servidor se la exija.
- **F082-FR-016** No cambia ninguna autorización: el servidor sigue validando cada operación.

**¿A quién corresponde el segundo factor?** F01.1 (FR-012, T037–T043) lo define para el «administrador general». En la base de datos (`f01/015_mfa.sql`) se aplica a **toda cuenta con un rol de plataforma activo** (`platform_role_assignment`): `begin_mfa_enrollment` devuelve FORBIDDEN y audita `ELEVATION_DENIED` a cualquier otra cuenta. Los revisores de F02.5 tienen el rol `ADMINISTRADOR_PLATAFORMA` (`f025/003_rls.sql`), así que les corresponde. A clientes, dueños y trabajadores no.

### US4 — Un solo «Mi perfil» para todos · P1
- **F082-FR-017** Una sola experiencia en `/mi-perfil`, para administrador, cliente, dueño y trabajador, ordenada en tarjetas: **Datos personales**, **Correo**, **Contraseña**, **Mis sesiones** y **Avisos**.
- **F082-FR-018** En `/identity` se quita el desplegable «Mi perfil y seguridad» y se pone un enlace «Mi perfil».
- **F082-FR-019** Las casillas de Avisos quedan alineadas con su texto.
- **F082-FR-020** El campo de avatar se conserva tal cual, sin cambios (fuera de alcance; otro bloque con su spec).

### US5 — Tema como ícono en la cabecera · P2
- **F082-FR-021** Se quita el selector de tema del formulario de Mi perfil y del menú «Mi cuenta».
- **F082-FR-022** Un botón pequeño con ícono (sol = claro, luna = oscuro, pantalla = según el dispositivo) en la esquina de la cabecera, con etiqueta accesible («Tema: …»), usable con teclado; abre una lista corta con las tres opciones; Escape la cierra y devuelve el foco.
- **F082-FR-023** Mantiene las tres opciones y se guarda en el perfil cuando hay sesión (misma lógica de `theme.js`: `chooseTheme`, `syncThemeFromProfile`); sin sesión, solo en el navegador.
- **F082-FR-024** Guardar Mi perfil ya no envía el campo `theme` (el servidor acepta cambios parciales), así que no se pierde ni cambia el tema guardado.

## Fuera de alcance
- Todo lo del avatar. SQL, migraciones, RLS, backend, contratos. Cambiar estados o reglas de las solicitudes. Spec 020. La DEMO (3000/5173).

## Criterios de éxito
- **SC-001** Las cuatro pantallas con `page-stack` se ven centradas y en tarjeta en 1280 px y 390 px, en claro y oscuro (capturas en la copia 3001/5174).
- **SC-002** Un cliente y un revisor sin farmacias no ven «Selecciona tu farmacia»; un dueño sí. Un cliente y un dueño no ven «Segundo factor»; un revisor sí.
- **SC-003** Cambiar el tema desde la cabecera y después guardar Mi perfil deja el tema elegido (prueba automática).
- **SC-004** axe sin violaciones graves en las pantallas tocadas; `npm run check`, pruebas del frontend y E2E afectados en verde.

## Decisiones aprobadas por Andre (2026-11-28, commit base `3f9f314`)
- **D-01 = A.** El alta del segundo factor solo se muestra a revisores **de la plataforma** (`canReview` de solicitudes o `canReview` de ubicaciones de plataforma). Un trabajador con el permiso delegado `GEO_LOCATION_REVIEW` no lo ve.
- **D-02 = A.** El ícono abre una lista pequeña con las tres opciones; se cierra con Escape o con un clic fuera y se usa con el teclado.
- **D-03 = B.** El alta del segundo factor pasa a `/mi-perfil` como sexta tarjeta **«Seguridad»**, solo para revisores de la plataforma; en `/identity` ya no aparece. (Sustituye en FR-015 «se muestra en /identity».)
- **Condiciones:** solo se oculta la **activación**; la verificación al iniciar sesión (`MfaEnroll mode="verify"` cuando la sesión es `MFA_PENDIENTE`) sigue apareciendo siempre a quien el servidor se la pida. Pruebas obligatorias: (1) verificación visible para cualquier cuenta con `MFA_PENDIENTE`; (2) trabajador con `GEO_LOCATION_REVIEW` sin tarjeta «Seguridad»; (3) con tema OSCURO, guardar el nombre en Mi perfil deja el tema en OSCURO. El avatar no se toca.

## Decisiones abiertas originales (recomendación: A)
- **D-01 Segundo factor:** A) mostrarlo a quien la web ya reconoce como revisor (sin backend). Límite: una cuenta con rol de plataforma pero sin ninguna capacidad de revisión no vería el alta (hoy no tiene pantallas en la web). B) que el servidor diga en la sesión si exige segundo factor → **requiere backend y contrato; fuera de este bloque**.
- **D-02 Ícono de tema:** A) botón que abre una lista de tres opciones. B) botón que rota entre las tres con cada clic.
- **D-03 Lugar del alta del segundo factor:** A) se queda en `/identity` (solo revisores). B) se mueve a `/mi-perfil` como sexta tarjeta solo para revisores.
