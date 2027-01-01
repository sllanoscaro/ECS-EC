# Persistencia, muestreo y retención real — paso4

**007:T059 verificada el 2027-01-01** con el [tercer ensayo](#tercer-ensayo-con-las-correcciones).
Este primer apartado conserva el corte2026-11-24, cuando aún estaba pendiente. No se acredita vencimiento24h/GC
con reloj de pruebas, TTL configurado, consulta404 ni reinicio solamente.
[Estado reanudable y recursos](implementation-checkpoint-2026-11-24.md).

Verificado: configuración normal168h y test24h coincidente en emisor/Loki/Badger;
solo ratios1.0/0.1,0.1 exige revisión distinta de007-v1. Caso real con100 raíces
con IDs conocidos: SDK0.1 exportó diez raíces+diez hijos,100 terminales de log
consultables, revisión visible y una traza no muestreada404. Los IDs de fixture son
privados de prueba y no cambian generador/sampler de producción. Aceptación usa1.0.

Spool: regresión muestra que añadir eventos/reiniciar no extiende el timestamp del
segmento viejo. TTL usa el primer evento original; eliminar el segmento completo
puede perder jóvenes y cuenta esa pérdida conservadora. Prueba unitaria demuestra
la regla, todavía no el transcurso24h. Loki/Jaeger persisten señales entre reinicios
con consulta humana real; la fase inicial del ensayo vuelve a medir10logs/10trazas/
10operaciones antes/después de reinicio con flush Loki explícito del operador.

`scripts/observability/retention_probe.py` emite una fixture técnica, nunca sustituye
consultas funcionales. Guarda UTC real, CLOCK_BOOTTIME y bootID del host, límites,
referencias, lecturas y asignación física por archivo en raíz privada. `run` puede
reanudar espera; reinicio del host invalida la prueba automática de tiempo transcurrido.
Comprueba preTTL, ausencia de logs/métrica/trazas dentro de60min tras TTL y retirada de
segmentos spool originales por su propio plazo. Errores de consulta no equivalen a cero.
No modifica tareas/checklists. Al confirmar expiración consultable deja
`expired_query_confirmed_physical_review_pending`: Badger/GC necesita revisión adicional.

Loki tiene compactor10min y demora10min; Badger mantenimiento10min con persistencia/
consistencia. La implementación fijada de Jaeger usa TTL para accesibilidad y GC del
value log; inferir liberación física solo del404 sería incorrecto. Revisar almacenamiento,
archivos/compacción y presupuesto temporal por separado antes de cerrarT059.
Fuentes primarias: [configuración2.22](https://github.com/jaegertracing/jaeger/blob/v2.22.0/internal/storage/v1/badger/config.go),
[fábrica y mantenimiento](https://github.com/jaegertracing/jaeger/blob/v2.22.0/internal/storage/v1/badger/factory.go).

Después del ensayo, seleccionar explícitamente `-m real_time` con
`OBS_RETENTION_PROBE_ROOT` para `test_real_retention_probe_query_expiry_evidence`;
esa prueba valida solo expiración consultable, no GC. Revisar evidencia física y
retención funcional por sus propios contratos. T060 y cadena final esperanT059.

## Segundo ensayo, en el servidor real

El ensayo de noviembre quedó en un equipo al que hoy no hay acceso y no se revisó. El
2026-12-30 se inició otro en el [servidor de prueba](../../009-fundaciones-plataforma/validation/vps.md),
después de reiniciarlo. Usa un proyecto Docker propio, sin base de datos ni datos de la aplicación.

| Elemento | Valor (UTC) |
| --- | --- |
| Proyecto y raíz | `ecs007-ensayo`; `~/.local/state/ecs-ec/observability/test`, con cinco cuotas ext4 |
| Copia del código | `~/ecs-ensayo`, `develop` en 101b973 |
| Inicio | 2026-12-30T01:03:19Z |
| Señales antes y después de reiniciar Loki/Jaeger | 10 registros, 10 operaciones y 10 trazas en ambos casos |
| Lectura previa al vencimiento | 2026-12-31T00:53:24Z |
| Vencimiento esperado | 2026-12-31T01:03:36Z |
| Límite de comprobación | 2026-12-31T02:03:24Z |

`ecs007-ensayo-monitor` ejecuta `retention_probe.py run`; `ecs007-ensayo-archivos` anota cada
5min los archivos físicos en `physical-files.log`. Ambos son unidades transitorias de systemd.

### Resultado: no aprobado

Revisado el 2026-12-31. El servidor no se reinició y los contenedores siguieron activos, así que
el tiempo medido es válido. Se hicieron 58 lecturas entre el vencimiento y el límite.

| Señal | Consulta tras vencer | Archivos originales al límite |
| --- | --- | --- |
| Registros y operaciones (Loki) | seguían los 10 y 10 | los 4 fragmentos seguían en disco |
| Trazas (Jaeger/Badger) | 404 desde la primera lectura | `000001.sst` y los `.vlog` seguían en disco |
| Spool | no aplica | retirado a las 01:04:39Z, dentro del plazo |

**Causa en Loki.** El contenedor es de solo lectura y no tenía `/tmp`. La retención reescribe ahí
su índice, y las 11 ejecuciones fallaron con `failed to create marker writer: open /tmp/…:
read-only file system`. Con esa configuración, los registros técnicos no se habrían borrado nunca.
`compose.yaml` ahora le da un `/tmp` temporal de 64MiB.

**Causa en Badger.** Oculta la traza vencida de inmediato, pero solo libera sus bytes al compactar.
Con poco tráfico no se juntan las cinco tablas que inician una compactación.
`scripts/observability/compact_traces.py` la provoca con reinicios limpios y acotados de Jaeger.

**Comprobación sobre los mismos datos**, ya fuera del plazo, por lo que no aprueba el ensayo:

- Loki se recreó a las 02:59Z con el cambio. Entre las 03:18Z y las 03:23Z retiró los fragmentos
  originales, conservó los que no vencían y la consulta pasó a cero, sin errores de retención.
- Jaeger se compactó a las 03:44Z con cuatro reinicios en 31s. `000001.sst` y los `.vlog`
  originales ya no están.

`index/delete_requests/delete_requests.gz` permanece siempre: es la base de solicitudes de borrado
de Loki y no contiene registros. El programa y la prueba ya no la cuentan como dato original.

## Tercer ensayo, con las correcciones

Mismo servidor, proyecto y raíz. Tras vencer la consulta, `run --image` ejecuta una vez el
mantenimiento de trazas y sigue leyendo hasta que falten los archivos originales o llegue el límite.

| Elemento | Valor (UTC) |
| --- | --- |
| Inicio | 2026-12-31T04:00:08Z |
| Señales antes y después de reiniciar Loki/Jaeger | 10 registros, 10 operaciones y 10 trazas en ambos casos |
| Lectura previa al vencimiento | 2027-01-01T03:50:14Z |
| Vencimiento esperado | 2027-01-01T04:00:26Z |
| Límite de comprobación | 2027-01-01T05:00:14Z |

### Resultado: aprobado

Revisado el 2027-01-01. El identificador de arranque no cambió durante el ensayo. Las dos pruebas
`real_time` de `test_retention_sampling.py` pasaron sobre esta evidencia.

| Momento (UTC) | Observación |
| --- | --- |
| 01:04:37Z | Segmento original del spool retirado; su límite era 02:02:52Z |
| 03:50:40Z | Antes de vencer: 10 registros, 10 operaciones y 10 trazas |
| 04:00:29Z | Primera lectura tras vencer: las 10 trazas dan 404; Loki aún responde 10 y 10 |
| 04:16:13Z | Loki ya no devuelve registros ni operaciones; empieza el mantenimiento de trazas |
| 04:17:03Z | No queda ningún archivo original de trazas, tras cuatro reinicios de Jaeger |
| 04:22:18Z | No queda ningún archivo original de registros, 38min antes del límite |

Loki retira los datos en dos pasos: primero dejan de consultarse y unos minutos después se borran
sus archivos. Las trazas se borran del disco solo con el mantenimiento. No está programado, así que
en uso normal hay que [ejecutarlo](../../../deploy/observability/README.md).

**Política normal.** Sin definir `OBS_RETENTION`, `docker compose config` entrega 168h a Loki, Jaeger
y el emisor; con el perfil del ensayo, 24h a los tres.

**Protección funcional.** Ningún contenedor del ensayo monta la base de datos, los respaldos ni los
archivos de la aplicación, que siguió funcionando en el mismo servidor con su año de consumo simulado.
