# Demostración local con publicaciones por cuarto de hora

Desde la raíz, con `.env` e identidad preparados:

```sh
docker compose up -d --build --wait
```

Compose carga `compose.override.yaml`: PostgreSQL, migraciones, provisión sintética,
aplicación y simulador. Solo admite ENVIRONMENT=local. Las cuentas, claves, configuración
administrativa e historial se conservan. Una instalación ajena se rechaza.

## Registros previos al arranque

En cada arranque, antes de la aplicación y del simulador, `demo-setup` completa con datos
sintéticos los intervalos que faltan en las siete categorías: los doce meses completos
anteriores al mes en curso y los días transcurridos de este, hasta la medianoche local de hoy.
Es siempre un año o más, y cubre lo que usa Costos: la potencia suministrada de BT4.3 requiere
los doce meses completos que terminan en el mes facturado (el último cerrado) y el reparto
requiere las seis categorías durante ese mes. El día de hoy pertenece siempre al simulador.

La carga nunca reemplaza una lectura existente: un arranque posterior solo rellena huecos,
por ejemplo los días en que el equipo estuvo apagado. Las energías siguen el mismo patrón
determinista del simulador, sin eventos ni notificaciones retroactivas, y cada registro se
identifica con `synthetic:ecs-ec-local-demo-history-v1`. El primer arranque inserta unas
264.000 lecturas, tarda unos tres minutos y deja la base cerca de 800 MB; se guarda por meses,
de modo que una carga interrumpida continúa en el arranque siguiente. El resultado aparece en
`docker compose logs demo-setup` como `history_ready`. La implementación está en
[history.py](history.py).

Consumo abre la semana en curso. El resto se consulta eligiendo un día (cada 15 minutos, con
horas opcionales), una semana (por hora), un mes (por día) o un año (por mes).

## Arranque y actualización

Al iniciar a las 18:20 en BUILDING_TIMEZONE, el simulador genera/publica inmediatamente
los intervalos completos desde 00:00 hasta 18:15. A las 18:30 publica solo 18:15–18:30;
luego 18:30–18:45, etc. El instante de arranque no desplaza las publicaciones. No hay
lecturas futuras. Antes de 00:15 se espera al primer intervalo completo. Los horarios
se calculan con instantes UTC y la zona IANA del edificio, incluidos cambios de día/offset.
A medianoche publica 23:45–00:00 del día que termina. Si el equipo estuvo suspendido, completa
primero los días anteriores, uno por cuarto de hora porque la recepción admite una entrega en
cada uno, y después las lecturas de hoy.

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

## Consumo de cada categoría

Cada categoría tiene su propio rango sintético por cuarto de hora, para que sus proporciones se
distingan: HVAC 8–16 kWh, enchufes 4–9, iluminación interior 3–7, ascensores 1,5–4,5,
iluminación exterior 1–3 y sistema sanitario 0,5–2. No representan mediciones reales.

Una instalación nueva usa estos rangos en todo su historial. Una que ya tenía lecturas, todas de
0 a 10 kWh, los aplica desde el día siguiente a su actualización: las lecturas aceptadas no se
reemplazan. La fecha queda en `demo_data`, archivo `load-profile.json`.

## Total calculado o medido

El valor inicial es el medidor general propio, «Demo CAT-01», porque Costos necesita el
suministro medido durante todo su período. Su lectura es la suma de las seis categorías más
un remanente de 0,5 a 1,5 kWh por cuarto de hora, que Costos muestra como «Sin asignar».
Las barras del dashboard representan la energía de cada categoría dividida por la energía
total del mismo día; la categoría de mayor consumo no se usa como escala. Cada fila muestra
además ese porcentaje. En
`/administracion/consumo/`, «Origen de la energía total» permite elegir el total calculado
o el medidor propio. Las elecciones sobreviven reinicios, y una instalación creada con total
calculado lo conserva hasta que se cambie o se reinicie explícitamente su consumo.
Los cambios son prospectivos: el historial conserva su origen y un intervalo que cruza
el cambio puede quedar excluido. Reiniciar servicios no reescribe ese historial.

La cobertura diaria evalúa desde medianoche hasta el último cuarto de hora cerrado,
indicado en la interfaz. Con todos esos intervalos válidos muestra 100 %; el intervalo
abierto no reduce el porcentaje. Un intervalo cerrado ausente sí reduce la cobertura,
aunque la última lectura disponible sea anterior. Antes del primer cierre muestra «—».

## Preparar la vista de Costos

Costos comienza vacío y el arranque no escribe en él. En `/administracion/costos/` se
configura, en este orden: suministro general, perfil BT4.3 publicado y ciclo. El historial
sintético ya aporta las lecturas: el medidor general desde el inicio de la ventana de doce
meses y las seis categorías desde el primer día del último mes cerrado.

