import type { ComponentDetail } from '../../lib/api/costs';

export const costFormulas = {
  subtotal: 'Subtotal disponible = suma de los importes calculables del ciclo.',
  total: 'Costo completo = suma de todos los importes del ciclo, incluido el ajuste de redondeo cuando corresponde.',
  net: 'Subtotal neto = suma de los importes disponibles de los conceptos distintos de los impuestos separados.',
  energy: 'Cargo neto de energía = suma de los importes netos de los conceptos de energía del ciclo.',
  other: 'Otros cargos e impuestos = costo completo del ciclo − cargo neto de energía.',
  share: 'Participación (%) = energía de la categoría ÷ energía del medidor general × 100. La energía sin asignar es el total general menos la suma de las categorías. El ajuste de redondeo conserva el 100 %.',
  estimate: 'Costo estimado = cargo neto de energía × energía de la categoría ÷ energía del medidor general. El ajuste de redondeo conserva el total repartido.',
  calculated: 'Calculado comparable = suma de los importes calculados de los conceptos compatibles.',
  billed: 'Facturado comparable = suma de los importes facturados de los conceptos compatibles, ajustados a la misma base tributaria cuando corresponde.',
  difference: 'Diferencia = importe calculado − importe facturado en la misma base tributaria.',
  comparison: 'Diferencia = calculado comparable − facturado comparable. Diferencia (%) = diferencia ÷ valor absoluto del facturado comparable × 100. El porcentaje queda sin valor si la base facturada es cero.',
  maximum: 'Máximo del período de lectura = mayor potencia media entre los cuartos de hora elegibles del período de lectura. Potencia media (kW) = energía del cuarto de hora (kWh) ÷ 0,25 h.',
};

export function chargeBasisFormula(row: ComponentDetail): string | null {
  if (row.rule_id === 'exact_intervals') return 'Base (kWh) = suma de la energía del medidor general en los intervalos completos de cada tramo tarifario.';
  if (row.kind === 'demanda_punta') return 'Base (kW) = máximo leído en punta en el período atribuido a un mes con punta. Fuera de temporada se promedian los dos mayores máximos mensuales en punta de la temporada anterior.';
  if (row.kind === 'potencia_suministrada') return 'Base (kW) = promedio de los dos mayores máximos mensuales de potencia media de todas las horas en los 12 meses, incluido el mes facturado.';
  if (row.kind === 'impuesto') return 'Base (CLP) = suma de los importes netos de los conceptos gravados definidos por el perfil.';
  if (row.rule_id === 'cycle_once') return 'Base = 1 cargo por ciclo.';
  return null;
}

export function chargeAmountFormula(row: ComponentDetail): string {
  if (row.rule_id === 'captured_total_rounding') return 'Ajuste = total redondeado según el perfil − suma de los importes antes de redondear el total.';
  const amount = row.rule_id === 'exact_intervals'
    ? 'Importe = suma de (energía de cada tramo tarifario × precio por kWh del tramo).'
    : row.kind === 'impuesto' ? 'Impuesto = base gravada × tasa.' : 'Importe = base del cargo × precio unitario.';
  const basis = chargeBasisFormula(row);
  return [amount, basis, 'El perfil define el redondeo aplicable.'].filter(Boolean).join(' ');
}
