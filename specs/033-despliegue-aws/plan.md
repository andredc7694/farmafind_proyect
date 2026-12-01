# Plan breve — Spec 033

## Diseño
- Un Compose para Lightsail en `us-east-2`: nginx sirve el build Vite y enruta por nombre de host a React estático o al upstream de dos API. nginx inicia en HTTP para el challenge de Let's Encrypt y luego HTTPS para `farmafind.click`, `www.farmafind.click` y `api.farmafind.click`.
- Dockerfiles multi-stage construyen API, notifications y web; imágenes runtime Node no-root y sin devDependencies. PostgreSQL/Redis solo en la red privada del Compose; volúmenes persistentes separados.
- Los procesos Node usan configuración de spec 031; el frontend usa base API HTTPS configurable por build. Servicios externos inician en mock. Scripts bajo `deploy/scripts/` validan fallos sin imprimir secretos; no generan ni aplican SQL nuevo.
- La guía describe IP estática y Route 53 hacia el mismo host, TLS, despliegue, mantenimiento, backup y eliminación. No crea recursos AWS.

## Verificación y riesgos
- Build y ensayo con proyecto Docker aislado, listener HTTP y puertos alternativos. Confirmar health, migraciones y consultas a BD; limpiar exclusivamente los recursos del ensayo.
- Ejecutar las pruebas existentes afectadas por transporte web y configuración.
- Dos API, PostgreSQL, Redis, notifications y nginx comparten 2 GB: usar límites conservadores, swap y documentar presión esperable. El host/BD es punto único de fallo; dos API solo permiten sobrevivir a la caída de un proceso.
- El certificado solo se puede emitir después de que los tres registros DNS resuelvan a la IP pública y 80/443 estén accesibles. Renovación automática requiere timer/cron documentado.
