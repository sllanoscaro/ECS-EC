/** One shared metric strip describes only the applied period and its available source values. */
import type { DetailResult, AggregateQueryResult, Granularity } from '../../lib/api/consumption';
import { FormulaInfo } from '../FormulaInfo';
import { dashboardDecimal } from './dashboardFormat';
import { consumptionFormulas } from './formulas';
import { periodMetrics } from './periodStatistics';

const groupNames: Partial<Record<Granularity, [string, string]>> = { hour: ['hora', 'Horas'], day: ['día', 'Días'], month: ['mes', 'Meses'], year: ['año', 'Años'] };

/** Present five parallel metrics; missing data remains explicit and original values remain intact. */
export function PeriodMetrics({ data }: { data: DetailResult | AggregateQueryResult }) {
  const grouped = 'blocks' in data;
  const metrics = periodMetrics(grouped ? data.blocks : data.rows);
  const [unit, units] = grouped ? groupNames[data.granularity] ?? ['bloque', 'Bloques'] : ['intervalo', 'Intervalos'];
  // A block still in progress would look like the lowest consumption, so extremes and mean compare complete blocks.
  const complete = grouped ? data.blocks.filter(block => block.coverage_state === 'complete') : [];
  const compared = complete.length ? periodMetrics(complete) : metrics;
  const scope = complete.length ? ` entre los bloques completos (${units.toLowerCase()} con todas sus lecturas)` : '';
  const countLabel = `${units} con datos`;
  const items = [
    { label: 'Consumo máximo', value: compared.maximum, formula: `Máximo = mayor valor de energía disponible${scope}.` },
    { label: 'Consumo mínimo', value: compared.minimum, formula: `Mínimo = menor valor de energía disponible${scope}.` },
    { label: `Media por ${unit}`, value: compared.mean, formula: `Media = suma de los valores de energía disponibles ÷ número de ${units.toLowerCase()} con datos${scope}.` },
    { label: 'Consumo acumulado', value: metrics.sum, formula: consumptionFormulas.sum },
  ];
  return <section className="panel period-metrics" aria-label="Métricas del período consultado">
    <dl>{items.map(item => <div key={item.label}><dt>{item.label}<FormulaInfo label={item.label} formula={item.formula} /></dt><dd title={item.value ?? undefined}>{item.value === null ? '—' : <>{dashboardDecimal(item.value)} <span>kWh</span></>}</dd></div>)}
      <div><dt>{countLabel}<FormulaInfo label={countLabel} formula={`Conteo = 1 por cada ${unit} con un valor de energía, incluido 0 kWh.`} /></dt><dd>{metrics.count.toLocaleString('es-CL')}</dd></div>
    </dl>
  </section>;
}
