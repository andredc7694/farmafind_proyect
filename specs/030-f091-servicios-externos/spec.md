# Especificación: F09.1 — Conexión con servicios reales (Correo SES, Mapas y Gemini)

**Rama:** `feat/f091-servicios-externos` | **Fecha:** 2026-11-30 | **Spec:** `030` (Paso 5 del plan hacia el despliegue)
**Estado:** Borrador para revisión y aprobación de Andre. **Sin implementación todavía; costo actual US\$0; cero claves reales en el repositorio.**

---

## 1. Objetivo en lenguaje sencillo

Preparar el código de FarmaFind para conectarse de forma segura y controlada a tres servicios externos reales cuando llegue el despliegue, manteniendo siempre un respaldo simulado gratuito (US\$0) para TEST y DEMO:

1. **Correo real con Amazon SES (modo sandbox)** para verificación de correo, recuperación de clave, invitaciones de personal y avisos de reserva/farmacia; con respaldo en el buzón simulado actual (`FileMailboxSimulator` / entrega local).
2. **Mapas y direcciones configurables** por variable de entorno, con **Huamanga (Ayacucho)** como ciudad y centro por defecto; con respaldo simulado sin llamadas externas.
3. **Inteligencia artificial con Gemini** para el asistente de F06; con respaldo en el asistente simulado determinista (`MockConversationProvider`).

---

## 2. Reglas transversales obligatorias (los tres servicios)

- **F091-FR-001 (Interruptor por variable de entorno):** Cada servicio tiene su propio interruptor (`FARMAFIND_MAIL_PROVIDER`, `FARMAFIND_MAPS_PROVIDER`, `FARMAFIND_AI_PROVIDER`). Por defecto y en TEST/DEMO todos arrancan apagados (`mock`), con costo **US\$0**.
- **F091-FR-002 (Cuota diaria compartida entre instancias):** Cada servicio aplica un límite diario de llamadas y/o tokens/gasto estimado almacenado en un almacén compartido (**Redis** o PostgreSQL según `D-04`, nunca en memoria local del proceso), de modo que el tope se respete incluso con varias instancias de la API en paralelo. Si el almacén de cuotas no responde, el guardia falla cerrado hacia modo simulado (nunca gasta sin poder contar).
- **F091-FR-003 (Tiempo de espera y caída automática al modo simulado):** Toda llamada externa tiene timeout explícito acotado (correo `<= 5 s`, mapas `<= 4 s`, Gemini `<= 5 s`). Ante timeout, error 429/5xx, fallo de red o cuota diaria agotada, el adaptador cae automáticamente al modo simulado sin romper la operación del usuario ni revertir transacciones de base de datos.
- **F091-FR-004 (Secretos únicamente por variables de entorno):** Claves, tokens y credenciales (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `FARMAFIND_SES_FROM`, `FARMAFIND_MAPS_API_KEY`, `GEMINI_API_KEY`) se leen solo desde variables de entorno en tiempo de ejecución, jamás se escriben en el repositorio ni en logs, errores HTTP o respuestas al cliente. En esta etapa no se configuran ni prueban claves reales.
- **F091-FR-005 (Privacidad y minimización):** Ningún servicio externo recibe contraseñas, sesiones, datos clínicos privados ni correos/teléfonos innecesarios. En Gemini se bloquea cualquier consulta con correos o teléfonos antes de salir a internet. En mapas no se registran direcciones ni coordenadas consultadas.

---

## 3. Requisitos funcionales por servicio

### 3.1 Correo electrónico (Amazon SES sandbox + respaldo simulado)
- **F091-FR-006:** Ampliar el puerto de mensajería de cuenta (`AccountMessageDelivery`) para cubrir `VERIFICAR_CORREO`, `RESTABLECER_CLAVE`, `CAMBIO_CORREO` e `INVITACION_PERSONAL`, y conectar el servicio independiente de notificaciones (`notifications/`) para avisos de reserva (`RESERVA_CREADA`, `RESERVA_CONFIRMADA`, `RESERVA_CANCELADA`, `RESERVA_EXPIRADA`) y estado de farmacia (`FARMACIA_SUSPENDIDA`, `FARMACIA_REACTIVADA`).
- **F091-FR-007:** El adaptador `SesEmailDelivery` envía vía Amazon SES (modo sandbox, región y remitente verificados por variable de entorno), valida la cuota diaria compartida antes de enviar y se ejecuta siempre **después del `COMMIT`** (nunca revierte identidad ni reservas). Si SES falla o se alcanza el límite diario, cae al buzón simulado (`FileMailboxSimulator` en local o registro de contingencia sin secreto en producción).
- **F091-FR-008:** Los códigos de verificación, recuperación o invitación nunca se imprimen en logs ni en métricas de error.

