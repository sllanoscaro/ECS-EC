/** Paginated004 financial history: fixed-cutoff server selections drive both the evolution chart and table. */
"use client";
import { useEffect, useState, type FormEvent } from "react";
import { costsApi, financialApi, type CalculationDetail, type ComparisonDetail, type CyclePage } from "../../lib/api/costs";
import { CostChart } from "./CostChart";
import { ComparisonTable } from "./ComparisonTable";
import { FormulaInfo } from '../FormulaInfo';
import { readableDecimal } from '../../lib/visual';
import { cycleBoundary, cycleDate, money, signedMoney } from './presentation';
import { costFormulas } from './formulas';

const sufficiencyLabels: Record<CalculationDetail['sufficiency'], string> = {
  completo: 'Evidencia completa', parcial: 'Evidencia parcial', no_calculable: 'No calculable',
};

/** Filter actual cycles without creating reports/calculations or prorating monthly charges into smaller periods. */
export function CostHistory({ onSelect }: { onSelect: (value: CalculationDetail) => void }) {
  const [draft, setDraft] = useState({ from: "", to: "" });
  const [filters, setFilters] = useState<Record<string,string>>({});
  const [page, setPage] = useState<CyclePage | null>(null);
  const [cursor, setCursor] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState<ComparisonDetail | null>(null);
  useEffect(() => {
    /** Invalidate a previous filter immediately; abort and discard responses after another selection or session unmount. */
    let active = true; const controller = new AbortController(); setPage(null); setError("");
    void costsApi.history({ ...filters, ...(cursor ? { cursor } : {}) }, controller.signal).then(value => { if (active) setPage(value); })
      .catch(() => { if (active) setError("No se pudo consultar el historial. Revise el período y reintente."); });
    return () => { active = false; controller.abort(); };
  }, [filters, cursor, attempt]);
  function submit(event: FormEvent) {
    /** Keep invalid draft correction local; the server validates all explicit offsets and interval bounds. */
    event.preventDefault(); setPage(null); setComparison(null); setCursor("");
    setFilters(Object.fromEntries(Object.entries(draft).filter(([,value]) => Boolean(value))));
  }
  async function historical(id: string) {
    /** Open a stable historical comparison as historical, never as the selected cycle's current pair. */
    try { setComparison(await financialApi.comparison(id)); }
    catch { setError("No se pudo consultar la comparación histórica."); }
  }
  return <section className="cost-history" aria-label="Historial de costos">
    <form onSubmit={submit}><label>Desde (con zona horaria)<input id="cost-history-from" placeholder="Ej. 2026-10-01T00:00Z" value={draft.from} onChange={event => { setDraft(old => ({ ...old, from: event.target.value })); }} /></label>
      <label>Hasta (con zona horaria)<input id="cost-history-to" placeholder="Ej. 2026-11-01T00:00Z" value={draft.to} onChange={event => { setDraft(old => ({ ...old, to: event.target.value })); }} /></label><button id="cost-history-submit" className="primary-button" type="submit">Consultar historial de costos</button></form>
    {error && <p className="notice notice--error" role="alert">{error}<button onClick={() => { setAttempt(value => value + 1); }}>Reintentar historial</button></p>}
    {!page && !error && <p className="loading-state" role="status">Consultando historial…</p>}
    {page && <><p className="section-description">Corte del historial · <time dateTime={page.cutoff_at} title={page.cutoff_at}>{cycleDate(page.cutoff_at, "UTC", true)} UTC</time></p>{!page.items.length ? <p className="empty-state">Sin ciclos para el período solicitado.</p> : <>
      <div className="table-scroll" role="region" aria-labelledby="cost-cycle-caption" tabIndex={0}><table className="cost-history-table">
        <caption id="cost-cycle-caption">Importes por ciclo · CLP</caption>
        <thead><tr><th>Ciclo y revisión</th>
          <th className="numeric">Subtotal disponible<FormulaInfo label="Subtotal disponible del historial" formula={costFormulas.subtotal} /></th>
          <th className="numeric">Costo completo<FormulaInfo label="Costo completo del historial" formula={costFormulas.total} /></th>
          <th>Contraste con boleta<FormulaInfo label="Contraste del historial" formula={costFormulas.comparison} /></th>
        </tr></thead>
        <tbody>{page.items.map(cycle => {
          const calculation = cycle.calculation;
          return <tr key={cycle.id}>
            <th scope="row">
              <time dateTime={cycle.start_at} title={cycle.start_at}>{cycleBoundary(cycle.start_at, cycle.end_at, cycle.timezone)}</time> – <time dateTime={cycle.end_at} title={cycle.end_at}>{cycleBoundary(cycle.end_at, cycle.start_at, cycle.timezone)}</time>
              <small>{cycle.timezone}</small>
              {calculation ? <>
                <small>{calculation.temporal_state === 'cerrado' ? 'Ciclo cerrado' : 'Ciclo en curso'} · {calculation.execution_state === 'fallido' ? 'Cálculo fallido' : 'Cálculo completado'} · {sufficiencyLabels[calculation.sufficiency]}</small>
                <button data-testid={`history-calculation-${calculation.id}`} onClick={() => onSelect(calculation)}>Consultar cálculo {calculation.revision}</button>
              </> : <small>Sin cálculo</small>}
            </th>
            <td className="numeric"><span className="cost-mobile-label">Subtotal disponible<FormulaInfo label="Subtotal disponible del historial" formula={costFormulas.subtotal} /></span>{money(calculation?.available_subtotal)}</td>
            <td className="numeric"><span className="cost-mobile-label">Costo completo<FormulaInfo label="Costo completo del historial" formula={costFormulas.total} /></span>{money(calculation?.complete_total)}</td>
            <td><span className="cost-mobile-label">Contraste con boleta<FormulaInfo label="Contraste del historial" formula={costFormulas.comparison} /></span>{cycle.comparison_status === "available" && cycle.comparison ? <>
              <strong>{signedMoney(cycle.delta_amount)}</strong>
              <small>{cycle.delta_percent === null ? "Porcentaje no aplicable" : `${readableDecimal(cycle.delta_percent)} %`}</small>
              <details className="cost-inline-details"><summary>Importes comparables</summary>
                <dl className="cost-facts">
                  <div><dt>Calculado<FormulaInfo label="Calculado comparable del historial" formula={costFormulas.calculated} /></dt><dd>{money(cycle.comparison.comparable_calculated)}</dd></div>
                  <div><dt>Facturado<FormulaInfo label="Facturado comparable del historial" formula={costFormulas.billed} /></dt><dd>{money(cycle.comparison.comparable_billed)}</dd></div>
                </dl>
              </details>
            </> : cycle.comparison_status === "no_bill" ? "Sin boleta registrada" : cycle.comparison_status === "no_calculation" ? "Sin cálculo" : "Contraste pendiente para estas revisiones"}
              {cycle.historical_comparisons?.map(reference => <button key={reference.id} title={reference.id} onClick={() => { void historical(reference.id); }}>Ver contraste histórico {reference.revision}</button>)}
            </td>
          </tr>;
        })}</tbody></table></div>
      <details className="cost-inline-details"><summary>Ver evolución de los costos</summary><CostChart series={page.items} /></details>
      </>}
      {page.next_cursor && <button onClick={() => { setPage(null); setCursor(page.next_cursor!); }}>Siguiente página de ciclos</button>}
      {cursor && <button onClick={() => { setPage(null); setCursor(""); }}>Primera página de ciclos</button>}
    </>}
    {comparison && <><h3>Comparación histórica seleccionada</h3><ComparisonTable comparison={comparison} /></>}
  </section>;
}
