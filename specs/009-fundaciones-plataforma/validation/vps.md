# Validación VPS pendiente

2026-11-02: el usuario indicó expresamente dejar esta validación pendiente porque no hay
entorno VPS disponible. T022 permanece sin marcar. La preparación está documentada en
[operación](../../../deploy/README.md#preparación-vps).

No se verificaron dominio/DNS, certificado HTTPS/renovación, URL pública, zona real,
secretos externos, firewall, recursos, persistencia ni restauración de VPS. Los valores
locales sintéticos no se presentan como configuración real. SMTP pertenece a spec-008
y el acceso técnico/aislamiento a spec-007.

2026-12-29: se prepararon los [archivos para el servidor](../../../deploy/README.md#archivos-para-el-servidor):
HTTPS, reinicio automático y respaldo diario. `deploy/tests/production_smoke.sh` los
comprueba en CI (Ubuntu24.04) con claves sintéticas, un dominio `.localhost` y su CA
privada: redirección, cookie Secure, rechazo de peticiones que evitan el proxy, respaldo
restaurado con la misma versión de esquema, rotación, y vuelta tras detener los procesos y
reiniciar Docker. **T022 sigue pendiente**: nada de esto se ejecutó en el servidor real.
