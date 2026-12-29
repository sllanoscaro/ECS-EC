/** Structured manual invoice editor; document amounts are independent from calculated values and retain their signs. */
"use client";
import { useState, type FormEvent } from "react";
import { financialApi, type BillInput, type BillDetail, type CalculationDetail, type BillLine } from "../../lib/api/costs";
import { InstantField } from '../fields/InstantField';
import { SelectOrOther } from '../fields/SelectOrOther';
import { boundaryOptions, codeInput, conceptOptions, decimalInput, signedDecimalInput } from './fieldOptions';
import { relationNames, taxNames, unitNames } from './presentation';
import { useFinancialOperation } from "./useFinancialOperation";

/** Keep only writable document fields from a returned immutable revision. */
function writable(bill: BillDetail): BillInput {
  const { supply_id, external_identifier, issued_at, start, end, timezone, declared_start, declared_end,
    boundary_criterion, boundary_limited, document_reference, currency, energy_read, demand_read, demand_billed, declared_tax, total_payable, lines } = bill;
  return { supply_id, external_identifier, issued_at, start, end, timezone, declared_start, declared_end,
    boundary_criterion, boundary_limited, document_reference, currency, energy_read, demand_read, demand_billed, declared_tax, total_payable, lines };
}

/** Edit actual invoice fields; errors preserve entries and412 requires an explicit reload/review action. */
export function BillEditor({ calculation, previous = null, onSaved }: { calculation: CalculationDetail; previous?: BillDetail | null; onSaved: (bill: BillDetail) => void }) {
  const [current, setCurrent] = useState(previous);
  const [body, setBody] = useState<BillInput>(() => previous ? writable(previous) : {
    supply_id: calculation.snapshot.supply_id, external_identifier: "", issued_at: "", start: calculation.snapshot.request.start,
    end: calculation.snapshot.request.end, timezone: calculation.snapshot.request.timezone, declared_start: null, declared_end: null,
    boundary_criterion: "Límites efectivos declarados en boleta", boundary_limited: false, document_reference: "", currency: "CLP",
    energy_read: null, demand_read: null, demand_billed: null, declared_tax: null, total_payable: "", lines: [],
  });
  const operation = useFinancialOperation();
  const [reloadError, setReloadError] = useState(false);
  function patch(value: Partial<BillInput>) { /** Preserve unrelated manual fields while editing one document property. */ setBody(old => ({ ...old, ...value })); }
  function editLine(index: number, value: Partial<BillLine>) { /** Replace one typed signed line without recomputing invoice totals. */ patch({ lines: body.lines.map((line, i) => i === index ? { ...line, ...value } : line) }); }
  function submit(event: FormEvent) {
    /** Confirm the independently entered document with a current revision precondition on correction. */
    event.preventDefault(); void operation.run({ body, previous: current?.revision }, key => financialApi.saveBill(body, key, current), onSaved);
  }
  async function reload() {
    /** Reload only on explicit review, replacing the draft after the administrator chose to inspect current state. */
    if (!current) return;
    try { const latest = await financialApi.bill(current.id); setCurrent(latest); setBody(writable(latest)); setReloadError(false); }
    catch { setReloadError(true); }
  }
  return <form className="admin-form" onSubmit={submit}><h2>{current ? `Corregir boleta · revisión ${current.revision}` : "Registrar boleta manual"}</h2>
    <p>Confirme el período y los valores del documento; no se ajustan mediciones ni tarifas para igualarlos.</p><fieldset disabled={operation.busy}>
    <label>Número de boleta<input required maxLength={300} placeholder="Ej. 12345678" readOnly={Boolean(current)} value={body.external_identifier} onChange={e => { patch({ external_identifier: e.target.value }); }} /></label>
    <InstantField label="Fecha de emisión" required timezone={body.timezone} value={body.issued_at} onChange={issued_at => { patch({ issued_at }); }} />
    <InstantField label="Inicio del período facturado" required timezone={body.timezone} value={body.start} onChange={start => { patch({ start }); }} />
    <InstantField label="Fin del período facturado" required timezone={body.timezone} value={body.end} onChange={end => { patch({ end }); }} />
    <SelectOrOther label="De dónde salen las fechas" required options={boundaryOptions} value={body.boundary_criterion} onChange={boundary_criterion => { patch({ boundary_criterion }); }} otherOption="Otro origen" otherLabel="Origen de las fechas" placeholder="Ej. Acta de lectura del medidor" />
    <InstantField label="Inicio impreso en la boleta (si es distinto)" timezone={body.timezone} value={body.declared_start ?? ""} onChange={value => { patch({ declared_start: value || null }); }} />
    <InstantField label="Fin impreso en la boleta (si es distinto)" timezone={body.timezone} value={body.declared_end ?? ""} onChange={value => { patch({ declared_end: value || null }); }} />
    <label><input type="checkbox" checked={body.boundary_limited} onChange={e => { patch({ boundary_limited: e.target.checked }); }} />La boleta solo indica fechas, sin la hora de lectura</label>
    <label>Documento de respaldo<input required maxLength={300} placeholder="Ej. Boleta 12345678, archivo PDF" value={body.document_reference} onChange={e => { patch({ document_reference: e.target.value }); }} /></label>
    <label>Energía leída (kWh, si consta)<input {...decimalInput} placeholder="Ej. 12500.5" value={body.energy_read ?? ""} onChange={e => { patch({ energy_read: e.target.value || null }); }} /></label>
    <label>Demanda leída (kW, si consta)<input {...decimalInput} placeholder="Ej. 45.2" value={body.demand_read ?? ""} onChange={e => { patch({ demand_read: e.target.value || null }); }} /></label>
    <label>Demanda facturada (kW, si consta)<input {...decimalInput} placeholder="Ej. 48" value={body.demand_billed ?? ""} onChange={e => { patch({ demand_billed: e.target.value || null }); }} /></label>
    <label>Impuesto declarado (CLP, si consta)<input {...signedDecimalInput} placeholder="Ej. 285000" value={body.declared_tax ?? ""} onChange={e => { patch({ declared_tax: e.target.value || null }); }} /></label>
    <label>Total a pagar de boleta (CLP)<input required {...signedDecimalInput} placeholder="Ej. 1785000" value={body.total_payable} onChange={e => { patch({ total_payable: e.target.value }); }} /></label>
    {body.lines.map((line, index) => <fieldset key={index}><legend>Concepto {index + 1}</legend>
      <SelectOrOther label={`Cargo de la boleta ${index + 1}`} required options={conceptOptions(calculation.components)} value={line.code} onChange={code => { editLine(index, { code }); }} empty="Elegir cargo" otherOption="Otro cargo, sin equivalente calculado" otherLabel={`Nombre corto del cargo ${index + 1}`} placeholder="Ej. arriendo_medidor" maxLength={100} {...codeInput} />
      <label>Descripción {index + 1}<input required maxLength={300} placeholder="Ej. Energía consumida" value={line.description} onChange={e => { editLine(index, { description: e.target.value }); }} /></label>
      <label>Cantidad {index + 1}<input {...signedDecimalInput} placeholder="Ej. 12500.5" value={line.quantity ?? ""} onChange={e => { editLine(index, { quantity: e.target.value || null }); }} /></label>
      <label>Unidad {index + 1}<select value={line.unit} onChange={e => { editLine(index, { unit: e.target.value as BillLine['unit'] }); }}>{(["kWh", "kW", "cycle", "CLP"] as const).map(unit => <option key={unit} value={unit}>{unitNames[unit]}</option>)}</select></label>
      <label>Importe CLP {index + 1}<input required {...signedDecimalInput} placeholder="Ej. 1312500" value={line.amount} onChange={e => { editLine(index, { amount: e.target.value }); }} /></label>
      <label>Base tributaria {index + 1}<select value={line.tax_basis} onChange={e => { editLine(index, { tax_basis: e.target.value as BillLine['tax_basis'] }); }}>{(["neto", "impuesto_incluido", "impuesto_separado"] as const).map(basis => <option key={basis} value={basis}>{taxNames[basis]}</option>)}</select></label>
      <label>Impuesto del concepto {index + 1}<input {...signedDecimalInput} placeholder="Ej. 249375" value={line.tax_amount ?? ""} onChange={e => { editLine(index, { tax_amount: e.target.value || null }); }} /></label>
      <label>Relación con ciclo {index + 1}<select value={line.cycle_relation} onChange={e => { editLine(index, { cycle_relation: e.target.value as BillLine['cycle_relation'] }); }}>{["current_cycle", "outside_cycle", "unknown"].map(value => <option key={value} value={value}>{relationNames[value]}</option>)}</select></label>
      <label>Documento del concepto {index + 1}<input required maxLength={300} placeholder="Ej. Página 1 de la boleta" value={line.document_reference} onChange={e => { editLine(index, { document_reference: e.target.value }); }} /></label>
      <button className="admin-remove" type="button" onClick={() => { patch({ lines: body.lines.filter((_, i) => i !== index) }); }}>Quitar concepto {index + 1}</button>
    </fieldset>)}
    <div className="actions"><button type="button" onClick={() => { patch({ lines: [...body.lines, { code: "", description: "", quantity: null, unit: "kWh", amount: "", tax_basis: "neto", tax_amount: null, cycle_relation: "current_cycle", document_reference: body.document_reference }] }); }}>Añadir concepto</button>
    <button className="primary-button" type="submit">Confirmar boleta</button></div></fieldset>
    {operation.error && <p role="alert">{operation.error}</p>}{reloadError && <p role="alert">No se pudo revisar la boleta actual; se conserva el borrador.</p>}
    {operation.conflict && current && <button type="button" onClick={() => { void reload().catch(() => undefined); }}>Revisar boleta actual</button>}
  </form>;
}
