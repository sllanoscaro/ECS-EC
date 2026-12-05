export const consumptionFormulas = {
  interval: 'Con medidor de intervalo, E = lectura convertida a kWh. Con contador acumulado, E = (lectura final − lectura inicial) convertida a kWh. El total calculado suma las categorías requeridas para ese intervalo.',
  block: 'Energía del bloque = suma de la energía de los intervalos contenidos por completo en el bloque.',
  sum: 'Consumo acumulado = suma de los valores de energía disponibles.',
  coverage: 'Cobertura (%) = duración con datos ÷ duración del bloque × 100.',
  dailyCoverage: 'Cobertura (%) = duración cubierta ÷ tiempo desde medianoche hasta el último cuarto de hora cerrado × 100.',
  dailyShare: 'Consumo de la categoría = suma de sus intervalos disponibles del día. Barra (%) = consumo de la categoría ÷ consumo total del día × 100. La barra queda vacía si falta el total o es cero, y su ancho máximo es 100 %.',
};
