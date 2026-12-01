# Tareas breves — Spec 033

- [x] T001 Revisar empaquetado y configuración existente de backend, notifications, Vite y scripts aprobados en specs 029–032.
- [x] T002 Crear Dockerfiles de producción multi-stage, no-root y sin devDependencies para API y notifications; construir frontend estático en etapa Node.
- [x] T003 Configurar base de API del frontend mediante build env y credenciales CORS cross-origin same-site.
- [x] T004 Crear Compose de producción con límites, healthchecks, persistencia, redes privadas y solo nginx publicado.
- [x] T005 Añadir nginx con rutas web/API/health y listener inicial de challenge/ensayo HTTP.
- [x] T006 Añadir ejemplo completo de entorno, ignorar `.env.production` y scripts para servidor/swap, certificado, migración, admin y backup.
- [x] T007 Escribir `docs/despliegue/GUIA_AWS.md` con pasos de Lightsail Ohio, Route 53, TLS, despliegue, prueba y retiro.
- [x] T008 Ejecutar build de imágenes y pruebas existentes directamente afectadas; registrar resultados.
- [x] T009 Ejecutar ensayo de arranque local aislado en puertos alternativos y limpiar solo recursos propios.
- [x] T010 Revisar secretos, actualizar `docs/seguimiento/ESTADO.md` y registrar evidencias/limitaciones reales.