### Vaciar Costos

`reset_costs.py` elimina suministro, perfiles, ciclos, cálculos, boletas y contrastes. Conserva
consumo, cuentas, reportes, notificaciones y auditoría. Exige un respaldo completo en formato
custom y se niega si hay operaciones hechas desde la interfaz, salvo con `--include-manual`.

```sh
docker compose run --rm --no-deps -v /ruta/backup.dump:/backup.dump:ro demo-setup \
  /app/.venv/bin/python /runner/reset_costs.py --backup-file /backup.dump
```

### Cargar el ejemplo ilustrativo

De forma opcional, `prepare_costs.py` crea un suministro, un perfil, un ciclo, una boleta y un
contraste de ejemplo. Es una operación explícita, solo para el edificio sintético local. Conserva las cuentas, los registros anteriores y las revisiones administrativas. Antes de ejecutarla, guardar un respaldo protegido con `pg_dump` según [la guía de operación](../README.md).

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
3. Si aún no llegó un intervalo físico completo, responde `waiting_for_physical_interval`. Tras el siguiente cierre válido, repetir el mismo comando. Este comando no inserta intervalos; los registros previos los completa únicamente el arranque.
4. Con mediciones del último mes cerrado completo, crea su ciclo; si no lo están, usa un tramo reciente como ciclo de muestra. Guarda su cálculo, una boleta sintética y el contraste exacto. La boleta usa conceptos disponibles con una diferencia ilustrativa del 1 % y conceptos documentales de demanda; los no calculables quedan excluidos del contraste. En un ciclo de muestra, la demanda y sus impuestos permanecen incompletos por falta de su histórico. El cargo de energía y el gráfico por categoría sí pueden estar disponibles.
5. Conserva el primer ciclo al repetir: no duplica cálculos, boletas ni contrastes. Una fuente/perfil modificado posteriormente por el administrador no se sobrescribe. El estado queda en `demo_data`, archivo privado `costs-demo-v1.json`; no contiene credenciales.

El canal general publica la suma de las categorías más su remanente; no recalcula ni reetiqueta el historial aceptado. El remanente se muestra como «Sin asignar». Las energías de las seis categorías no cambian al activar el canal general.

Para una revisión visual se puede añadir `--export-preview /acquisition/costs-demo-preview.json`; guarda respuestas del backend real con permiso 0600, sin identidad ni sesiones. Es un artefacto de comprobación, no una ruta pública ni datos incrustados en el frontend. El informe de ejecución está en [costs-demo.md](../../docs/costs-demo.md).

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
y auditoría; reinicia consumo/adquisición y reprovisiona las fuentes elegidas, con el medidor
general propio y vigencia desde el inicio del período de Costos. El arranque siguiente carga
los registros previos. Es una acción explícita, nunca parte del arranque.

```sh
docker compose stop simulator app
# Respaldar y validar primero según deploy/README.md.
docker compose run --rm --no-deps -v /ruta/backup.dump:/backup.dump:ro demo-setup \
  /app/.venv/bin/python /runner/reset.py --backup-file /backup.dump
docker compose up -d --wait
```

## Datos simulados en un servidor de prueba

La demo solo admite ENVIRONMENT=local. Para probar consultas y reportes en un servidor
desplegado que aún no tiene medidores, `load_test_server.py` carga el mismo historial de un año
sin simulador, SFTP ni cambios en el arranque. Se niega si ya hay un edificio o medidores que no
sean los sintéticos. El edificio se llama «Edificio de demostración sintético», nombre que
aparece en los reportes, y sus medidores, «Demo CAT-01» a «Demo CAT-07».

Termina en la medianoche de hoy. Los días siguientes quedan vacíos hasta repetir el comando,
que solo agrega lo que falta. **Hacer un respaldo antes**: restaurarlo es la forma de quitar estos
datos. No usarlo en un servidor que vaya a recibir mediciones reales sin restaurar primero.

```sh
docker compose run --rm --no-deps -v "$PWD/deploy/demo:/runner:ro" \
  -v "$PWD/tools/pas600_simulator/src:/simulator-src:ro" -e PYTHONPATH=/runner:/simulator-src \
  app /app/.venv/bin/python /runner/load_test_server.py --synthetic
```

## Verificación

```sh
uv run --project tools/pas600_simulator --locked --group dev python -m pytest -c tools/pas600_simulator/pyproject.toml deploy/demo/tests -q
```

Las pruebas PostgreSQL de `test_pending_totals.py` verifican 18:20→18:30 con persistencia,
rechazo antes del límite, total exacto y una nueva instancia del receptor. Requieren una
base aislada `_test`, distinta de la aplicación, configurada con TEST_DATABASE_URL.
