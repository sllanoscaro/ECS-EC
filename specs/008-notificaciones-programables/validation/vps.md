# Correo y enlaces en el servidor real

**2026-12-31 (UTC): 008:T091 verificada** en el [servidor de prueba](../../009-fundaciones-plataforma/validation/vps.md),
con la versión 0949053 y Brevo como relay. El correo se envió solo a la cuenta de Administrador
técnico, con aprobación de su titular. No se registran direcciones, dominio ni credenciales.

## Transporte

| Comprobación | Resultado |
| --- | --- |
| Configuración activa | `smtp_produccion`, puerto 587, STARTTLS |
| Conexión con el transporte de la aplicación | TLSv1.3 y autenticación aceptada, 235 |
| Mismo relay con un nombre que no es el suyo | Rechazado: `SSLCertVerificationError` |
| Resumen creado por una regla diaria | Programado 04:04:00Z; aceptado al primer intento 04:04:04Z |
| Estado mostrado | `aceptada`, `smtp_produccion`, sin afirmar recepción ni lectura |
| Llegada | Confirmada por el titular de la cuenta |

La regla quedó pausada después del envío.

## Enlaces desde otra red

El titular abrió el correo en un teléfono con datos móviles, sin Wi-Fi. El registro del servidor
muestra la misma secuencia.

| Enlace o acción | Resultado |
| --- | --- |
| Enlace a la entrega, sin sesión | 401, página de ingreso y retorno a la entrega después de ingresar |
| La misma entrega con la cuenta de Operador | 404: pertenece a la cuenta de Administrador |
| Enlace al historial con la cuenta de Operador | 200, sin opción de configurar reglas |
| Entrega con la cuenta de Administrador | 200 |

## Fallas encontradas

- **Ningún correo real podía enviarse.** Con Python 3.14, STARTTLS verifica el nombre del relay,
  pero la conexión diferida no lo guardaba. El primer intento, a las 03:08Z, terminó `fallida` con
  `configuracion_correo_no_valida`. Corregido antes de esta comprobación, con una prueba que usa
  una conversación STARTTLS real.
- **El enlace pasaba una vez por HTTP.** Al agregar la barra final, la aplicación redirigía a
  `http://` y el proxy volvía a HTTPS. No viajaban cookies, porque son `Secure`, pero sí el
  identificador de la entrega. La redirección ahora es relativa.
- **Un enlace ajeno ocultaba el historial propio.** El 404 se mostraba como un error general. Ahora
  se explica la falta de acceso y se conserva el historial.

Las dos últimas correcciones tienen pruebas automáticas y se instalaron en el servidor el mismo día, con la versión 3813ed4.

## Límites

- Brevo reemplaza el remitente por una dirección suya mientras no haya un dominio propio
  autorizado. Para el uso definitivo hace falta un subdominio de la empresa.
- La aceptación del relay no acredita por sí sola la llegada ni la lectura.
