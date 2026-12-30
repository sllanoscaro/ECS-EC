# Referencias independientes del formato PAS600 (003:T003)

## Fuente

| Dato | Valor |
| --- | --- |
| Documento | EcoStruxure Panel Server, guía de usuario, DOCA0172EN-22, octubre de 2026 |
| Origen | [Sitio oficial de Schneider Electric](https://www.productinfo.schneider-electric.com/ecostruxurepanelserverguide/doca0172-ecostruxure-panel-server-user-guide/English/Panel-Server-User-Guide-DOCA0172EN-22.pdf), descargado el 2026-12-29 |
| Tamaño y SHA-256 | 24.619.352 bytes, `0aee54c939aee5af71b8c5aabb63bbb1a2bb89e8588eaaa3c0f503ba4c2b0cc9` |
| Páginas | 133–134 (archivos CSV y JSON), 288 (tabla CSV), 289 (tabla JSON), 290 (ejemplo JSON) |

La revisión 22 sustituye a DOCA0172EN-19 por decisión del usuario del 2026-12-29: los
enlaces de las revisiones 19, 20 y 21 devuelven 404. El PDF no se guarda en el repositorio.
No hubo una copia de la 19 con la que comparar ambas revisiones.

## Archivos

| Archivo | Tomado de la guía | Propio de este repositorio |
| --- | --- | --- |
| `appendix-d-voltage.csv` | Encabezados, orden de filas, celdas vacías, tópicos, nombres de medida, modelo, período de 5 minutos y significado de Error 0/19 | Identidad del equipo, fechas, lecturas y cantidad de filas |
| `appendix-d-io.json` | Envoltura, nombres de campos, identificadores de series, estados y desplazamientos en milisegundos | Identidad del equipo, fechas, cantidad de registros y ubicación de `s: false` |
| `expected.json` | Hechos anteriores, anotados a mano | Caso de energía 100/104 kWh, que da 4 kWh |

Ninguno se generó con los serializadores del simulador. Tensión y entradas/salidas prueban
la estructura y no se admiten como energía. El caso 100/104 es sintético.

## Revisión visual del 2026-12-29

La hizo Claude sobre las páginas 288 y 289 convertidas en imagen y sobre la imagen original
de la página 290. No la ha repetido otra persona.

- Las filas 4 y 5 del CSV tienen tres celdas iniciales, no cuatro. La guía las imprime como
  un espacio entre comillas. El receptor rechazaba esa forma y se corrigió.
- Las filas 3 y 6 están vacías; los encabezados y su orden coinciden con el emisor.
- La envoltura JSON coincide con la del emisor, y `s: false` indica medida inválida.

## Límites

- La página 133 define la fecha del nombre con milisegundos, pero su ejemplo solo llega a los
  minutos. El receptor exige milisegundos: comprobarlo con un archivo del equipo real.
- Error 19 indica que al menos una medida de la fila es inválida. El receptor descarta toda la
  fila. Si el equipo publica energía junto a otras medidas, una falla ajena descartaría una
  lectura de energía válida: decidirlo con un archivo real.
- Los identificadores de los medidores instalados requieren su propia topología
  (`diagnostic_topology.txt`). La guía no prueba cómo cierra el equipo la sesión SFTP.

## Historial

El 2026-11-02 y el 2026-11-23 se buscó la revisión 19 sin éxito. Una copia alternativa
resultó ser la 20 (SHA-256 `707755c132e86b60b4b95c78461a19ecb9ee46777e122ac8d694bea8badc079f`)
y no se usó. El usuario autorizó entonces continuar con contratos locales.
