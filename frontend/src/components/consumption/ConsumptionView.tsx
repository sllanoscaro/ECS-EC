/** Authenticated consumption container: one response drives both views and every filter stays explicit. */
"use client";
import { useEffect, useState } from "react";
import { consumptionApi, type Catalog, type CategoryId, type Period } from "../../lib/api/consumption";
import { SessionGuard } from "../identity/SessionProvider";
import { ConsumptionFilters } from './ConsumptionFilters';
import { useBuildingTimezone } from '../buildingTime';
import { EnergyChart } from "./EnergyChart";
import { EnergyTable } from "./EnergyTable";
import { QueryState } from "./QueryState";
import { useConsumptionQuery } from "./useConsumptionQuery";
import { PeriodMetrics } from './PeriodMetrics';
import { Icon } from '../identity/Icon';
import { availableDates, dayHours, periodBounds, periodKind, periodLabel, type PeriodKind } from './periods';
import { wallValue } from './wallTime';
import { FormulaInfo } from '../FormulaInfo';
import { consumptionFormulas } from './formulas';

/** Load catalog only at runtime; the guard unmounts all private state when the session changes. */
export function ConsumptionView() {
  return <SessionGuard permission="consumption.read"><ConsumptionContent /></SessionGuard>;
}

/** Name the consulted period; a partial day also shows its hours. */
function periodTitle(kind: PeriodKind, period: Period): string {
  const label = periodLabel(kind, wallValue(period.start).slice(0, 10));
  if (kind !== 'day') return label;
  const hours = dayHours(wallValue(period.start).slice(0, 10), period.timezone);
  const start = hours.findIndex(hour => hour.value === period.start), end = hours.findIndex(hour => hour.value === period.end);
  return start <= 0 && end === hours.length - 1 ? label : `${label}, ${hours[start]?.label} a ${hours[end]?.label}`;
}

/** Own the last valid period/category and render a single response shared by the metrics, chart and table. */
function ConsumptionContent() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [category, setCategory] = useState<CategoryId>("CAT-01");
  const [period, setPeriod] = useState<Period | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [kind, setKind] = useState<PeriodKind>('week');
  useBuildingTimezone(catalog?.timezone);
  useEffect(() => {
    /** Ignore catalog responses after unmount or retries and retain a previously selected period. */
    let active = true;
    const controller = new AbortController();
    setCatalogError(false);
    void consumptionApi.catalog(controller.signal).then(value => {
      if (active) { setCatalog(value); setPeriod(previous => previous ?? periodBounds('week', availableDates(value).last, value.timezone) ?? value.default_period); }
    }).catch(() => { if (active) setCatalogError(true); });
    return () => { active = false; controller.abort(); };
  }, [catalogAttempt]);
  const query = useConsumptionQuery(category, period, consumptionApi.detail, periodKind(kind).granularity);
  if (catalogError) return <div className="notice notice--error" role="alert"><Icon name="warning" />No se pudo cargar el catálogo.<button onClick={() => { setCatalogAttempt(value => value + 1); }}>Reintentar catálogo</button></div>;
  if (!catalog || !period) return <p role="status">Cargando catálogo…</p>;
  const selected = catalog.categories.find(item => item.id === category)!;
  return <>
    <div className="consumption-toolbar"><p>En esta sección, puedes consultar el registro histórico del consumo eléctrico del edificio</p><button disabled={query.loading} onClick={query.retry}><Icon name="refresh" />Actualizar</button></div>
    <ConsumptionFilters catalog={catalog} category={category} kind={kind} apply={(nextCategory, nextKind, nextPeriod) => { setKind(nextKind); setCategory(nextCategory); setPeriod(nextPeriod); query.retry(); }} />
    <QueryState loading={query.loading} error={query.error} data={query.data} retry={query.retry} />
    {query.data && <>
      <PeriodMetrics data={query.data} />
      <section className="panel chart-panel"><h2 aria-label="Consumo energético en el intervalo solicitado">Consumo energético en el intervalo solicitado<FormulaInfo label="Consumo en el gráfico" formula={"blocks" in query.data ? consumptionFormulas.block : consumptionFormulas.interval} /></h2><p className="section-description">{selected.name} · {periodTitle(kind, period)} · kWh {periodKind(kind).detail}</p>
      <EnergyChart presentation="consumption" rows={"rows" in query.data ? query.data.rows : []} blocks={"blocks" in query.data ? query.data.blocks : undefined} granularity={"blocks" in query.data ? query.data.granularity : undefined} timezone={period.timezone} categoryId={category} period={period} /></section>
      <section className="panel values-panel"><h2>Valores del período</h2><p className="section-description">{"rows" in query.data ? `${query.data.rows.length} lecturas disponibles` : `Energía sumada ${periodKind(kind).detail}`}</p>
      <EnergyTable compact rows={"rows" in query.data ? query.data.rows : []} blocks={"blocks" in query.data ? query.data.blocks : undefined} granularity={"blocks" in query.data ? query.data.granularity : undefined} timezone={period.timezone} categoryId={category} /></section>
    </>}
  </>;
}
