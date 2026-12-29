/** One shared metric strip describes only the applied period and its available source values. */
import type { DetailResult, AggregateQueryResult } from '../../lib/api/consumption';
import { FormulaInfo } from '../FormulaInfo';
import { dashboardDecimal } from './dashboardFormat';
import { consumptionFormulas } from './formulas';
import { periodMetrics } from './periodStatistics';

/** Present five parallel metrics; missing data remains explicit and original values remain intact. */
export function PeriodMetrics({ data }: { data: DetailResult | AggregateQueryResult }) {
  const grouped = 'blocks' in data;
  const metrics = periodMetrics(grouped ? data.blocks : data.rows);
  const countLabel = grouped ? 'Bloques con datos' : 'Intervalos con datos';
  const items = [
    { label: 'Consumo máximo', value: metrics.maximum, formula: 'Máximo = mayor valor de energía disponible.' },
    { label: 'Consumo mínimo', value: metrics.minimum, formula: 'Mínimo = menor valor de energía disponible.' },
    { label: grouped ? 'Media por bloque' : 'Media por intervalo', value: metrics.mean, formula: `Media = suma de los valores de energía disponibles ÷ número de ${grouped ? 'bloques' : 'intervalos'} con datos.` },
    { label: 'Consumo acumulado', value: metrics.sum, formula: consumptionFormulas.sum },
  ];
  return <section className="panel period-metrics" aria-label="Métricas del período consultado">
    <dl>{items.map(item => <div key={item.label}><dt>{item.label}<FormulaInfo label={item.label} formula={item.formula} /></dt><dd title={item.value ?? undefined}>{item.value === null ? '—' : <>{dashboardDecimal(item.value)} <span>kWh</span></>}</dd></div>)}
      <div><dt>{countLabel}<FormulaInfo label={countLabel} formula={`Conteo = 1 por cada ${grouped ? 'bloque' : 'intervalo'} con un valor de energía, incluido 0 kWh.`} /></dt><dd>{metrics.count.toLocaleString('es-CL')}</dd></div>
    </dl>
  </section>;
}
