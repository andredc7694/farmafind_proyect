# Guía sencilla: desplegar FarmaFind en AWS Lightsail (Ohio)

Esta guía pone la web, la API, PostgreSQL y Redis en una sola instancia Ubuntu de 2 GB en Ohio (`us-east-2`). nginx sirve React y distribuye las peticiones API entre dos procesos. La duplicación de API protege ante la caída de un proceso, pero el servidor y PostgreSQL siguen siendo puntos únicos de fallo.

No crees recursos AWS hasta contar con la autorización de gasto correspondiente. Los ejemplos no contienen claves reales. Los proveedores SES, Gemini y Nominatim inician en modo simulado.

## 1. Crear la instancia Lightsail

1. Inicia sesión en la consola AWS. En el selector de región de la parte superior, elige **US East (Ohio) / us-east-2**.
2. En el buscador superior escribe **Lightsail** y abre el servicio.
3. En el menú izquierdo elige **Instances** y pulsa **Create instance**.
4. En **Select a location**, confirma **Ohio (us-east-2)**.
5. En **Pick your instance image**, elige **Linux/Unix**, luego **OS Only**, luego **Ubuntu 24.04 LTS**.
6. En el plan, elige el paquete Ubuntu de **2 GB (US$12/mes, precio indicado para esta entrega)**. Revisa el importe que muestra la consola antes de crearla.
7. Ponle el nombre `farmafind-ohio` y pulsa **Create instance**.
8. Espera a que el estado muestre **Running** y anota la IPv4 pública.

## 2. Asignar una IP estática y limitar el firewall

1. En **Lightsail > Networking**, pulsa **Create static IP**.
2. Selecciona `farmafind-ohio`, pon el nombre `farmafind-ohio-ip` y pulsa **Create**.
3. Anota la IP estática; será la misma para los tres nombres DNS.
4. En **Instances**, abre `farmafind-ohio` y la pestaña **Networking**.
5. En **IPv4 Firewall**, deja solo estas reglas: **SSH TCP 22**, **HTTP TCP 80**, **HTTPS TCP 443**. Elimina cualquier otra regla. Si puedes, limita SSH a tu IP pública.

## 3. Crear los registros DNS de Route 53

Usa la zona hospedada pública existente para `farmafind.click`. Si todavía no existe, en **Route 53 > Hosted zones** pulsa **Create hosted zone**, escribe `farmafind.click`, elige **Public hosted zone** y confirma. Copia los servidores NS que aparecen y configúralos como nameservers en el registrador donde compraste el dominio; sin ese paso, Route 53 no será autoritativo.

1. Abre **Route 53 > Hosted zones** y elige `farmafind.click`.
2. Pulsa **Create record**.
3. Para el dominio raíz, deja el nombre vacío o escribe `farmafind.click`, elige tipo **A**, desactiva **Alias** y pega la IP estática. Pulsa **Create records**.
4. Repite para el nombre `www`, tipo **A**, misma IP.
5. Repite para el nombre `api`, tipo **A**, misma IP.
6. Espera la propagación. El script de certificados confirma que los tres nombres resuelven.

## 4. Entrar al servidor y preparar Docker

1. En **Lightsail > Instances**, pulsa el icono de terminal de `farmafind-ohio` (**Connect using SSH**).
2. Ejecuta:

```sh
sudo apt-get update
sudo apt-get install -y git
sudo mkdir -p /opt/farmafind
sudo chown "$USER":"$USER" /opt/farmafind
cd /opt/farmafind
git clone https://github.com/andredc7694/farmafind_proyect.git .
```

3. Prepara Docker, Compose, Certbot y 2 GB de swap:

```sh
sudo bash deploy/scripts/prepare-server.sh
```

4. Cierra la terminal SSH y vuelve a conectarte para que los permisos del grupo Docker se actualicen. Confirma:

```sh
docker --version
docker compose version
swapon --show
```

