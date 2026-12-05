# Demostraciones locales

## Presentación completa en 6 minutos y medio

Desde la raíz del repositorio, preparar la presentación con Docker Compose, uv y OpenSSL.

```sh
./deploy/demo/present.sh up
```

Esperar el mensaje **Demo lista** antes de empezar a cronometrar. El comando prepara un proyecto local independiente, comprueba la cobertura de los siete medidores en los cuartos de hora cerrados, genera y abre el PDF de un mes completo para validarlo, y consulta Mailpit, Grafana, Loki y Jaeger. Imprime el enlace del PDF preparado. Durante los primeros quince minutos del día espera la primera lectura real del simulador.

| Acceso | Usuario | Archivo privado de contraseña |
| --- | --- | --- |
| [Plataforma](http://localhost:8770/ingreso/) | `admin@presentacion.example.test` | `accounts/admin` |
| Operador y destinatario SMTP | `sllanoscaro@gmail.com` | `accounts/operator` |
| [Grafana con lecturas y latencia de consultas](https://localhost:3470/grafana/d/ecs-platform/platform?from=now-1h&to=now), [tiempos de envío SMTP](https://localhost:3470/grafana/d/ecs-notifications/notificaciones?from=now-1h&to=now) y [Jaeger con trazas de ECS-EC](https://localhost:3470/jaeger/search?service=ecs-ec) | `prog-presentacion` | `technical-password` |

Los archivos están en `${XDG_STATE_HOME:-$HOME/.local/state}/ecs-ec/presentation/`. Las contraseñas se generan una vez. Las dos cuentas funcionales ya completaron la renovación inicial. El acceso técnico tiene permiso de lectura. Antes de presentar, importar como autoridad local el certificado **público** `observability/test/ca.crt` de ese mismo directorio en el navegador que se usará para Grafana y Jaeger. Abrir esas pestañas e ingresar con el usuario técnico para dejarlas preparadas.

| Tiempo | Vista y acción |
| --- | --- |
| 0:00–0:45 | En el dashboard, mostrar la cobertura y seleccionar una categoría para cambiar la curva del día. |
| 0:45–1:35 | En **Consumo**, elegir una fecha del mes anterior en **Día completo** y pulsar **Consultar**. Comparar el total del gráfico con la tabla. Repetir con el último día cerrado para mostrar los cuartos de hora. |
| 1:35–2:35 | En **Costos**, alternar los dos ciclos cerrados. Mostrar la distribución por categoría y la diferencia respecto de la boleta simulada. |
| 2:35–3:15 | En **Reportes**, abrir el enlace mensual que imprimió el arranque. Mostrar la vista previa y descargar el PDF. |
| 3:15–3:55 | En **Reglas de notificación**, seleccionar **Prueba SMTP de un minuto**, pulsar **Previsualizar fechas** y **Activar regla**. |
| 3:55–5:20 | Mientras llega el mensaje, recorrer **Administración**. Mostrar fuentes de consumo, suministro y perfil tarifario, períodos de demanda, las dos cuentas y el historial de cambios. |
| 5:20–5:55 | En **Notificaciones**, actualizar el historial y abrir la entrega aceptada. Mostrar el mensaje dirigido al operador en [Mailpit](http://localhost:8070/) y pulsar **Pausar regla** en la regla de prueba. |
| 5:55–6:30 | En Grafana, comparar las lecturas aceptadas y duplicadas de cada lote y señalar el p95 de las consultas de costos. Abrir una traza en Jaeger para inspeccionar una operación. |

La primera carga crea lecturas diarias desde el inicio del mismo mes del año anterior y cuartos de hora para el último día cerrado. El simulador PAS600 publica el día en curso por SFTP. Si la demo estuvo apagada, el arranque recupera las lecturas sintéticas pendientes de los días cerrados de la configuración inicial. Cuando hay lecturas que recuperar, puede esperar hasta el próximo cuarto de hora para incorporarlas. Los dos ciclos previos al primer arranque incluyen tarifa BT4.3 ilustrativa, máximos documentales simulados, cálculo, boleta y contraste. El resumen diario queda activo y el buzón contiene un ejemplo. Mailpit captura el SMTP local dirigido al operador. La entrega a la bandeja de Gmail requiere configurar un relay externo.

Para bajar la demo y volver a iniciarla desde la raíz:

```sh
./deploy/demo/present.sh down
./deploy/demo/present.sh up
```

El proyecto conserva PostgreSQL, los archivos SFTP y el buzón en volúmenes con nombre. Los cambios que se hagan durante la presentación también persisten. Las fuentes, dashboards, posiciones de lectura y almacenes técnicos se preparan en el directorio privado. El perfil técnico de prueba usa retención de 24 horas. Después de una pausa larga, el control de arranque produce actividad nueva y espera que aparezca en ambos visores. La vigencia del material TLS y su renovación se describen en la [guía de observabilidad](../observability/README.md).

## Demostración con publicaciones por cuarto de hora

Desde la raíz, con `.env` e identidad preparados:

```sh
docker compose up -d --build --wait
```

Compose carga `compose.override.yaml`: PostgreSQL, migraciones, provisión sintética,
aplicación y simulador. Solo admite ENVIRONMENT=local. Las cuentas, claves, configuración
administrativa e historial se conservan. Una instalación ajena se rechaza.

## Arranque y actualización

Al iniciar a las 18:20 en BUILDING_TIMEZONE, el simulador genera/publica inmediatamente
los intervalos completos desde 00:00 hasta 18:15. A las 18:30 publica solo 18:15–18:30;
luego 18:30–18:45, etc. El instante de arranque no desplaza las publicaciones. No hay
lecturas futuras. Antes de 00:15 se espera al primer intervalo completo. Los horarios
se calculan con instantes UTC y la zona IANA del edificio, incluidos cambios de día/offset.

La generación conserva su referencia diaria determinista: el envío incremental filtra
las muestras ya emitidas sin cambiar sus energías. Al reiniciar se reenvía el prefijo
completo del día; la recepción reconoce duplicados sin duplicar filas ni energía.
Los archivos y el journal previos permanecen en `demo_data`.

La demo usa una política explícita de calendario: transport.local_calendar=true y
DEMO_CALENDAR=true en el receptor. Permite carga inicial inmediata y admisión al siguiente
cuarto de hora aunque hayan transcurrido menos de 900 s desde la carga inicial. Ambas
opciones rechazan producción. La política normal sigue exigiendo 900 s reales desde el
fin del intento y recuperación conservadora tras reinicio. La base registra la política
de admisión; la migración `demo_calendar_admission` conserva el modo estricto por defecto.

El backend entrega por archivo compartido privado únicamente la configuración de fuentes
vigente. El simulador publica solo canales sintéticos activos: CAT-01 se omite cuando
el total es calculado; lo incorpora exclusivamente 002 a partir de contribuciones aceptadas.
Los totales calculados se evalúan en la misma recepción, sin una segunda espera.
La interfaz consulta una sola vez por cuarto de hora, cinco segundos después del cierre
(:00:05, :15:05, :30:05 y :45:05), conservando el gráfico visible durante la consulta.
Si la lectura no está disponible, el botón Actualizar permite consultarla manualmente;
no hay sondeos ni reintentos automáticos entre cierres. La llegada y procesamiento tienen una latencia breve,
no una garantía instantánea. Verificar aceptación funcional además del transporte.

## Total calculado o medido

El valor inicial es el total calculado de CAT-02 a CAT-07. Las barras del dashboard
representan la energía de cada categoría dividida por la energía total del mismo día;
la categoría de mayor consumo no se usa como escala. En
`/administracion/consumo/`, elegir «Origen de la energía total»: total calculado o
medidor propio. Para el segundo, elegir «Demo CAT-01» y guardar. Su canal independiente
no tiene por qué coincidir con la suma de categorías. Las elecciones sobreviven reinicios.
Los cambios son prospectivos: el historial conserva su origen y un intervalo que cruza
el cambio puede quedar excluido. Reiniciar servicios no reescribe ese historial.

La cobertura diaria evalúa desde medianoche hasta el último cuarto de hora cerrado,
indicado en la interfaz. Con todos esos intervalos válidos muestra 100 %; el intervalo
abierto no reduce el porcentaje. Un intervalo cerrado ausente sí reduce la cobertura,
aunque la última lectura disponible sea anterior. Antes del primer cierre muestra «—».

## Preparar la vista de Costos

La preparación es una operación explícita, solo para el edificio sintético local. No se ejecuta al abrir Costos, al consultar ni al reiniciar. Conserva las cuentas, los registros anteriores y las revisiones administrativas. Antes de ejecutarla, guardar un respaldo protegido con `pg_dump` según [la guía de operación](../README.md).

Construir y arrancar app y simulador actualizados; después copiar los dos archivos del preparador y ejecutarlo dentro de la aplicación:

```sh
docker compose build app simulator
docker compose up -d --no-deps --wait app
docker compose up -d --no-deps --wait simulator
docker cp deploy/demo/prepare_costs.py ecs-ec-app-1:/tmp/prepare_costs.py
docker cp deploy/demo/demo_profile.py ecs-ec-app-1:/tmp/demo_profile.py
docker compose exec -T app /app/.venv/bin/python /tmp/prepare_costs.py
```

El nombre del contenedor debe comprobarse con `docker compose ps` si el proyecto utiliza otro nombre. El script exige `ENVIRONMENT=local`, `DEMO_CALENDAR=true`, identidad del edificio de demostración y UUIDs de sus fuentes. Rechaza suministros/perfiles ajenos y no modifica cuentas ni crea sesiones humanas. Las escrituras usan las reglas, bloqueos, retención y auditoría de los propietarios, bajo `process:costs_demo`.

1. Activa CAT-01 como medidor simulado propio a partir del instante de configuración. Los totales calculados anteriores conservan su origen. El intervalo que cruza el cambio se omite; el simulador publica desde la primera frontera de cuarto de hora posterior, sin lecturas futuras ni reenvíos incompatibles.
2. Prepara un suministro y un perfil publicado claramente ilustrativos: energía 100 CLP/kWh, transmisión 8 CLP/kWh, fijo 2000 CLP por ciclo de muestra, potencia 1000 CLP/kW, punta 500 CLP/kW e IVA ilustrativo 0,19 sobre los conceptos declarados. No son tarifas reales ni una política comercial. La muestra de corta duración no prorratea cargos mensuales reales.
3. Si aún no llegó un intervalo físico completo, responde `waiting_for_physical_interval`. Tras el siguiente cierre válido, repetir el mismo comando. No se insertan intervalos ni históricos ficticios en PostgreSQL para evitar la espera.
4. Con mediciones, crea un ciclo de muestra, su cálculo, una boleta sintética y el contraste exacto. La boleta usa conceptos disponibles con una diferencia ilustrativa del 1 % y conceptos documentales de demanda; los no calculables quedan excluidos del contraste. La demanda y sus impuestos permanecen incompletos mientras no exista su histórico requerido. El cargo de energía y el gráfico por categoría sí pueden estar disponibles.
5. Conserva el primer ciclo al repetir: no duplica cálculos, boletas ni contrastes. Una fuente/perfil modificado posteriormente por el administrador no se sobrescribe. El estado queda en `demo_data`, archivo privado `costs-demo-v1.json`; no contiene credenciales.

El canal general genera una señal sintética independiente, superior a las cotas de las categorías activas; no recalcula ni reetiqueta el historial aceptado. El remanente se muestra honestamente como «Sin asignar». Las energías de las seis categorías no cambian al activar el canal general.

Para una revisión visual se puede añadir `--export-preview /acquisition/costs-demo-preview.json`; guarda respuestas del backend real con permiso 0600, sin identidad ni sesiones. Es un artefacto de comprobación, no una ruta pública ni datos incrustados en el frontend. El informe de ejecución está en [costs-demo.md](../../docs/costs-demo.md).

## Demostración histórica BT4.3 en una base aislada

Con PostgreSQL 18 y una base nueva cuyo nombre termine en `_bt43_demo`, configurar
`DATABASE_URL` para esa base, `ENVIRONMENT=local` y
`BUILDING_TIMEZONE=America/Santiago`. Usar la misma identidad de edificio al
arrancar el monolito para consultar la demo.

```sh
uv run --locked alembic -c backend/alembic.ini upgrade head
uv run --project tools/pas600_simulator --isolated --locked --with-editable . \
  python deploy/demo/historical_costs.py
```

El comando incorpora los cuartos de hora reproducibles de CAT-01 y las
lecturas diarias de los seis medidores de categoría para los dos ciclos visibles.
Las lecturas de categoría son simulaciones independientes y dejan una parte del
consumo general sin asignar. Puede reanudarse con los mismos parámetros.
Para una demo histórica anterior que se creó solo con CAT-01, usar una nueva
base aislada al preparar este conjunto de datos.
El reloj interno de la demo respeta los 900 segundos entre lotes de incorporación.
La validación de la cadencia SFTP en tiempo real se ejecuta por el recorrido del
simulador con su transporte habitual.

La vista `/costos/` identifica ambos ciclos como simulados. El ciclo atribuido a
agosto de 2026 debe mostrar 110 kW de potencia suministrada y 52 kW en punta.
El atribuido a septiembre debe mostrar 110 kW y 70 kW, respectivamente.
El panel **Costo de energía por categoría** muestra el cargo neto de energía
repartido según los kWh de cada medidor. En agosto, HVAC y agua caliente
sanitaria recibe 71.328 CLP y el remanente sin asignar es 92.088 CLP.
Las tarifas y el suministro de esta base son ilustrativos.

## Operación y diagnóstico

```sh
docker compose logs -f --timestamps --tail=100 simulator app
docker compose stop
docker compose up -d --wait
```

Los logs del simulador muestran el rango enviado y la próxima publicación. Las claves,
bytes y evidencia persisten en `demo_data`; no borrar journals para cambiar la cadencia.
La evidencia crece mientras se utiliza la demo. Los servicios db/app/simulator se
reinician automáticamente con Docker (`restart: unless-stopped`).

Para instalaciones reales excluir la extensión local en todos los comandos:

```sh
docker compose -f compose.yaml up -d --build --wait app
```

## Reinicio explícito del consumo sintético

Con app y simulador detenidos, realizar un respaldo PostgreSQL completo en formato custom,
comprobar su lista con pg_restore y conservarlo fuera del repositorio. `reset.py` requiere
ese archivo, contexto sintético y ausencia de configuración de costos. Conserva cuentas
y auditoría; reinicia consumo/adquisición y reprovisiona las fuentes elegidas con vigencia
histórica, para poblar el día completo. Es una acción explícita, nunca parte del arranque.

```sh
docker compose stop simulator app
# Respaldar y validar primero según deploy/README.md.
docker compose run --rm --no-deps -v /ruta/backup.dump:/backup.dump:ro demo-setup \
  /app/.venv/bin/python /runner/reset.py --backup-file /backup.dump
docker compose up -d --wait
```

## Verificación

```sh
uv run --project tools/pas600_simulator --locked --group dev python -m pytest -c tools/pas600_simulator/pyproject.toml deploy/demo/tests -q
```

Las pruebas PostgreSQL de `test_pending_totals.py` verifican 18:20→18:30 con persistencia,
rechazo antes del límite, total exacto y una nueva instancia del receptor. Requieren una
base aislada `_test`, distinta de la aplicación, configurada con TEST_DATABASE_URL.
