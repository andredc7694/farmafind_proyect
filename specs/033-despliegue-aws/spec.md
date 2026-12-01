# Spec 033 — Paquete de despliegue AWS

**Rama:** `feat/despliegue-lightsail` · **Fecha:** 2026-11-30 · **Estado:** aprobada; arquitectura actualizada por Andre en esta conversación.

## Objetivo
Preparar el despliegue en una única instancia Lightsail Ubuntu de 2 GB en Ohio (`us-east-2`), sin cambiar lógica de negocio ni crear recursos AWS durante esta tarea. nginx sirve la web React en `farmafind.click` y `www.farmafind.click`, y termina TLS y balancea `api.farmafind.click` hacia dos API. El mismo Compose ejecuta notifications F05, PostgreSQL 18 y Redis privado autenticado. Let's Encrypt gestiona certificados de los tres nombres.

## Requisitos
- **033-FR-01:** Dockerfiles de producción multi-stage para backend y notifications, usuario no root y dependencias de producción únicamente. nginx construye la web Vite dentro de etapa Node y sirve los artefactos estáticos.
- **033-FR-02:** `compose.production.yaml` define nginx, dos API, notifications, PostgreSQL 18 y Redis autenticado; healthchecks, `restart: unless-stopped`, límites de memoria aptos para 2 GB y volúmenes persistentes de BD/Redis/Certbot. Solo nginx publica puertos.
- **033-FR-03:** nginx toma como base `scripts/rehearsal/nginx.conf`, balancea las dos API, sirve SPA en los tres hosts web requeridos y permite ensayo local HTTP sin certificados.
- **033-FR-04:** ejemplo completo de entorno sin secretos; `.env.production` queda ignorado. API conserva el `main.ts` de producción de spec 031: `trust proxy=1`, CORS solo `https://farmafind.click`, cookies seguras; build Vite usa `https://api.farmafind.click`. Los proveedores externos quedan en mock por defecto.
- **033-FR-05:** scripts documentados para preparar Ubuntu y swap de 2 GB, emitir/renovar Let's Encrypt para los tres hosts, ejecutar migraciones aprobadas con `migrate-all.mjs --env=production --provision-roles`, crear el primer admin con `db:bootstrap-admin` y realizar backup con `scripts/db/backup.mjs`; no se agregan ni aplican migraciones SQL.
- **033-FR-06:** guía en español para Lightsail en `us-east-2`, IP estática, firewall, tres registros A de Route 53, clonado/configuración/Compose, pruebas y borrado. No contiene pasos de S3, CloudFront o ACM. Explica activación manual opcional de SES/Gemini/Nominatim sin guardar claves.
- **033-FR-07:** verificación local aislada: build Compose y arranque en puertos alternativos, nginx HTTP, health API y acceso a BD migrada; retirar exclusivamente contenedores y volúmenes creados por esta prueba. No tocar DEMO ni puertos/bases protegidos.
- **033-FR-08:** documentar presión de memoria, PostgreSQL/host como puntos únicos de fallo y límites del ensayo local; ningún recurso AWS se crea en esta tarea.

## Criterios de aceptación
1. Build de las imágenes completa sin dependencias de desarrollo en los servicios Node y los procesos corren sin root.
2. Compose mantiene PostgreSQL y Redis sin puertos publicados al host y nginx como único servicio con puertos publicados.
3. Ensayo local aislado satisface FR-07 con resultados registrados y limpieza acotada.
4. La guía cubre DNS, TLS, despliegue web+API y retiro de recursos; no contiene secretos ni pasos de arquitectura sustituida.
5. Solo se ejecutan pruebas afectadas y no se altera lógica de negocio ni bases/migraciones protegidas.

## Fuera de alcance
Crear/operar recursos AWS, compra de dominio, solicitar cuotas SES, insertar claves reales, cambiar lógica de negocio o esquema SQL, migrar DEMO, configurar CI/CD o afirmar un despliegue AWS real.