## 5. Crear el archivo privado de entorno

Desde `/opt/farmafind`, copia el ejemplo y edítalo:

```sh
cp deploy/.env.production.example .env.production
nano .env.production
```

Reemplaza cada valor `REPLACE_ME`. Genera valores aleatorios sin copiarlos al repositorio, por ejemplo:

```sh
openssl rand -hex 32
```

Usa valores de 64 dígitos hexadecimales para `F01_CSRF_KEY_HEX`, `F01_ABUSE_KEY_HEX`, `F01_MFA_KEY_HEX`, `F05_HMAC_SECRET` y `FF_BACKUP_ENCRYPTION_KEY`. Define contraseñas largas para PostgreSQL, Redis y cada rol `FF_ROLE_*`. Mantén iguales las contraseñas dentro de sus respectivas URLs (`F01_*_DATABASE_URL`, `F05_DATABASE_URL`, `DATABASE_*_URL`, `REDIS_URL`). Si una clave tiene caracteres reservados de URL, codifícala antes de ponerla en la URL.

Deja `FARMAFIND_EXTERNAL_SERVICES_ENABLED=false`, `FARMAFIND_MAIL_PROVIDER=mock`, `FARMAFIND_MAPS_PROVIDER=mock` y `FARMAFIND_AI_PROVIDER=mock`. El sitio CORS debe quedar exactamente `https://farmafind.click`; el frontend compila con `VITE_API_BASE_URL=https://api.farmafind.click`.

No compartas `.env.production`. Git ya ignora este archivo.

## 6. Preparar el rol migrador de PostgreSQL

`migrate-all.mjs` exige un rol sin superusuario ni `BYPASSRLS`, con `CREATEROLE`, y requiere membresía administrable en los roles internos. El usuario inicial `ff_admin` que crea PostgreSQL es administrativo y el migrador lo rechazará.

La especificación 033 no agrega migraciones. El archivo `deploy/sql/bootstrap-migrator.sql` es una **propuesta operativa**; revísala y apruébala antes de ejecutarla. SHA-256 del archivo con finales LF: `C4BBEF1D2BD61538FA8CA026EF509E76AC426FDA2412DC6D0A051D0CDA64AC18` (también en el archivo `.sha256`). Antes de ejecutarla, reemplaza `REPLACE_ME` en una copia temporal por la misma contraseña que usarás en `DATABASE_MIGRATE_URL`; no modifiques el archivo versionado. Después del visto bueno, los comandos de la propuesta se ejecutan dentro de PostgreSQL con `docker compose exec -T postgres psql -U ff_admin -d farmafind`. Configura `DATABASE_MIGRATE_URL` en `.env.production` con la contraseña del rol `ff_migrator` y no uses `ff_admin` para las migraciones de aplicación.

## 7. Obtener TLS para los tres nombres

Define `CERTBOT_EMAIL` dentro de `.env.production` y ejecuta el script:

```sh
sudo bash deploy/scripts/issue-certificates.sh
```

El script arranca nginx temporalmente en HTTP para atender el challenge, solicita un certificado SAN para raíz, `www` y `api`, y reinicia nginx con HTTPS. Confirma:

```sh
sudo bash deploy/scripts/renew-certificates.sh --dry-run
sudo systemctl status farmafind-certbot-renew.timer
```

El preparador instala un timer diario de renovación con reinicio de nginx al emitir un certificado nuevo.

## 8. Migrar la base, crear el primer administrador y levantar servicios

Tras revisar/aprobar la propuesta de rol migrador, migra usando exclusivamente el script existente:

```sh
sudo bash deploy/scripts/migrate-production.sh
```

El comando usa `scripts/db/migrate-all.mjs --env=production --provision-roles`. Luego configura un correo y contraseña temporal del primer administrador en `.env.production` y ejecuta:

```sh
sudo bash deploy/scripts/bootstrap-admin.sh
```

