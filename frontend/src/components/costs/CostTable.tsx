/** Typed004 component table; nullable values remain unavailable and no browser-side sum is authoritative. */
import { limitationLabel, ruleLabel } from "./labels";
import { chargeNames, taxNames, unitNames } from './presentation';
import { Instant } from '../Instant';
import type { ComponentDetail } from "../../lib/api/costs";
import { FormulaInfo } from '../FormulaInfo';
import { chargeAmountFormula, chargeBasisFormula } from './formulas';

/** Present the server's exact quantity/price/amount and explicit reasons for each charge. */
export function CostTable({ rows }: { rows: readonly ComponentDetail[] }) {
  return <div className="table-scroll"><table><caption>Desglose de costos · CLP</caption><thead><tr><th>Concepto</th><th>Base</th><th>Precio</th><th>Importe</th><th>Regla y estado</th></tr></thead>
    <tbody>{rows.map(row => {
      const basis = chargeBasisFormula(row);
      return <tr key={row.code}><th scope="row">{chargeNames[row.kind]}<span className="reference">{row.code}</span></th>
      <td>{row.basis_value === null ? "No disponible" : <>{row.basis_value} {unitNames[row.unit]}{basis && <FormulaInfo label={`Base de ${row.code}`} formula={basis} />}</>}</td>
      <td>{row.applied_prices.length > 1 ? row.applied_prices.map(price => <span className="reference" key={price.segment_start}><Instant value={price.segment_start} />: {price.price ?? "No disponible"}</span>) : row.unit_price ?? "No disponible"}</td>
      <td>{row.presented_amount === null ? "No calculable" : <>{row.presented_amount} CLP<FormulaInfo label={`Importe de ${row.code}`} formula={chargeAmountFormula(row)} /></>}</td>
      <td>{ruleLabel(row.rule_id)} · {taxNames[row.tax_basis]} · {row.state === "available" ? "Disponible" : "Limitado"}{row.limitation_codes.length > 0 && ` · ${row.limitation_codes.map(limitationLabel).join(" ")}`}</td>
    </tr>; })}</tbody></table></div>;
}
