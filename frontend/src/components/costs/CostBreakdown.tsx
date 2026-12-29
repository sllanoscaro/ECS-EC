/**004 immutable calculation detail: independent execution/coverage/time states and a nullable complete total. */
import type { CalculationDetail } from "../../lib/api/costs";
import { limitationLabel } from "./labels";
import { executionNames, sufficiencyNames, temporalNames } from './presentation';
import { Instant } from '../Instant';
import { CostChart } from "./CostChart";
import { ReproductionDetail } from "./ReproductionDetail";
import { CostTable } from "./CostTable";

/** Render a persisted revision without recalculating money, inferring missing data or replacing physicalCAT-01. */
export function CostBreakdown({ calculation }: { calculation: CalculationDetail }) {
  const data = calculation;
  return <section className="panel cost-evidence" aria-label="Resultado del cálculo"><h2>Cálculo · Revisión {data.revision}</h2>
    <p><Instant value={data.snapshot.request.start} timezone={data.snapshot.request.timezone} /> — <Instant value={data.snapshot.request.end} timezone={data.snapshot.request.timezone} /> · {data.snapshot.request.timezone}</p>
    <p>Corte: <Instant value={data.snapshot.cutoff_at} timezone={data.snapshot.request.timezone} /> · {executionNames[data.execution_state]} · {temporalNames[data.temporal_state]} · {sufficiencyNames[data.sufficiency]}</p>
    {data.temporal_state === "en_curso" && <p className="notice notice--warning">Resultado provisional del consumo observado. No proyecta el costo al cierre.</p>}
    <p>Subtotal disponible: {data.available_subtotal} CLP</p>
    <p><strong>{data.complete_total === null ? "Costo completo: no disponible" : `Costo completo: ${data.complete_total} CLP`}</strong></p>
    <p>Tablero: {data.snapshot.supply.general_board_ref} · Suministro revisión {data.snapshot.supply_revision} · Perfil revisión {data.snapshot.profile_revision ?? "No disponible"}</p>
    {data.snapshot.general_reason === "calculated_general" && <p>Se requiere medición física del suministro general. El total calculado de categorías no la sustituye.</p>}
    <p>Mes de demanda: {data.snapshot.billing_month_ref ?? "No resuelto"}</p>
    {data.reason_codes.length > 0 && <p role="status" className="notice notice--warning">Limitaciones: {data.reason_codes.map(limitationLabel).join(" ")}</p>}
    {data.snapshot.supply.measurement_point_differences.map((difference, index) => <p key={index}>Diferencia del punto de medición: {difference}. Sin ajuste implícito.</p>)}
    <CostChart rows={data.components} /><CostTable rows={data.components} /><ReproductionDetail calculation={data} />
  </section>;
}
