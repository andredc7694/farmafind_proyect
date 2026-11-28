# Spec 028 — F08.3 · Formularios de dirección y confirmaciones (Bloque B)

**Rama:** `feat/f083-formularios-direccion` (desde `main` `e49d8b9`) · **Fecha:** 2026-11-28 · **Estado:** **APROBADA por Andre el 2026-11-28** (spec, plan y tasks del commit `3220490`; D-01 B, D-02 A, D-03 A, D-04 A, D-05 A). Detalle en `approval.md`.
**Pedido de origen:** Andre, 2026-11-28, «Bloque B. Es SOLO FRONTEND: sin SQL, migraciones, backend nuevo ni cambios de contrato».
**Alcance:** solo pantallas (React). No cambia la base de datos, la API, los contratos, la RLS ni los permisos. El servidor sigue validando y autorizando todo; la interfaz no es un control de seguridad.

## Historias de usuario

### H1 — Dirección precargada en «Mi farmacia» (prioridad P1)
Como dueño, al proponer la dirección y ubicación quiero que la ciudad y la dirección ya vengan escritas con los datos de mi «Perfil privado de la farmacia», para no volver a escribirlas.
- **Dado** que el perfil muestra «Av. Los Incas 719, JESUS NAZARENO, HUAMANGA», **cuando** abro «Proponer dirección y ubicación», **entonces** «Dirección pública» trae «Av. Los Incas 719» y «Ciudad o distrito» trae la ciudad elegida en D-01; puedo cambiar ambos.
- **Dado** que la precarga ocurrió, **entonces** no se envió nada: la propuesta solo sale al pulsar «Enviar propuesta» y sigue pasando por revisión.
- **Dado** que mi cuenta no puede leer el perfil privado (o falla la lectura), **entonces** el formulario aparece vacío, como hoy, sin mensaje de error nuevo.

### H2 — Aviso claro después de enviar la propuesta (P1)
Como dueño, después de enviar quiero ver solo un aviso «Tu propuesta está en revisión» y poder revisar lo que envié.
- **Dado** que envío la propuesta y el servidor la acepta, **entonces** el formulario se oculta y queda un aviso visible «Tu propuesta está en revisión» con la opción «Ver lo enviado» (dirección, ciudad y punto).
- **Dado** que ya hay una propuesta en revisión cuando entro a la página, **entonces** se aplica D-02.
- **Dado** que el envío falla, **entonces** el formulario sigue visible con lo escrito y el mensaje de error de hoy.

### H3 — Mapa más grande y centrado (P1)
Como dueño, quiero que el mapa para elegir el punto sea más grande y se abra centrado en mi ciudad o en la dirección encontrada, con zoom de calle.
- **Dado** que la ciudad está en la lista interna (o la búsqueda encontró la dirección), **cuando** abro el mapa, **entonces** se centra allí con zoom de calle (16–17), no en todo el Perú.
- **Dado** que la ciudad no está en la lista, **entonces** el mapa se abre como hoy y el dueño puede buscar o marcar el punto.
- El mapa es claramente más alto que hoy en escritorio y ocupa el ancho en celular sin desbordar.

### H4 — «Registrar mi farmacia» más fácil (P2)
Como persona que solicita, quiero un formulario ordenado y listas para departamento, provincia y distrito.
- Formulario en una tarjeta, campos uno debajo de otro, cada uno con un texto de ayuda corto.
- **Departamento:** lista con los 24 departamentos y el Callao.
- **Provincia:** si el departamento es Ayacucho, lista con sus 11 provincias; si no, texto libre.
- **Distrito:** si la provincia es Huamanga, lista con sus 16 distritos (la misma lista del mapa de búsqueda F03.1, sin copiarla); si no, texto libre.
- **Dado** una solicitud guardada con valores que no están en la lista (por ejemplo, «HUAMANGA» en mayúsculas o un distrito escrito a mano), **cuando** la abro para editar, **entonces** veo mis datos completos y puedo guardarla sin perder nada (ver D-05).
- «Mis solicitudes» muestra cada estado con una frase sencilla (por ejemplo, «Observada: FarmaFind te pidió corregir algo; edítala y vuelve a enviarla»).

### H5 — Confirmación de guardado visible en «Mi perfil» (P2)
Como usuario, quiero notar claramente que mis cambios se guardaron.
- En las tarjetas Datos personales, Correo, Contraseña y Avisos: al guardar bien, el botón cambia a «✓ Guardado» (texto de D-03) y queda desactivado hasta que edite algo de nuevo.
- Aparece un aviso visible que dice qué cambió (por ejemplo, «Tu nombre se actualizó», «Tu teléfono se actualizó», «Tus avisos se actualizaron», «Tu contraseña se cambió»).
- El aviso desaparece solo a los pocos segundos (D-04) y los lectores de pantalla lo anuncian.
- Si falla, el mensaje de error se queda visible (no desaparece solo) y el botón sigue activo.

