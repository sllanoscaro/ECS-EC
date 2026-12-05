/** Captured004 documentary evidence; inspection never reloads current prices or original source payloads. */
import type { CalculationDetail } from "../../lib/api/costs";
import { FormulaInfo } from '../FormulaInfo';
import { costFormulas } from './formulas';
import { limitationLabel } from './labels';

/** Explain the physical point, immutable references, demand policy and actual monthly coverage used by this revision. */
export function ReproductionDetail({ calculation }: { calculation: CalculationDetail }) {
  const capture = calculation.snapshot;
  const proofs = new Map(capture.schema_version === 2 ? capture.demand_maxima.map(row => [`${row.kind}:${row.month}`, row]) : []);
  return <details><summary id="cost-demand-evidence">Revisar bases de reproducción</summary>
    <p>Tablero: {capture.supply.general_board_ref} · Fuente física: {capture.supply.general_source_id} · Revisión de suministro: {capture.supply_revision}</p>
    <p>Perfil: {capture.profile_id ?? "No disponible"} · Revisión: {capture.profile_revision ?? "No disponible"}</p>
    <p>Mes de demanda: {capture.billing_month_ref ?? "No resuelto"} · Política: {capture.billing_month_policy_version ?? "No resuelta"}</p>
    {capture.billing_month_source_ref && <p>Documento del mes: {capture.billing_month_source_ref.document_reference} · Mes declarado: {capture.billing_month_source_ref.billing_month_ref}</p>}
    <p>Los datos capturados se conservan aunque venza el detalle original. Las consultas no cambian precios ni plazos.</p>
    {capture.supply.measurement_point_differences.map((difference, index) => <p key={index}>Diferencia del punto de medición: {difference}. Sin ajuste implícito.</p>)}
    <ul>{capture.supply.document_refs.map(reference => <li key={reference}>Fuente del suministro: {reference}</li>)}</ul>
    <ul>{capture.profile?.segments.map((segment, index) => <li key={index}>{segment.valid_from} → {segment.valid_to ?? "Vigencia abierta"} · Quantum: {segment.rounding_policy.quantum} CLP · Etapa: {segment.rounding_policy.stage}
      <ul>{segment.source_refs.map(reference => <li key={reference}>{reference}</li>)}</ul>
    </li>)}</ul>
    <div className="table-scroll"><table><caption>Períodos de demanda · máximos en kW</caption>
      <thead><tr><th>Mes atribuido</th><th>Tipo</th><th>Período de lectura</th><th aria-label="Máximo">Máximo<FormulaInfo label="Máximo del período de lectura" formula={costFormulas.maximum} /></th><th>Evidencia</th></tr></thead>
      <tbody>{calculation.monthly_maxima.map(row => {
        const key = `${row.kind}:${row.month}`;
        const proof = proofs.get(key);
        return <tr key={key}><th scope="row">{row.month}</th>
        <td>{row.kind === "peak" ? "En punta" : "Todas las horas"}</td>
        <td>{row.period_start && row.period_end ? <><time dateTime={row.period_start}>{row.period_start}</time> → <time dateTime={row.period_end}>{row.period_end}</time></> : "—"}</td>
        <td>{row.maximum_kw ?? "No calculable"}</td>
        <td>{row.selected ? "Usado en la base" : row.reason ? limitationLabel(row.reason) : row.coverage === "complete" ? "Cobertura completa" : "Cobertura incompleta"}
          {proof?.archived_snapshot_id ? <><br />Máximo medido conservado</> : proof?.maximum_kw && !proof.record_id ? <><br />Máximo leído documentado</> : proof && proof.expected_blocks > 0 ? <><br />{proof.observed_blocks} de {proof.expected_blocks} bloques</> : null}
          {row.document_reference && <><br />{row.document_reference}</>}
          {row.calendar_versions && row.calendar_versions.length > 0 && <><br />Calendario {row.calendar_versions.join(", ")}</>}
        </td>
      </tr>})}</tbody>
    </table></div>
    <p>Versión del método: {calculation.engine_version} · Huella de la captura: {calculation.input_hash}</p>
    <p>Conservación mínima de esta revisión: {calculation.retain_until}</p>
  </details>;
}
