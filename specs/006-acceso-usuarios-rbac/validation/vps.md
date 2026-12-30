# Acceso en el servidor real

**2026-12-30 (UTC): 006:T086 verificada** en el [servidor de prueba](../../009-fundaciones-plataforma/validation/vps.md),
con la versión 101b973 y desde un equipo en otra red. El usuario creó las cuentas e ingresó
él mismo; las contraseñas no se registraron. Los datos de consumo son
[simulados](../../../deploy/demo/README.md#datos-simulados-en-un-servidor-de-prueba) y están marcados como tales.

## Permisos por perfil

Todas las respuestas de esta tabla llevaron `Cache-Control: no-store`.

| Operación | Sin sesión | Operador | Administrador técnico |
| --- | --- | --- | --- |
| Consumo: catálogo, dashboard y siete categorías | 401 | 200 | 200 |
| Costos: ciclos, boletas e historial | 401 en ciclos | 200 | 200 |
| Generar un PDF con sesión y CSRF válidos | — | 202 | 202 |
| Consultar y descargar un PDF | 401 | 200 | 200 |
| Entregas de notificaciones | — | 200 | 200 |
| Leer configuración de consumo, reglas, usuarios e historial administrativo | 401 | 403 | 200 |
| Leer suministro y perfiles de costos | — | 403 | 404 y 200: aún sin suministro |
| Cambiar configuración, costos, reglas o usuarios | — | 403 | No se probó, para no alterar el servidor |

Los totales de noviembre de 2026 de las siete categorías fueron iguales en la base de datos,
en ambos perfiles y en el PDF: 88.567,832 kWh en CAT-01. Ambos perfiles descargaron el mismo
archivo, con igual SHA-256. El Operador también generó y descargó un PDF diario.

## Frontera HTTPS y sesión

| Comprobación | Resultado |
| --- | --- |
| Operador antes de renovar su contraseña inicial | 403 `password_change_required` en consumo, PDF y usuarios |
| Cookie previa al ingreso | `Secure`, `HttpOnly`, `SameSite=lax` |
| Cookie de sesión | No accesible desde JavaScript en ambos perfiles |
| Descarga por HTTP, con y sin `X-Forwarded-Proto: https` falso | 308 a HTTPS, sin cookie ni datos |
| Ingreso con `Origin` ajeno, con `Referer` ajeno y sin ninguno | 403 `origin_invalid` |
| Generar un PDF con sesión y sin CSRF | 403 `csrf_invalid` |
| Aplicación y base de datos fuera del proxy | Puertos 8000 y 5432 sin respuesta desde fuera |

## Límites

- El atributo `Secure` se observó en la cookie previa. La de sesión la emite la misma función
  (`set_context_cookie`): ejecutada en el servidor con su configuración y un valor de prueba,
  devolvió `Secure`. No se capturó la cabecera de un ingreso real, para no exponer la sesión.
- El acceso con el equipo de desarrollo apagado corresponde a 001:T060.
- Tiempos y facilidad de uso con personas corresponden a 006:T085.
