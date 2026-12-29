/** Step 5: check what will be used, calculate explicitly and explain the result. */
'use client';
import { useState, type FormEvent } from 'react';
import { costsApi, type CalculateRequest, type CalculationDetail, type ProfileDetail, type SupplyDetail } from '../../lib/api/costs';
import { dateInstant, firstPeakMonth, localDate } from './setup';
import { limitationLabel } from './labels';
import { chargeNames, dateText, money, monthName, monthText } from './presentation';
import { useFinancialOperation } from './useFinancialOperation';

export function SetupReview({ supply, meter, profile, draftPending, timezone, cycle, month, tie, demand, existing, result, go, onCalculated }: {
  supply: SupplyDetail; meter: string | null; profile: ProfileDetail; draftPending: boolean; timezone: string; cycle: { start: string; end: string; startAt: string; endAt: string };
  month: string; tie: boolean; demand: boolean; existing: CalculationDetail | null; result: CalculationDetail | null; go: (step: number) => void; onCalculated: (value: CalculationDetail) => void;
}) {
  const [reason, setReason] = useState('');
  const [document, setDocument] = useState('');
  const operation = useFinancialOperation();
  const from = profile.segments.reduce((first, segment) => Date.parse(segment.valid_from) < Date.parse(first) ? segment.valid_from : first, profile.segments[0].valid_from);
  const calendar = profile.segments.at(-1)!.peak_calendar;
  const peak = profile.required_kinds.includes('demanda_punta');
  const needed = peak ? `${firstPeakMonth(month, calendar.months)}-01` : cycle.start;
  const uncovered = Date.parse(from) > Date.parse(cycle.startAt) ? cycle.start : Date.parse(from) > Date.parse(dateInstant(needed, timezone)) ? needed : null;
  const evidence = tie || profile.segments.some(segment => segment.billing_month_policy.mode === 'explicit_evidence');
  function submit(event: FormEvent) {
    /** Calculating is always a separate confirmation; a repeated period keeps its earlier result. */
    event.preventDefault();
    const body: CalculateRequest = { supply_id: supply.id, start: cycle.startAt, end: cycle.endAt, timezone, boundary_criterion: 'Fechas de lectura de la boleta', boundary_limited: false,
      reason: existing ? reason.trim() : null, billing_month_ref: evidence ? month : null,
      billing_month_source_ref: evidence ? { document_reference: document.trim(), supply_id: supply.id, start: cycle.startAt, end: cycle.endAt, billing_month_ref: month } : null };
    void operation.run(body, key => costsApi.calculate(body, key), value => { setReason(''); onCalculated(value); });
  }
  const facts = [
    { step: 0, label: 'Suministro', value: [supply.general_board_ref, meter && `Medidor: ${meter}`] },
    { step: 1, label: 'Tarifa', value: [`Revisión ${profile.revision}, vigente desde el ${dateText(localDate(from, timezone))}`, profile.required_kinds.map(kind => kind === 'impuesto' ? 'IVA' : chargeNames[kind]).join(', ')] },
    ...(peak ? [{ step: 2, label: 'Horas punta', value: [`${calendar.start_time} a ${calendar.end_time}`, calendar.months.map(monthName).join(', ')] }] : []),
    { step: 3, label: 'Período', value: [`${dateText(cycle.start)} al ${dateText(cycle.end)}`, `${monthText(month)}${demand ? ' · Once lecturas anteriores listas' : ''}`] },
  ];
  return <>
    {result && <div className="cost-guide-result" role="status">
      <h3>{result.execution_state === 'fallido' ? 'No se pudo completar el cálculo' : result.complete_total !== null ? 'Costo completo del período' : 'Subtotal disponible'}</h3>
      {result.execution_state !== 'fallido' && <p className="summary-value">{money(result.complete_total ?? result.available_subtotal)}</p>}
      {result.complete_total === null && <><p>Falta información para el costo completo:</p><ul>{[...new Set(result.reason_codes.map(limitationLabel))].map(text => <li key={text}>{text}</li>)}</ul></>}
      <div className="actions"><a className="button" href={`/costos/?calculation=${encodeURIComponent(result.id)}`}>Ver el detalle en Costos</a><a href="#ciclos">Registrar la boleta para comparar</a></div>
    </div>}
    {!result && <p className="section-description">Compruebe los datos antes de calcular. El cálculo queda guardado y no cambia si después edita la configuración.</p>}
    <dl className="cost-guide-review">{facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value.filter(Boolean).map((text, index) => <span key={index}>{text}</span>)}</dd>
      <dd><button type="button" onClick={() => go(fact.step)}>Cambiar<span className="sr-only"> {fact.label.toLowerCase()}</span></button></dd></div>)}</dl>
    {uncovered && <p className="notice notice--warning">La tarifa rige desde el {dateText(localDate(from, timezone))}, pero el cálculo la necesita desde el {dateText(uncovered)}. Sin eso faltarán cargos.<button type="button" onClick={() => go(1)}>Cambiar vigencia</button></p>}
    {draftPending && <p className="notice notice--quiet">Hay cambios de tarifa sin publicar. Este cálculo usa la revisión {profile.revision}.<button type="button" onClick={() => go(2)}>Revisar y publicar</button></p>}
    <form className="admin-form" onSubmit={submit}><fieldset disabled={operation.busy}>
      {evidence && <label className="field-wide">Documento que indica el mes de la boleta<input name="month-document" placeholder="Ej. Boleta 12345678 de noviembre de 2026" required pattern=".*\S.*" maxLength={300} value={document} onChange={event => setDocument(event.target.value)} /></label>}
      {existing && <div className="cost-guide-field field-wide"><label>Motivo del nuevo cálculo<input name="reason" placeholder="Ej. Se corrigió el precio de la energía" required pattern=".*\S.*" maxLength={500} value={reason} aria-describedby="setup-reason" onChange={event => setReason(event.target.value)} /></label>
        <small id="setup-reason">Este período ya tiene un cálculo (revisión {existing.revision}). Se conservará en el historial.</small></div>}
    </fieldset>
    {operation.error && <p className="notice notice--error" role="alert">{operation.error}</p>}
    <div className="cost-guide-actions"><button type="button" onClick={() => go(3)}>Atrás</button><button className={existing ? undefined : 'primary-button'} type="submit" disabled={operation.busy}>{operation.busy ? 'Calculando…' : existing ? 'Calcular de nuevo' : 'Calcular costo'}</button></div></form>
  </>;
}