Sube el resto de servicios:

```sh
sudo docker compose --env-file .env.production -f compose.production.yaml build
sudo docker compose --env-file .env.production -f compose.production.yaml up -d
sudo docker compose --env-file .env.production -f compose.production.yaml ps
```

Solo nginx publica 80/443. PostgreSQL y Redis no publican puertos. Para ver estado y errores sin revelar `.env`:

```sh
sudo docker compose --env-file .env.production -f compose.production.yaml ps
sudo docker compose --env-file .env.production -f compose.production.yaml logs --tail=80 nginx api-1 api-2 notifications postgres redis
```

## 9. Prueba final

Desde tu computadora abre `https://farmafind.click`; `www` redirige al dominio principal para mantener un solo origen de navegador. Comprueba también:

```sh
curl -I https://farmafind.click
curl -I https://www.farmafind.click
curl -i https://api.farmafind.click/health
```

En Lightsail, confirma que están sanos los servicios y que solo nginx tiene puertos publicados:

```sh
sudo docker compose --env-file .env.production -f compose.production.yaml ps
sudo docker compose --env-file .env.production -f compose.production.yaml port nginx 80
sudo docker compose --env-file .env.production -f compose.production.yaml port nginx 443
```

Inicia sesión, activa 2FA para el primer administrador y verifica las funciones principales. No consideres un ensayo local como prueba de despliegue AWS real.

## 10. Backup y proveedores opcionales

Respaldo cifrado local:

```sh
sudo bash deploy/scripts/backup.sh daily
```

Guarda la clave `FF_BACKUP_ENCRYPTION_KEY` fuera del servidor y conserva una copia del respaldo en un lugar seguro. El respaldo local en la misma instancia no protege contra la pérdida del servidor.

Para servicios reales, cambia un proveedor a la vez y primero configura sus credenciales manualmente en `.env.production`:

- **SES:** verifica remitente y destinatarios permitidos en SES de Ohio; en sandbox solo llegan a destinatarios verificados. Después configura `AWS_REGION=us-east-2`, credenciales IAM limitadas a envío, `FARMAFIND_SES_FROM` y `FARMAFIND_MAIL_PROVIDER=ses`.
- **Gemini:** pega `GEMINI_API_KEY` directamente en el servidor y cambia `FARMAFIND_AI_PROVIDER=gemini` solo después de revisar límites de cuota/costo.
- **Nominatim:** cambia `FARMAFIND_MAPS_PROVIDER=osm` y completa `FARMAFIND_NOMINATIM_CONTACT_EMAIL`; respeta el límite compartido configurado.

Activa `FARMAFIND_EXTERNAL_SERVICES_ENABLED=true` solo cuando Andre autorice y revise el costo y la privacidad. Reinicia API tras cambiar variables. Nunca pegues claves en Git, la guía, chat, historial compartido ni logs.

## 11. Dejar de pagar al terminar

Haz una copia segura de los datos que debas conservar antes de borrar.

1. En la terminal, desde `/opt/farmafind`, detén el stack:

```sh
sudo docker compose --env-file .env.production -f compose.production.yaml down
```

2. En AWS abre **Lightsail > Instances**, abre el menú de `farmafind-ohio` y pulsa **Delete**. Confirma. Esto elimina la instancia y sus datos locales; primero verifica tus respaldos.
3. Abre **Lightsail > Networking**, selecciona `farmafind-ohio-ip` y elige **Delete** para liberar la IP estática.
4. En **Route 53 > Hosted zones > farmafind.click**, elimina los tres registros A creados. Si la zona hospedada ya no se necesita, elimínala también para evitar su cargo mensual. No borres registros ajenos.
5. Si el dominio se registró con Route 53, desactiva la renovación automática si ya no lo usarás. Borrar el servidor no devuelve el pago del registro del dominio.
6. Verifica en **Billing and Cost Management > Bills** que no queden recursos activos.
