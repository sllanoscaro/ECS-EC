# Consumo en el servidor real

**2026-12-30 (UTC): 001:T060 verificada** en el [servidor de prueba](../../009-fundaciones-plataforma/validation/vps.md),
con la versión 101b973. Los datos son [simulados](../../../deploy/demo/README.md#datos-simulados-en-un-servidor-de-prueba)
y están marcados como tales. No se registraron contraseñas ni direcciones.

## Consulta con el equipo de desarrollo apagado

El usuario consultó desde un celular; indicó usar datos móviles. Las horas del equipo salen
del registro de eventos de Windows y las consultas, del registro de la aplicación.

| Hora (UTC) | Hecho |
| --- | --- |
| 01:52:34 | El equipo de desarrollo se apaga |
| 01:53:57 | Ingresa el Administrador técnico |
| 01:54:45 y 01:55:22 | Consulta noviembre de iluminación interior y exterior: 200 |
| 01:55:59 | Ingresa el Operador |
| 01:56:16 | Consulta noviembre de iluminación exterior: 200 |
| 01:56:24 | Cierra la sesión; la consulta siguiente responde 401 |
| 01:56:36 | El equipo de desarrollo vuelve a encender |

El usuario leyó 5749 kWh en iluminación exterior con ambos perfiles.

## Mismas categorías, kWh y zona

Energía de noviembre de 2026, con días del edificio en `America/Santiago`. Cada categoría
tiene cobertura del 100 % y 2880 registros.

| Categoría | Base de datos y consulta de ambos perfiles (kWh) | Leído en el celular (kWh) |
| --- | --- | --- |
| Consumo total | 88567.832 | 88567 |
| Climatización y agua caliente | 34655.990 | 34656 |
| Iluminación exterior | 5749.170 | 5749 |
| Iluminación interior | 14351.317 | 14351 |
| Enchufes | 18746.341 | 18746 |
| Agua y saneamiento | 3652.131 | 3652 |
| Ascensores | 8520.197 | 8520 |

Las siete categorías se leyeron en el celular con el Administrador técnico entre 01:42 y 01:46,
con el equipo aún encendido. Con el equipo apagado se repitieron solo las consultas de la primera
tabla. La primera anotación de iluminación exterior fue 5740; al repetirla se leyó 5749.

Sin sesión, el catálogo y el dashboard responden 401. La
[validación de accesos](../../006-acceso-usuarios-rbac/validation/vps.md) detalla permisos y HTTPS.

## Límites

Los medidores físicos, la recepción desde un PAS600 real y las pruebas con personas
(001:T059) no forman parte de esta validación.
