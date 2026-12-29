/**004 invoice/contrast workspace; current exact-pair selection stays distinct from explicitly selected historical results. */
"use client";
import { useEffect, useState } from "react";
import { costsApi, financialApi, type BillDetail, type CalculationDetail, type ComparisonDetail, type Cycle } from "../../lib/api/costs";
import { BillEditor } from "./BillEditor";
import { ComparisonActions } from "./ComparisonActions";
import { ComparisonTable } from "./ComparisonTable";
import { money, signedMoney } from './presentation';
import { readableDecimal } from '../../lib/visual';
import { FormulaInfo } from '../FormulaInfo';
import { costFormulas } from './formulas';

/** Fetch immutable document references and current-cycle metadata; never create a comparison in an effect. */
export function FinancialPanel({ calculation, administrative }: { calculation: CalculationDetail; administrative: boolean }) {
  const [bills, setBills] = useState<BillDetail[]>([]);
  const [cycle, setCycle] = useState<Cycle | null>(null);
  const [explicit, setExplicit] = useState<ComparisonDetail | null>(null);
  const [edit, setEdit] = useState<BillDetail | null>(null);
  const [editingBill, setEditingBill] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);
  const [more, setMore] = useState<string | null>(null);
  useEffect(() => {
    /** Scope every completion to this selected calculation; guard unmount aborts private requests. */
    let active = true; const controller = new AbortController(); setBusy(true); setError(false);
    void Promise.all([financialApi.bills(calculation.cycle_id, controller.signal), costsApi.cycle(calculation.cycle_id, controller.signal)]).then(([documents, cycles]) => {
      if (active) { setBills([...documents.items]); setMore(documents.next_cursor); setCycle(cycles); setBusy(false); }
    }).catch(() => { if (active) { setError(true); setBusy(false); } });
    return () => { active = false; controller.abort(); };
  }, [calculation.cycle_id, attempt]);
  function savedBill(value: BillDetail) {
    /** Refresh current-pair status after a document revision while preserving the previous comparison as history. */
    setEdit(value); setExplicit(null); setAttempt(old => old + 1);
  }
  async function moreBills() {
    /** Append the next immutable page at its signed original cutoff instead of dropping old document revisions. */
    if (!more) return;
    try { const next = await financialApi.bills(calculation.cycle_id, undefined, more); setBills(old => [...old, ...next.items]); setMore(next.next_cursor); }
    catch { setError(true); }
  }
  const current = cycle?.calculation?.id === calculation.id && cycle.comparison_status === 'available'
    && cycle.comparison?.calculation_id === calculation.id && cycle.comparison.bill_revision_id === cycle.bill?.bill_revision_id ? cycle.comparison : null;
  if (!administrative) return <section className="panel cost-financial" aria-labelledby="cost-financial-title"><h2 id="cost-financial-title">Contraste con boleta</h2>
    {busy ? <p role="status" className="loading-state">Consultando boletas y contraste…</p> : error ? <p role="alert" className="notice notice--error">No se pudieron consultar las boletas.<button onClick={() => setAttempt(old => old + 1)}>Reintentar boletas</button></p> : <>
      {cycle?.calculation?.id !== calculation.id && <p className="section-description">Está consultando un cálculo histórico. Abra sus contrastes desde el historial de ciclos.</p>}
      {current ? <>
        <p className="section-description">Conceptos con bases compatibles · Contraste revisión {current.revision}</p>
        <dl className="cost-comparison-values"><div><dt>Calculado comparable<FormulaInfo label="Calculado comparable" formula={costFormulas.calculated} /></dt><dd>{money(current.comparable_calculated)}</dd></div><div><dt>Facturado comparable<FormulaInfo label="Facturado comparable" formula={costFormulas.billed} /></dt><dd>{money(current.comparable_billed)}</dd></div>
          <div><dt>Diferencia<FormulaInfo label="Diferencia con boleta" formula={costFormulas.comparison} /></dt><dd>{signedMoney(current.delta_amount)}{current.delta_percent !== null ? ` · ${current.delta_percent.startsWith('-') || /^0(?:\.0+)?$/.test(current.delta_percent) ? '' : '+'}${readableDecimal(current.delta_percent)} %` : ' · Porcentaje no aplicable'}</dd></div></dl>
        <p className="cost-footnote">El contraste solo incluye conceptos compatibles del mismo ciclo.</p>
        <p className="cost-payable">Total a pagar del documento <strong>{money(current.total_payable)}</strong></p>
        <details className="cost-inline-details"><summary>Ver detalle del contraste</summary><ComparisonTable comparison={current} /></details>
      </> : <p className="empty-state">{!bills.length ? 'Sin boleta registrada.' : cycle?.comparison_status === 'missing_for_selected_revisions' ? 'Contraste pendiente para estas revisiones.' : 'No hay un contraste disponible para esta revisión.'}</p>}
      {bills.length > 0 && <details className="cost-inline-details"><summary>Boletas y revisiones registradas</summary><ul>{bills.map(bill => <li key={bill.bill_revision_id}>{bill.external_identifier} · Revisión {bill.revision} · Total a pagar: {money(bill.total_payable)}</li>)}</ul>{more && <button onClick={() => { void moreBills(); }}>Más revisiones de boleta</button>}</details>}
    </>}
  </section>;
  if (busy) return <p className="loading-state" role="status">Consultando boletas y contraste…</p>;
  if (error) return <p className="notice notice--error" role="alert">No se pudieron consultar las boletas.<button onClick={() => { setAttempt(old => old + 1); }}>Reintentar boletas</button></p>;
  return <section className="cost-evidence" aria-label="Boleta y comparación">
    <h2>Boletas y contraste</h2>
    {!bills.length && <p>Sin boleta registrada</p>}
    {cycle?.comparison_status === "missing_for_selected_revisions" && <p>Contraste pendiente para estas revisiones</p>}
    {cycle?.calculation && cycle.calculation.id !== calculation.id && <p>Está consultando un cálculo histórico. El par actual usa la revisión {cycle.calculation.revision}.</p>}
    <ul className="record-list">{bills.map(bill => <li key={bill.bill_revision_id}><div>{bill.external_identifier} · Revisión {bill.revision}
      <span className="reference">Total a pagar {money(bill.total_payable)}</span>
      <details className="cost-inline-details"><summary>Lecturas de la boleta</summary>Energía leída: {bill.energy_read ?? "No consta"} kWh · Demanda leída: {bill.demand_read ?? "No consta"} kW · Base facturada: {bill.demand_billed ?? "No consta"} kW</details></div>
      {administrative && <button onClick={() => { setEdit(bill); setEditingBill(true); }}>Corregir boleta revisión {bill.revision}</button>}
    </li>)}</ul>
    {more && <button onClick={() => { void moreBills(); }}>Más revisiones de boleta</button>}
    {current && <ComparisonTable comparison={current} />}
    {explicit && explicit.id !== current?.id && <><p>Contraste confirmado para la selección explícita. Sus referencias pueden ser históricas.</p><ComparisonTable comparison={explicit} /></>}
    {administrative && <>
      <div className="pager"><button id="new-cost-bill" onClick={() => { setEdit(null); setEditingBill(true); }}>Nueva boleta</button></div>
      {editingBill && <BillEditor key={edit?.bill_revision_id ?? "new"} calculation={calculation} previous={edit} onSaved={savedBill} />}
      <ComparisonActions calculation={calculation} bills={bills} onSaved={value => { setExplicit(value); setAttempt(old => old + 1); }} />
    </>}
  </section>;
}
