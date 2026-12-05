/**004 immutable calculation detail: independent execution/coverage/time states and a nullable complete total. */
import type { CalculationDetail } from "../../lib/api/costs";
import { FormulaInfo } from '../FormulaInfo';
import { cycleDate } from './presentation';
import { costFormulas } from './formulas';
import { limitationLabel } from "./labels";
import { CostChart } from "./CostChart";
import { ReproductionDetail } from "./ReproductionDetail";
import { CostTable } from "./CostTable";

/** Render a persisted revision without recalculating money, inferring missing data or replacing physicalCAT-01. */
export function CostBreakdown({ calculation }: { calculation: CalculationDetail }) {
  const data = calculation;
  return <section aria-label="Resultado del cálculo"><h2>Cálculo · Revisión {data.revision}</h2>
    <p>{cycleDate(data.snapshot.request.start, data.snapshot.request.timezone, true)} – {cycleDate(data.snapshot.request.end, data.snapshot.request.timezone, true)} · {data.snapshot.request.timezone}</p>
    <p>Corte {cycleDate(data.snapshot.cutoff_at, data.snapshot.request.timezone, true)} · {data.execution_state === "fallido" ? "Cálculo fallido" : "Cálculo completado"} · {data.temporal_state === "en_curso" ? "Ciclo en curso" : "Ciclo cerrado"} · {data.sufficiency === "completo" ? "Evidencia completa" : data.sufficiency === "parcial" ? "Evidencia parcial" : "No calculable"}</p>
    {data.temporal_state === "en_curso" && <p>Resultado provisional del consumo observado. No proyecta el costo al cierre.</p>}
    <p>Subtotal disponible: {data.available_subtotal} CLP<FormulaInfo label="Subtotal disponible" formula={costFormulas.subtotal} /></p>
    <p>{data.complete_total === null ? "Costo completo: no disponible" : <><strong>Costo completo: {data.complete_total} CLP</strong><FormulaInfo label="Costo completo" formula={costFormulas.total} /></>}</p>
    <p>Tablero: {data.snapshot.supply.general_board_ref} · Suministro revisión {data.snapshot.supply_revision} · Perfil revisión {data.snapshot.profile_revision ?? "No disponible"}</p>
    {data.snapshot.general_reason === "calculated_general" && <p>Se requiere medición física del suministro general. El total calculado de categorías no la sustituye.</p>}
    <p>Mes de demanda: {data.snapshot.billing_month_ref ?? "No resuelto"}</p>
    {data.reason_codes.length > 0 && <p role="status">Limitaciones: {data.reason_codes.map(limitationLabel).join(" ")}</p>}
    {data.snapshot.supply.measurement_point_differences.map((difference, index) => <p key={index}>Diferencia del punto de medición: {difference}. Sin ajuste implícito.</p>)}
    <div className="table-scroll"><CostTable rows={data.components} /></div>
    <details className="cost-inline-details"><summary id="component-cost-chart">Ver gráfico por concepto</summary><CostChart rows={data.components} /></details>
    <ReproductionDetail calculation={data} />
  </section>;
}
