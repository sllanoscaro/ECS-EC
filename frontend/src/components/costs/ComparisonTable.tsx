/** Exact persisted pair comparison; payable amount and comparable subtotals remain visibly distinct. */
import { limitationLabel } from "./labels";
import { taxNames, unitNames } from './presentation';
import type { ComparisonDetail } from "../../lib/api/costs";
import { FormulaInfo } from '../FormulaInfo';
import { costFormulas } from './formulas';

/** Present signed differences/exclusions and a non-applicable percentage for zero billed subtotal. */
export function ComparisonTable({ comparison }: { comparison: ComparisonDetail }) {
  return <section className="cost-evidence" aria-label="Contraste registrado"><h2>Contraste · Revisión {comparison.revision}</h2>
    <p>Calculado comparable: {comparison.comparable_calculated ?? "No disponible"} CLP<FormulaInfo label="Calculado comparable del contraste" formula={costFormulas.calculated} /> · Facturado comparable: {comparison.comparable_billed ?? "No disponible"} CLP<FormulaInfo label="Facturado comparable del contraste" formula={costFormulas.billed} /></p>
    <p>Total a pagar del documento: {comparison.total_payable} CLP</p>
    <p><strong>Diferencia: {comparison.delta_amount ?? "No disponible"} CLP · Porcentaje: {comparison.delta_percent === null ? "No aplica" : `${comparison.delta_percent} %`}</strong><FormulaInfo label="Diferencia y porcentaje del contraste" formula={costFormulas.comparison} /></p>
    <div className="table-scroll"><table><caption>Conceptos comparables · {comparison.currency}</caption><thead><tr><th>Concepto</th><th>Calculado</th><th>Facturado</th><th aria-label="Diferencia">Diferencia<FormulaInfo label="Diferencia por concepto" formula={costFormulas.difference} /></th></tr></thead>
      <tbody>{comparison.pairs.map(pair => <tr key={pair.code}><th scope="row">{pair.code} · {taxNames[pair.tax_basis]} · {unitNames[pair.unit]}</th><td>{pair.calculated_amount}</td><td>{pair.billed_amount}</td><td>{pair.delta_amount}</td></tr>)}</tbody></table></div>
    <ul aria-label="Conceptos excluidos">{comparison.excluded_lines.map(line => <li key={line.code}>{line.code}: {line.amount} CLP · {limitationLabel(line.reason_code)}</li>)}</ul>
    {comparison.limitation_codes.map(code => <p key={code}>{limitationLabel(code)}</p>)}
    <details className="cost-inline-details"><summary>Ver códigos de las revisiones</summary><p className="reference">Cálculo: {comparison.calculation_id}</p><p className="reference">Boleta: {comparison.bill_revision_id}</p></details>
  </section>;
}
