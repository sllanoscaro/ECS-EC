# Servidor de prueba en Google Cloud

Guía para crear la instancia que pidió la empresa. Preparada el 2026-12-29; **todavía no
se ha ejecutado en un proyecto real**. Después se sigue la
[instalación común](README.md#archivos-para-el-servidor).

## Especificaciones

| Recurso | Valor | Motivo |
| --- | --- | --- |
| Máquina | `e2-standard-2`: 2 vCPU y 8 GB | La aplicación, la base y el simulador usan cerca de 0,4 GB en reposo y los visores técnicos cerca de 0,75 GB. El resto cubre la construcción de la imagen y las pruebas con navegador. |
| Disco | 50 GB `pd-balanced` | Base con un año de datos: 1,8 GB. Imágenes y caché de construcción: hasta 20 GB. Cuotas de observabilidad: 4,5 GB por entorno. |
| Sistema | Ubuntu 24.04 LTS x86-64 | El mismo que usa el CI. |
| Región | `southamerica-west1` (Santiago) | Cercanía a los usuarios; `us-central1` cuesta menos. |
| Red | IP fija; 80 y 443 públicos; SSH solo mediante IAP | La base y los puertos internos no quedan expuestos. |

Terminada la validación se puede detener la máquina y cambiarla a `e2-medium` (4 GB).

## Crear los recursos

En [Cloud Shell](https://shell.cloud.google.com), con el proyecto que asigne la empresa:

```sh
export PROYECTO=reemplazar-por-el-id REGION=southamerica-west1 ZONA=southamerica-west1-a
gcloud config set project "$PROYECTO"
gcloud services enable compute.googleapis.com iap.googleapis.com storage.googleapis.com

gcloud compute networks create ecs-prueba --subnet-mode=custom
gcloud compute networks subnets create ecs-prueba --network=ecs-prueba \
  --region="$REGION" --range=10.60.0.0/24
gcloud compute firewall-rules create ecs-prueba-web --network=ecs-prueba \
  --allow=tcp:80,tcp:443,udp:443 --target-tags=ecs-prueba
gcloud compute firewall-rules create ecs-prueba-ssh --network=ecs-prueba \
  --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=ecs-prueba

gcloud compute addresses create ecs-prueba --region="$REGION"
gcloud iam service-accounts create ecs-prueba --display-name='ECS-EC prueba'
gcloud compute instances create ecs-prueba --zone="$ZONA" \
  --machine-type=e2-standard-2 --subnet=ecs-prueba --address=ecs-prueba --tags=ecs-prueba \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --boot-disk-size=50GB --boot-disk-type=pd-balanced \
  --service-account="ecs-prueba@$PROYECTO.iam.gserviceaccount.com" --scopes=cloud-platform \
  --metadata=enable-oslogin=TRUE --shielded-secure-boot

gcloud compute addresses describe ecs-prueba --region="$REGION" --format='value(address)'
gcloud compute ssh ecs-prueba --zone="$ZONA" --tunnel-through-iap
```

`35.235.240.0/20` es el rango de IAP. Quien entre necesita los roles `roles/iap.tunnelResourceAccessor`
y `roles/compute.osAdminLogin`. En el servidor, instalar Docker desde su
[repositorio oficial](https://docs.docker.com/engine/install/ubuntu/), no el paquete `docker.io`.

## Dominio

HTTPS necesita un nombre que apunte a la IP fija. Lo recomendable es un subdominio de la
empresa, por ejemplo `ecs-prueba.` más su dominio, con un registro A. Sirve también para
autorizar el correo. Mientras no exista, [DuckDNS](https://www.duckdns.org) entrega uno
gratuito. Está en la lista de sufijos públicos, así que los certificados de otros usuarios
no agotan el límite propio; `sslip.io` y `nip.io` no están y comparten ese límite.

## Copia de los respaldos

El respaldo diario queda en el disco de la instancia. Copiarlo a un bucket privado:

```sh
export RESPALDOS="gs://$PROYECTO-ecs-prueba-respaldos"
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":90}}]}' > /tmp/ciclo.json
gcloud storage buckets create "$RESPALDOS" --location="$REGION" \
  --uniform-bucket-level-access --public-access-prevention --lifecycle-file=/tmp/ciclo.json
for rol in objectCreator objectViewer; do
  gcloud storage buckets add-iam-policy-binding "$RESPALDOS" \
    --member="serviceAccount:ecs-prueba@$PROYECTO.iam.gserviceaccount.com" --role="roles/storage.$rol"
done
```

La cuenta de la instancia puede agregar y leer copias, pero no borrarlas; el bucket las
elimina a los 90 días. En el servidor, con `BACKUP_DIRECTORY=/srv/ecs-ec/respaldos` y
reemplazando el nombre del bucket, crear `/etc/cron.d/ecs-ec-respaldos`:

```text
PATH=/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin
30 4 * * * root gcloud storage rsync /srv/ecs-ec/respaldos gs://NOMBRE-DEL-BUCKET
```

Comprobar una copia con `gcloud storage ls` y restaurarla en una base `_restore` antes de
darla por buena.

## Correo

GCP no ofrece un servicio propio de envío y
[bloquea la salida por el puerto 25](https://docs.cloud.google.com/compute/docs/tutorials/sending-mail).
Un servidor de correo de código abierto instalado ahí no podría entregar directamente a otros
dominios. ECS-EC solo necesita un relay autenticado en el puerto 587 con STARTTLS:

| Opción | Uso |
| --- | --- |
| Mailpit, código abierto y ya incluido | Pruebas internas: captura los correos y no los entrega. No lo admite `ENVIRONMENT=production`. |
| Brevo, 300 correos al día gratis | Correo real. Necesita autorizar un subdominio de la empresa; con un remitente gratuito, como Gmail, Brevo reemplaza la dirección. |
| Google Workspace | Si la empresa ya lo usa: su relay SMTP en el puerto 587. |

Configurar en `.env` y mantener la contraseña fuera de Git:

```sh
NOTIFICATION_ENABLED=true
MAIL_TRANSPORT=smtp_produccion
MAIL_FROM=
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_STARTTLS=true
```

La aceptación por el relay no acredita la llegada a la bandeja. DuckDNS admite un solo registro TXT
y no permite autorizar el remitente: Brevo lo reemplaza hasta contar con un subdominio de la empresa.
[Comprobación en el servidor de prueba](../specs/008-notificaciones-programables/validation/vps.md).
