/** Semantic consumption table; diagnostics never become numeric rows and source evidence stays explicit. */
import { Fragment } from 'react';
import type { CategoryId, DetailRow, AggregateBlock, Granularity } from "../../lib/api/consumption";
import { FormulaInfo } from '../FormulaInfo';
import { coverageLabel, temporalLabel, sourceModeLabel, originInstant } from "./historyFormat";
import { energyLabel, instantLabel } from "./format";
import { shortInstant } from '../../lib/visual';
import { timezoneLabel } from '../fields/timezone';
import { dashboardDecimal } from './dashboardFormat';
import { consumptionFormulas } from './formulas';
import { blockTitle } from './periods';

/** Label each local calendar day once; full instants remain in row evidence and title attributes. */
function dayDivider(start: string, previous: string | undefined, timezone: string, columns: number) {
  const format = new Intl.DateTimeFormat('es-CL', { timeZone: timezone, dateStyle: 'full' });
  const day = format.format(new Date(start));
  if (previous && format.format(new Date(previous)) === day) return null;
  return <tr className="consumption-day-divider"><th scope="rowgroup" colSpan={columns}>{day}</th></tr>;
}

/** State coverage briefly; the exact durations stay in the row evidence. */
function shortCoverage(block: AggregateBlock): string {
  const state = block.temporal_state === 'finished' ? '' : ` · ${temporalLabel(block)}`;
  if (block.coverage_state === 'no_data') return `Sin datos${state}`;
  const percent = dashboardDecimal(block.coverage_percent);
  return `${block.coverage_state === 'complete' ? '100' : percent === '100,0' ? '<100' : percent} %${state}`;
}

/** One line per hour, day or month, with the grouping evidence folded inside each line. */
function BlockTable({ blocks, granularity, timezone }: { blocks: readonly AggregateBlock[]; granularity: Granularity; timezone: string }) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label="Valores del período"><table className="consumption-table consumption-table--blocks"><caption className="sr-only">Energía eléctrica agrupada · kWh</caption>
    <thead><tr><th scope="col">{{ hour: 'Hora', day: 'Día', month: 'Mes', year: 'Año', detail: 'Período' }[granularity]}</th><th scope="col" className="numeric" aria-label="Energía (kWh)">Energía<FormulaInfo label="Energía del bloque" formula={consumptionFormulas.block} /></th><th scope="col" aria-label="Cobertura">Cobertura<FormulaInfo label="Cobertura por bloque" formula={consumptionFormulas.coverage} /></th><th scope="col">Origen</th></tr></thead>
    <tbody>{blocks.map((block, index) => <Fragment key={block.start}>{granularity === 'hour' && dayDivider(block.start, blocks[index - 1]?.start, timezone, 4)}<tr>
      <td title={block.start}>{blockTitle(block, granularity, timezone)}</td><td className="numeric" title={block.energy_kwh ?? undefined}>{block.energy_kwh === null ? '—' : `${dashboardDecimal(block.energy_kwh)} kWh`}</td><td>{shortCoverage(block)}</td>
      <td><details><summary>{sourceModeLabel(block.source_mode)}</summary><div className="row-evidence"><p>{coverageLabel(block)}</p>
        {block.provenance_segments.map((segment, i) => <p key={i}><time dateTime={segment.start} title={segment.start}>{originInstant(segment.start, timezone)}</time> → <time dateTime={segment.end} title={segment.end}>{originInstant(segment.end, timezone)}</time> · {sourceModeLabel(segment.source_mode)} · Código del medidor: {segment.source_id ?? 'No aplica'} · Base: {segment.base_categories.join(', ') || 'No aplica'} · Revisión {segment.category_revision}</p>)}
        {block.warnings.map((warning, i) => <p key={i}>{warning.detail}</p>)}</div></details></td>
    </tr></Fragment>)}</tbody></table></div>;
}