### 3.2 Mapas y direcciones (proveedor configurable, Huamanga por defecto + respaldo simulado)
- **F091-FR-009:** Hacer configurable por variables de entorno tanto el geocodificador del backend (`FARMAFIND_MAPS_PROVIDER=mock|osm|locationiq|mapbox|google`, timeout, cuota diaria compartida y caché compartida de 24 h) como la fuente de mosaicos del mapa en el frontend (`VITE_MAP_PROVIDER`, `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION`, manteniendo el consentimiento previo al clic del visitante).
- **F091-FR-010:** Establecer **Huamanga (Ayacucho)** (`ciudad = "huamanga"`, centro `-13.1631, -74.2236`) como ciudad y centro por defecto en la configuración de mapas y sugerencias de dirección, conservando la validación `insidePeru` y el recuadro de búsqueda local.
- **F091-FR-011:** En modo `mock` o ante caída/cuota agotada del proveedor real, responder con el adaptador simulado determinista (calles y puntos de referencia de Huamanga sin tráfico externo) y nunca bloquear el guardado manual de la dirección.

### 3.3 Asistente IA con Gemini (F06 + respaldo simulado)
- **F091-FR-012:** Reemplazar los contadores en memoria de `GeminiConversationProvider` (`this.calls`, `this.totalTokens`) por el limitador diario compartido (`DailyQuotaGuard`) para llamadas y tokens diarios, y habilitar su selección controlada vía `FARMAFIND_AI_PROVIDER=mock|gemini` (apagado = `MockConversationProvider`).
- **F091-FR-013 (Regla estricta de F06.1):** Gemini **solo** clasifica intención y formula respuestas estrictamente sobre datos públicos devueltos por las herramientas internas de FarmaFind (precios referenciales, farmacias activas, disponibilidad referencial, presentaciones y horarios verificados). **Nunca** emite consejos médicos, diagnósticos, dosis ni sustituciones terapéuticas; las consultas clínicas se rechazan localmente antes de llamar a Gemini.
- **F091-FR-014:** Mantener `FallbackConversationProvider`: cualquier timeout, error HTTP, respuesta malformada o cuota diaria agotada devuelve respuesta del `MockConversationProvider` sin exponer errores del proveedor ni claves.

---

## 4. Criterios de éxito verificables (con costo US\$0)

- **F091-SC-001:** Con todos los interruptores en valor por defecto (`mock`), la aplicación, las pruebas unitarias y la DEMO operan con **0 llamadas externas** y **US\$0**.
- **F091-SC-002:** Dos instancias independientes del limitador diario conectadas al mismo Redis comparten exactamente el mismo contador: si el límite es `N`, entre ambas instancias solo pasan `N` llamadas y la `N+1` cae automáticamente a simulado.
- **F091-SC-003:** Ante timeout simulado, HTTP 429/500 o fallo de Redis, los tres servicios (SES, Mapas y Gemini) caen automáticamente al modo simulado sin error 500 al usuario y sin filtrar claves ni códigos en logs.
- **F091-SC-004:** Las pruebas automatizadas validan la regla de F06.1 (rechazo previo de síntomas/dosis/datos personales antes de invocar Gemini) y Huamanga como centro por defecto.

---

## 5. Decisiones pendientes de Andre

| ID | Tema | Opciones | Recomendación |
|---|---|---|---|
| **D-01** | **Regla de F06.1 (alcance de Gemini)** | **A:** La IA solo informa datos públicos de FarmaFind (precios, farmacias, disponibilidad, presentaciones, horarios) y nunca da consejos médicos ni dosis (bloqueo local previo a Gemini).<br>**B:** Permitir también información clínica desde fuentes revisadas (requiere licencia y revisor farmacéutico pendiente en F06.1). | **Opción A** |
| **D-02** | **Proveedor de mapas/geocodificación y costo** | **A:** OpenStreetMap + Nominatim con caché de 24 h y cuota compartida (**US\$0/mes**, sin tarjeta; adaptador listo para cambiar por variable de entorno).<br>**B:** LocationIQ / Mapbox (capa gratuita 5 000 req/día en LocationIQ o 50 000 cargas/mes en Mapbox; US\$0 inicial, requiere cuenta/tarjeta).<br>**C:** Google Maps Platform (crédito US\$200/mes, requiere facturación activa y mayor riesgo de sobrecosto). | **Opción A** |
| **D-03** | **Límites diarios por servicio** | **A:** SES sandbox `200` correos/día (tope oficial sandbox, US\$0); Mapas `500` consultas/día; Gemini `250` llamadas/día y `100 000` tokens/día (~US\$0 en capa gratuita / < US\$0,05/día). Al tope cae a simulado.<br>**B:** Tope piloto más bajo (`50` correos, `100` mapas, `100` llamadas Gemini/día).<br>**C:** Tope alto (`1 000` correos, `2 000` mapas, `1 000` llamadas Gemini/día; requiere salir de sandbox SES y presupuesto en paso 8). | **Opción A** |
| **D-04** | **Almacén compartido de contadores diarios (multi-instancia)** | **A:** **Redis** (`INCR`/`INCRBY` atómico con vencimiento al final del día UTC; ya está en la arquitectura, < 2 ms; si Redis falla cae a simulado).<br>**B:** **PostgreSQL** (tabla de cuotas diarias; sobrevive reinicio de Redis pero añade escrituras a la BD principal). | **Opción A** |
