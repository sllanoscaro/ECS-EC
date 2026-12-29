/** Shared textual state for graph/table; numeric rows and diagnostics remain separate. */
import type { DetailResult, AggregateQueryResult } from "../../lib/api/consumption";
import { Icon } from '../identity/Icon';
import { instantLabel } from './format';
import { sourceModeLabel } from './historyFormat';

/** Explain transport, absence and incomplete evidence using static text and explicit retry action. */
export function QueryState({ loading, error, data, retry }: {
  loading: boolean; error: string | null; data: DetailResult | AggregateQueryResult | null; retry: () => void;
}) {
  if (loading) return <p role="status">Consultando consumo…</p>;
  if (error) return <div className="notice notice--error" role="alert"><Icon name="warning" /><p>{error}</p><button onClick={retry}>Reintentar</button></div>;
  if (!data) return null;
  const labels = { available: "Datos disponibles", no_meter: "Sin medidor", no_data: "Sin datos", incomplete: "Datos incompletos" };
  const timezone = data.period?.timezone ?? 'America/Santiago';
  const hasGaps = data.warnings.some(warning => warning.code === 'observed_gaps');
  // A period that includes today is only unfinished when every elapsed block has all its readings.
  const inProgress = 'blocks' in data && data.state === 'incomplete' && !data.diagnostics.length
    && data.blocks.every(block => block.coverage_state === 'complete' || block.temporal_state !== 'finished');
  if (inProgress && !data.warnings.length) return <section className="notice notice--quiet" aria-label="Estado del consumo"><p role="status">Período en curso: se completa a medida que llegan las lecturas.</p></section>;
  return <section className={data.state === 'available' && !data.warnings.length ? 'sr-only' : 'notice notice--warning'} aria-label="Estado del consumo"><Icon name="warning" /><p role="status">{hasGaps ? 'Datos incompletos' : labels[data.state]}</p>
    {data.warnings.map((warning, i) => <p key={i}>{warning.code === 'observed_gaps' ? 'Faltan lecturas en el período consultado.' : "message" in warning ? `${warning.message} (${warning.count})` : warning.detail}</p>)}
    {"blocks" in data && data.blocks.length === 0 && <p>Ningún bloque cabe completamente en el filtro. Se conserva el período seleccionado.</p>}
    {data.diagnostics.map((diagnostic, index) => <div key={index}>
      <p>{instantLabel(diagnostic.start, timezone)} → {instantLabel(diagnostic.end, timezone)}</p>
      {diagnostic.reason_code === "calculation_configuration_changed" ? <>
        <p>Cambió la configuración de cálculo dentro del intervalo</p>
        <ul>{diagnostic.configuration_segments.map((segment, i) => <li key={i}>{instantLabel(segment.start, timezone)} → {instantLabel(segment.end, timezone)} · {sourceModeLabel(segment.source_mode)} · Revisión {segment.category_revision} · Base: {segment.base_categories.join(", ")}
          {segment.basis_sources.length > 0 && <details className="cost-inline-details"><summary>Códigos de los medidores</summary>{segment.basis_sources.map(source => <span className="reference" key={source.category_id}>{source.category_id}: {source.source_id}</span>)}</details>}</li>)}</ul>
      </> : diagnostic.reason_code === "pending_incorporation" ? <p>Incorporación pendiente. Próxima fecha posible: {diagnostic.next_admissible_at ? instantLabel(diagnostic.next_admissible_at, timezone) : "Sin fecha disponible"}</p>
        : <p>Faltan datos de: {diagnostic.missing_categories.join(", ")}</p>}
    </div>)}
  </section>;
}
