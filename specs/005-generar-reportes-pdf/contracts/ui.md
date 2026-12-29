# Contrato de interfaz: Reportes PDF

Página estática `/reportes/`, accesible a Operador/Administrador técnico autorizados. La API protege cada operación; el HTML exportado no contiene datos privados ni ofrece administración técnica.

## Selección y progreso

Selector diario, mensual o anual con los campos correspondientes. El desplegable de año ofrece los años admitidos hasta el año en curso en la zona del edificio. El informe indica si el período sigue en curso. No controles de formato, tamaños de letra ni secciones omitibles.

Crear conserva selección durante espera, error y reintento. Estados distinguibles: selección incompleta, pendiente/generando, generado con descarga, fallo funcional y sesión vencida. Errores por campo son comprensibles y accesibles mediante etiquetas, foco y teclado. No convertir una respuesta fallida en lista vacía ni volver a generar al repetir una descarga.

`?reporte=<uuid>` selecciona un resultado mediante consulta autenticada, compatible con exportación estática. Ante sesión vencida, ingreso normal con retorno a ruta local segura. Enlaces funcionales no conceden acceso público a PDF.

## Documento de una página

- A4 vertical al 100 %, márgenes de 10 mm y texto >=10 pt, incluida cada nota/eje/leyenda.
- El encabezado ejecutivo muestra el edificio, el período en formato calendario y el corte local. Al pie figuran ECS-EC, la fecha de emisión y la zona horaria. La referencia corta se conserva en las propiedades del PDF.
- El consumo total y su cobertura aparecen primero. Las seis categorías restantes se identifican con nombres cotidianos y se comparan con barras en la misma escala, valores en kWh, cobertura y estado. Las notas explican la base del total y los cambios de medición por tramo. Los medidores se distinguen por orden de aparición, sin mostrar sus identificadores internos.
- Evolución CAT-01 por horas/días/meses según escala. Todos los bloques permanecen, etiquetas se espacian para lectura; no interpolar vacíos, señalar detalle no disponible y desambiguar horas repetidas por desfase.
- Costos por cierre de ciclo con cantidad, alcance temporal de consumos y subtotal disponible/completitud, sin igualarlo al período de energía. Agrupar solo moneda/base compatibles.
- Contraste con los mismos pares y conceptos en ambos lados, cantidad de pares y diferencia calculado menos facturado; si no hay pares, indicar motivo.
- Cuando exista cálculo y boleta pero falte comparación de sus revisiones seleccionadas, mostrar «Contraste pendiente para estas revisiones». Ese ciclo no integra los importes ni el conteo del contraste agregado; sus importes disponibles conservan su alcance separado. Las diferencias pendientes no se presentan como cero.
- Calidad/procedencia: todas las limitaciones esenciales y origen simulado identificado. No enlaces indispensables para interpretar el documento sin conexión ni informe privado del simulador.

Las bandas tienen presupuesto y reflujo medido. La página agrupa las advertencias equivalentes con su alcance y utiliza fechas locales sin segundos o desfases salvo cuando el desfase distingue horas repetidas. Si el contenido esencial supera el espacio de una página, debe indicarse el fallo y conservarse la selección.

## Verificación de uso

SC-006: diez tareas con personas representativas, al menos nueve eligen período, descargan e identifican total/cobertura/situación de costos sin ayuda en <=2 minutos. Una suite E2E no sustituye esta evidencia. Abrir/interpretar el PDF descargado sin red forma parte de los casos de referencia.
