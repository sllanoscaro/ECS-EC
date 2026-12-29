/** Captured004 documentary evidence; inspection never reloads current prices or original source payloads. */
import type { CalculationDetail } from "../../lib/api/costs";
import { FormulaInfo } from '../FormulaInfo';
import { costFormulas } from './formulas';
import { cycleDate, executionNames, sufficiencyNames } from './presentation';
import { readableDecimal } from '../../lib/visual';
import { limitationLabel } from './labels';
import { timezoneLabel } from '../fields/timezone';

/** Explain the physical point, immutable references, demand policy and actual monthly coverage used by this revision. */
export function ReproductionDetail({ calculation }: { calculation: CalculationDetail }) {
  const capture = calculation.snapshot;
  const proofs = new Map(capture.schema_version === 2 ? capture.demand_maxima.map(row => [`${row.kind}:${row.month}`, row]) : []);
  const timezone = capture.request.timezone;
  return <details className="cost-disclosure">
    <summary id="cost-demand-evidence"><span><span>Revisar bases de reproducción</span>
      <small>Revisión {calculation.revision} · Corte del cálculo {cycleDate(calculation.cutoff_at ?? capture.cutoff_at, timezone)} · {executionNames[calculation.execution_state]} · {sufficiencyNames[calculation.sufficiency]}</small>
    </span></summary>
    <section className="cost-evidence" aria-label="Bases del cálculo">
      <div className="cost-evidence-grid">
        <section><h3>Suministro</h3><dl className="cost-facts">
          <div><dt>Tablero</dt><dd>{capture.supply.general_board_ref}</dd></div>
          <div><dt>Código del medidor general · Suministro revisión {capture.supply_revision}</dt><dd>{capture.supply.general_source_id}</dd></div>
          {capture.supply.document_refs.length > 0 && <div><dt>Referencias del suministro</dt><dd>{capture.supply.document_refs.map(reference => <span key={reference}>{reference}</span>)}</dd></div>}
        </dl>
        {capture.supply.measurement_point_differences.map((difference, index) => <p key={index} className="section-description">Diferencia del punto de medición: {difference}. Sin ajuste implícito.</p>)}
        </section>
        <section><h3>Perfil tarifario</h3><dl className="cost-facts">
          <div><dt>Código del perfil · Revisión {capture.profile_revision ?? "no disponible"}</dt><dd>{capture.profile_id ?? "No disponible"}</dd></div>
          {capture.profile?.segments.map(segment => <div key={segment.valid_from}>
            <dt>Vigencia</dt><dd>{cycleDate(segment.valid_from, timezone, true)} – {segment.valid_to ? cycleDate(segment.valid_to, timezone, true) : "Abierta"} · {timezoneLabel(timezone)}</dd>
            <dt>Redondeo {segment.rounding_policy.stage === 'component' ? 'por componente' : 'del total'}</dt><dd>{readableDecimal(segment.rounding_policy.quantum)} CLP</dd>
            {segment.source_refs.length > 0 && <><dt>Fuentes</dt><dd>{segment.source_refs.map(reference => <span key={reference}>{reference}</span>)}</dd></>}
          </div>)}
        </dl></section>
        <section><h3>Base de demanda</h3><dl className="cost-facts">
          <div><dt>Mes de demanda</dt><dd>{capture.billing_month_ref ?? "No resuelto"}</dd></div>
          <div><dt>Política</dt><dd>{capture.billing_month_policy_version ?? "No resuelta"}</dd></div>
          {capture.billing_month_source_ref && <div><dt>Documento del mes</dt><dd>{capture.billing_month_source_ref.document_reference}</dd><dt>Mes declarado</dt><dd>{capture.billing_month_source_ref.billing_month_ref}</dd></div>}
        </dl></section>
      </div>
      {calculation.monthly_maxima.length > 0 ? <details className="cost-inline-details"><summary id="cost-demand-periods">Períodos de demanda ({calculation.monthly_maxima.length})</summary>
        <div className="table-scroll" role="region" aria-labelledby="cost-demand-periods" tabIndex={0}><table><caption>Máximos por período · kW · {timezoneLabel(timezone)}</caption>
      <thead><tr><th>Mes atribuido</th><th>Tipo</th><th>Período de lectura</th><th className="numeric" aria-label="Máximo">Máximo<FormulaInfo label="Máximo del período de lectura" formula={costFormulas.maximum} /></th><th>Evidencia</th></tr></thead>
      <tbody>{calculation.monthly_maxima.map(row => {
        const key = `${row.kind}:${row.month}`;
        const proof = proofs.get(key);
        return <tr key={key}><th scope="row">{row.month}</th>
        <td>{row.kind === "peak" ? "En punta" : "Todas las horas"}</td>
        <td>{row.period_start && row.period_end ? <><time dateTime={row.period_start}>{cycleDate(row.period_start, timezone, true)}</time> → <time dateTime={row.period_end}>{cycleDate(row.period_end, timezone, true)}</time></> : "—"}</td>
        <td className="numeric">{row.maximum_kw === null ? "No calculable" : readableDecimal(row.maximum_kw)}</td>
        <td>{row.selected ? "Usado en la base" : row.reason ? limitationLabel(row.reason) : row.coverage === "complete" ? "Cobertura completa" : "Cobertura incompleta"}
          {proof?.archived_snapshot_id ? <><br />Máximo medido conservado</> : proof?.maximum_kw && !proof.record_id ? <><br />Máximo leído documentado</> : proof && proof.expected_blocks > 0 ? <><br />{proof.observed_blocks} de {proof.expected_blocks} bloques</> : null}
          {row.document_reference && <><br />{row.document_reference}</>}
          {row.calendar_versions && row.calendar_versions.length > 0 && <><br />Calendario {row.calendar_versions.join(", ")}</>}
        </td>
      </tr>})}</tbody>
        </table></div>
      </details> : <p className="section-description">Esta revisión no registra máximos de demanda.</p>}
      <section className="cost-capture"><h3>Registro de la revisión</h3>
        <p className="section-description">Los datos capturados se conservan aunque venza el detalle original. Las consultas no cambian precios ni plazos.</p>
        <dl className="cost-facts">
          <div><dt>Versión del método</dt><dd>{calculation.engine_version}</dd></div>
          <div><dt>Código de verificación de los datos</dt><dd>{calculation.input_hash}</dd></div>
          <div><dt>Conservación mínima hasta</dt><dd><time dateTime={calculation.retain_until} title={calculation.retain_until}>{cycleDate(calculation.retain_until, timezone)}</time></dd></div>
        </dl>
      </section>
    </section>
  </details>;
}
