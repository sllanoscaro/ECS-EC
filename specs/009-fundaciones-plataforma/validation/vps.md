# Validación del servidor real

**2026-12-30: 009:T022 verificada** en el servidor de prueba de la empresa. Los horarios
están en UTC. Las claves se generaron en el servidor y no se mostraron ni se copiaron.

## Entorno

| Elemento | Valor |
| --- | --- |
| Servidor | Google Cloud, `southamerica-west1-b`, e2-standard-2: 2 vCPU, 7,7 GiB de RAM, disco de 48 GB |
| Sistema | Ubuntu24.04.5, Docker29.10.2, Compose v5.8.1; Docker arranca con el sistema |
| Dirección | Dominio público con IP fija, en `SITE_DOMAIN`; no se anota porque este repositorio es público |
| Versión instalada | `develop` en 101b973, en `/opt/ecs-ec`, con `compose.production.yaml` |
| Zona | `America/Santiago`; `ENVIRONMENT=production` |
| Secretos | `/opt/ecs-ec/.env`, modo 0600, fuera de git |
| Respaldos | `/srv/ecs-ec/respaldos`, modo 0700 y dueño root; diarios desde las 02:30, se conservan 14 |

## Comprobaciones

Las de red se hicieron desde un equipo en otra red, sin desactivar la verificación TLS.

| Comprobación | Resultado |
| --- | --- |
| Certificado público | Let's Encrypt, para el dominio configurado, válido hasta el 2027-03-29 |
| Salud por HTTPS | `GET /api/v1/health/ready`: 200, `{"status":"ready"}` |
| HTTP | 308 hacia la misma ruta en HTTPS, también con `X-Forwarded-Proto: https` falso |
| Cookie previa al ingreso | `Secure`, `HttpOnly`, `SameSite=lax`, con `Cache-Control: no-store` |
| Consulta sin sesión | 401 en categorías de consumo y en reportes |
| Ingreso desde otro origen | 403 |
| Puertos internos | 2019, 2222, 3443, 5432, 8000, 20201 y 20202 sin respuesta desde fuera |
| Datos en disco | El directorio de PostgreSQL tiene modo 0700 |
| Restauración | En una base `_restore` separada: igual versión de esquema, 73 tablas, 1202 restricciones y todas las filas iguales a las de un respaldo recién hecho |
| Reinicio del servidor | HTTPS respondió cerca de 45 s después de apagarse; mismos datos y mismo certificado, todos los servicios sanos sin intervención |

El respaldo automático inicial también se restauró. Solo le faltaba una fila de sesión
previa al ingreso, creada después por estas mismas comprobaciones.

## Recursos medidos

La base estaba recién creada, sin cuentas ni mediciones: estas cifras no sirven para
dimensionar el uso real.

| Medida | Valor |
| --- | --- |
| Construcción de la imagen | 92 s |
| Restauración | 0,7 s |
| Memoria | aplicación 138 MiB, base 64 MiB, proxy 14 MiB, respaldo 1 MiB |
| Memoria disponible en el servidor | 6,8 GB |
| Disco | 5,7 GB usados y 42 GB libres; volumen de la base 69,5 MB; primer respaldo 0,5 MB |

## Límites

- La renovación del certificado no se ha observado: Caddy la intenta antes del vencimiento.
- Los respaldos quedan en el mismo disco. Falta la [copia fuera del servidor](../../../deploy/gcp.md).
- Ingreso, permisos y descargas con cuentas reales corresponden a 006:T086; consultas de
  consumo, a 001:T060; correo y enlaces, a 008:T091; acceso técnico, a la spec-007.

## Antecedentes

2026-11-02: el usuario pidió dejar esta validación pendiente porque no había servidor.
2026-12-29: se prepararon los [archivos para el servidor](../../../deploy/README.md#archivos-para-el-servidor).
`deploy/tests/production_smoke.sh` los comprueba en CI con claves sintéticas, un dominio
`.localhost` y su CA privada; esa prueba no reemplaza los resultados de arriba.