/** Render exact incorporated rows and their historical origin using the same formatters as the SVG. */
export function EnergyTable({ rows, blocks, timezone, categoryId, granularity, compact = false }: { compact?: boolean; granularity?: Granularity; blocks?: readonly AggregateBlock[]; rows: readonly DetailRow[]; timezone: string; categoryId: CategoryId }) {
  if (compact && !blocks) return <div className="table-scroll" tabIndex={0} role="region" aria-label="Valores del período"><table className="consumption-table"><caption className="sr-only">Energía eléctrica por intervalo · kWh</caption><thead><tr><th>Inicio</th><th>Fin</th><th className="numeric" aria-label="Energía (kWh)">Energía (kWh)<FormulaInfo label="Energía por intervalo" formula={consumptionFormulas.interval} /></th><th>Origen</th></tr></thead><tbody>{rows.map((row, index) => <Fragment key={row.record_id}>{dayDivider(row.start, rows[index - 1]?.start, timezone, 4)}<tr><td title={row.start}>{shortInstant(row.start, timezone, true)}</td><td title={row.end}>{shortInstant(row.end, timezone, true)}</td><td className="numeric" title={row.energy_kwh}>{dashboardDecimal(row.energy_kwh)} kWh</td><td><details><summary>{row.origin.kind === 'measured' ? 'Medido' : 'Calculado'}</summary><div className="row-evidence"><p><time dateTime={row.start} title={row.start}>{originInstant(row.start, timezone)}</time> → <time dateTime={row.end} title={row.end}>{originInstant(row.end, timezone)}</time></p><p>Configuración: {row.configuration_revision} · Revisión: {row.category_revision}</p>{row.origin.kind === 'measured' ? <><p>Código del medidor: {row.origin.source_id}</p><p>Original: {row.origin.original_value} {row.origin.original_unit}</p></> : <><p>Total calculado de las categorías presentes · Base: {row.origin.base_categories.join(', ')}</p><p>La base parcial no garantiza cubrir todas las cargas del edificio.</p>{row.origin.contributions.map(part => <p key={part.measurement_id}>{part.category_id}: {energyLabel(part.energy_kwh)} · <time dateTime={part.start} title={part.start}>{originInstant(part.start, timezone)}</time> → <time dateTime={part.end} title={part.end}>{originInstant(part.end, timezone)}</time> · Código del medidor: {part.source_id} · Código de la lectura: {part.measurement_id}, revisión {part.measurement_revision}</p>)}</>}</div></details></td></tr></Fragment>)}</tbody></table>{!rows.length && <p className="empty-state">Sin lecturas para este período.</p>}</div>;
  if (compact && blocks) return <BlockTable blocks={blocks} granularity={granularity ?? 'detail'} timezone={timezone} />;
  if (blocks) return <table>
    <caption>Energía eléctrica agrupada · kWh · {timezoneLabel(timezone)}</caption>
    <thead><tr><th scope="col">Desde</th><th scope="col">Hasta</th><th scope="col" aria-label="Energía (kWh)">Energía (kWh)<FormulaInfo label="Energía del bloque" formula={consumptionFormulas.block} /></th><th scope="col" aria-label="Cobertura">Cobertura<FormulaInfo label="Cobertura por bloque" formula={consumptionFormulas.coverage} /></th><th scope="col">Situación temporal</th><th scope="col">Procedencia</th></tr></thead>
    <tbody>{blocks.map(block => <tr key={block.start}>
      <td title={block.start}>{instantLabel(block.start, timezone)}</td><td title={block.end}>{instantLabel(block.end, timezone)}</td>
      <td>{block.energy_kwh === null ? '—' : energyLabel(block.energy_kwh)}</td>
      <td>{coverageLabel(block)} · {block.coverage_state === 'no_data' ? 'Sin datos' : block.coverage_state === 'incomplete' ? 'Incompleto' : 'Completo'}</td>
      <td>{temporalLabel(block)}</td><td>{sourceModeLabel(block.source_mode)}<ul>{block.provenance_segments.map((segment, i) => <li key={i}>
        {instantLabel(segment.start, timezone)} → {instantLabel(segment.end, timezone)} · {sourceModeLabel(segment.source_mode)} · Código del medidor: {segment.source_id ?? 'No aplica'} · Base: {segment.base_categories.join(', ') || 'No aplica'} · Revisión {segment.category_revision}
        {segment.basis_sources.map(source => <span key={source.category_id}> · {source.category_id}: {source.source_id}</span>)}
      </li>)}</ul>{block.warnings.map((warning, i) => <p key={i}>{warning.detail}</p>)}</td>
    </tr>)}</tbody>
  </table>;
  return <table>
    <caption>Energía eléctrica por intervalo · kWh · {timezoneLabel(timezone)}</caption>
    <thead><tr><th scope="col">Desde</th><th scope="col">Hasta</th><th scope="col" aria-label="Energía (kWh)">Energía (kWh)<FormulaInfo label="Energía por intervalo" formula={consumptionFormulas.interval} /></th><th scope="col">Procedencia</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.record_id}>
      <td>{instantLabel(row.start, timezone)}</td><td>{instantLabel(row.end, timezone)}</td><td>{energyLabel(row.energy_kwh)}</td>
      <td>{row.origin.kind === "measured" ? <>
        <p>{categoryId === "CAT-01" ? "Total medido" : "Medición"}</p><p>Código del medidor: {row.origin.source_id}</p><p>Original: {row.origin.original_value} {row.origin.original_unit}</p>
      </> : <>
        <p>Total calculado de las categorías presentes</p><p>Base: {row.origin.base_categories.join(", ")}</p>
        <p>La base parcial no garantiza cubrir todas las cargas del edificio.</p>
        <ul>{row.origin.contributions.map(part => <li key={part.measurement_id}>
          {part.category_id}: {energyLabel(part.energy_kwh)} · {instantLabel(part.start, timezone)} → {instantLabel(part.end, timezone)} ·
          Código del medidor: {part.source_id} · Código de la lectura: {part.measurement_id}, revisión {part.measurement_revision} · Revisión de categoría: {part.category_revision}
        </li>)}</ul>
      </>}
        <p>Configuración: {row.configuration_revision} · Revisión de categoría: {row.category_revision}</p>
      </td>
    </tr>)}</tbody>
  </table>;
}