## Requisitos funcionales
- **F083-FR-001** Precargar «Dirección pública» y «Ciudad o distrito» con los datos del perfil privado que ya se leen hoy; solo si los campos están vacíos y nunca encima de lo que el dueño escribió.
- **F083-FR-002** Los campos precargados se pueden editar; precargar no envía nada ni cambia lo publicado.
- **F083-FR-003** Sin permiso de lectura del perfil o con error, el formulario queda vacío como hoy.
- **F083-FR-004** Tras un envío aceptado, ocultar el formulario y mostrar el aviso «Tu propuesta está en revisión» con «Ver lo enviado».
- **F083-FR-005** «Ver lo enviado» muestra dirección, ciudad y punto de la propuesta pendiente usando los datos que el estado ya devuelve.
- **F083-FR-006** El mapa de elección se abre centrado en la ciudad encontrada o en la dirección buscada, con zoom de calle; se corrige la causa de que hoy se vea todo el Perú.
- **F083-FR-007** El mapa de elección es más grande (escritorio y celular), sin desbordar la pantalla.
- **F083-FR-008** «Registrar mi farmacia»: tarjeta, campos en columna, textos de ayuda, botones claros.
- **F083-FR-009** Lista de departamentos (24 + Callao) y de provincias de Ayacucho (11) escritas en el frontend.
- **F083-FR-010** Distritos de Huamanga: reutilizar `HUAMANGA_DISTRICTS` de `frontend/src/search/search-places.js` (sin copiarla).
- **F083-FR-011** Provincia y distrito pasan a texto libre fuera de Ayacucho / Huamanga.
- **F083-FR-012** Valores guardados fuera de la lista se muestran y se conservan al editar (D-05).
- **F083-FR-013** Lo enviado cumple la validación actual del servidor: los 7 campos obligatorios, texto recortado de 1 a 100 caracteres en departamento, provincia y distrito (240 en dirección; 160 en nombre, contacto y representante).
- **F083-FR-014** «Mis solicitudes» explica cada estado (BORRADOR, PENDIENTE, EN_REVISION, OBSERVADA, APROBADA, RECHAZADA, CANCELADA) en lenguaje sencillo.
- **F083-FR-015** «Mi perfil»: botón «✓ Guardado» desactivado hasta la siguiente edición, en las cuatro tarjetas.
- **F083-FR-016** «Mi perfil»: aviso visible que nombra lo que cambió.
- **F083-FR-017** El aviso de éxito se oculta solo a los pocos segundos; queda en una zona anunciada a lectores de pantalla. Los errores no se ocultan solos.
- **F083-FR-018** Todo se ve bien en tema claro, tema oscuro y celular (360 px), usando `page-stack` y `card`.

## Criterios de éxito
- **SC-001** Con el perfil «Av. Los Incas 719, JESUS NAZARENO, HUAMANGA», el formulario abre con los dos campos llenos y 0 propuestas nuevas en el servidor hasta pulsar «Enviar».
- **SC-002** Tras enviar, el formulario no se ve y el aviso «Tu propuesta está en revisión» sí, en el 100 % de los envíos aceptados.
- **SC-003** Con una ciudad de la lista, el mapa abre con zoom 16 o más centrado a menos de 1 km de su centro.
- **SC-004** Una solicitud de Ayacucho / Huamanga se completa eligiendo de listas, sin escribir departamento, provincia ni distrito.
- **SC-005** Las solicitudes existentes con valores fuera de lista se abren y se guardan con sus datos intactos (salvo lo indicado en D-05).
- **SC-006** En las cuatro tarjetas de «Mi perfil», tras guardar se ven el botón «✓ Guardado» y el aviso, y el aviso desaparece solo en el tiempo de D-04.
- **SC-007** Revisión visual en la copia 3001/5174: claro, oscuro y 360 px sin desbordes ni textos ilegibles.

## Casos borde
- El perfil trae distrito o provincia que no están en la lista interna: se precarga igual; el mapa no se centra y se ve el aviso de distancia de hoy.
- El dueño hace clic en el mapa: la búsqueda inversa de hoy puede reemplazar la dirección precargada (comportamiento actual, se mantiene).
- Cambiar el departamento desde Ayacucho a otro: la provincia y el distrito elegidos de la lista se vacían para no enviar una combinación incoherente; los textos escritos a mano se conservan.
- Guardar en «Mi perfil» sin cambiar nada: el botón ya está desactivado.
- Cambio de clave: los campos se vacían (como hoy); el botón vuelve a activarse al escribir.

## Fuera de alcance
- Cualquier cambio de base de datos, API, contrato, RLS o permisos.
- Listas de provincias o distritos de otros departamentos (texto libre).
- Cambiar la revisión de propuestas (F07.2) o de solicitudes (F02.5).
- La tarjeta «Mis sesiones» de «Mi perfil» (no se pidió).

## Supuestos
- El perfil privado ya devuelve `direccion`, `distrito` y `provincia` (contrato F02.5 actual).
- El estado de la ubicación ya devuelve la propuesta pendiente con `direccion`, `ciudad`, `latitud` y `longitud` (contrato F07.1 actual).
- La fuente y la referencia de la propuesta no vuelven en el estado; «Ver lo enviado» las muestra solo en la misma visita.

## Decisiones abiertas (para Andre)
- **D-01** Qué va en «Ciudad o distrito» al precargar. Recomendación **A: el distrito** (centra mejor el mapa).
- **D-02** Qué pasa al entrar con una propuesta ya en revisión. Recomendación **A: mismo aviso y botón «Corregir la propuesta»**.
- **D-03** Texto del botón de éxito en la tarjeta Correo (allí no se guarda, se pide un código). Recomendación **A: «✓ Enviado»** en Correo y «✓ Guardado» en las demás.
- **D-04** Cuánto dura el aviso visible. Recomendación **A: 6 segundos**.
- **D-05** Qué hacer con valores guardados que coinciden con la lista salvo mayúsculas o tildes («HUAMANGA»). Recomendación **A: mostrarlos elegidos y guardarlos con la escritura de la lista («Huamanga») solo si la persona guarda**.
