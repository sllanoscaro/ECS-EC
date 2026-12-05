/** Runtime004 workspace: persisted-cycle selection and shared component views, guarded by006. */
"use client";
import { useEffect, useRef, useState } from "react";
import { costsApi, type CalculationDetail, type SupplyDetail, type CyclePage } from "../../lib/api/costs";
import { Problem } from "../../lib/api/session";
import { SessionGuard } from "../identity/SessionProvider";
import { Icon } from "../identity/Icon";
import { CostBreakdown } from "./CostBreakdown";
import { CalculationForm } from "./CalculationForm";
import { FinancialPanel } from "./FinancialPanel";
import { SupplyEditor } from "./SupplyEditor";
import { DemandPeriodEditor } from "./DemandPeriodEditor";
import { ProfileEditor } from "./ProfileEditor";
import { CostHistory } from "./CostHistory";
import { CostsConsultation } from './CostsConsultation';

/** Never mount private IO before current functional permissions are known; unmount on session invalidation. */
export function CostsView({ administrative = false }: { administrative?: boolean }) {
  return <SessionGuard permission={administrative ? "costs.calculations.create" : "costs.read"}><CostsContent administrative={administrative} /></SessionGuard>;
}

/** Select stable result IDs in client URL state; a GET/filter/reload never creates a calculation revision. */
function CostsContent({ administrative }: { administrative: boolean }) {
  const [page, setPage] = useState<CyclePage | null>(null);
  const [supply, setSupply] = useState<SupplyDetail | null>(null);
  const [selected, setSelected] = useState<CalculationDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    /** Abort/discard old workspace loads, preserving no private data across guard unmounts or errors. */
    const epoch = ++generation.current;
    const controller = new AbortController();
    setBusy(true); setSelected(null); setError("");
    void Promise.all([costsApi.cycles({}, controller.signal), administrative ? costsApi.supply(controller.signal).catch(failure => {
      if (failure instanceof Problem && failure.status === 404) return null;
      throw failure;
    }) : Promise.resolve(null)]).then(async ([cycles, configuration]) => {
      const id = new URLSearchParams(window.location.search).get("calculation");
      const calculation = id ? await costsApi.calculation(id, controller.signal) : cycles.items[0]?.calculation ?? null;
      if (epoch === generation.current) { setPage(cycles); setSupply(configuration); setSelected(calculation); setBusy(false); }
    }).catch(() => { if (epoch === generation.current) { setError("No se pudieron consultar los costos."); setBusy(false); } });
    return () => { generation.current += 1; controller.abort(); };
  }, [administrative, attempt]);
  function choose(value: CalculationDetail) {
    /** Retain a stable persisted revision across reloads, without dynamic server routes in the static export. */
    setSelected(value);
    const url = new URL(window.location.href); url.searchParams.set("calculation", value.id); window.history.replaceState(null, "", url);
  }
  function saved(value: CalculationDetail) {
    /** Refresh list metadata after a confirmed mutation; subsequent queries only read the persisted revision. */
    choose(value); setAttempt(current => current + 1);
  }
  if (!administrative) return <CostsConsultation page={page} selected={selected} busy={busy} error={error} refresh={() => setAttempt(value => value + 1)} choose={choose} />;
  if (busy) return <p className="panel loading-state admin-loading" role="status">Consultando costos…</p>;
  if (error) return <div className="notice notice--error" role="alert">{error}<button onClick={() => { setAttempt(value => value + 1); }}>Reintentar</button></div>;
  return <>
    <div className="admin-toolbar admin-cost-toolbar">
      <nav aria-label="Secciones de configuración de costos">
        <a href="#suministro">Suministro</a>
        {supply && <><a href="#perfil-tarifario">Perfil BT4.3</a><a href="#periodos-demanda">Períodos de demanda</a></>}
        <a href="#ciclos">Ciclos</a>
        <a href="#historial-costos">Historial</a>
      </nav>
      <button id="refresh-admin-costs" onClick={() => { setAttempt(value => value + 1); }}><Icon name="refresh" size={17} />Actualizar costos</button>
    </div>
    <section id="suministro" className="panel admin-cost-panel" aria-labelledby="supply-title">
      <SupplyEditor key={supply ? `${supply.id}:${supply.revision}` : "initial-supply"} current={supply} onSaved={setSupply} />
    </section>
    {supply && <section id="perfil-tarifario" className="panel admin-cost-panel" aria-labelledby="profile-title"><ProfileEditor supply={supply} /></section>}
    {supply && <section id="periodos-demanda" className="panel admin-cost-panel" aria-labelledby="demand-periods-title"><DemandPeriodEditor key={supply.general_source_id} supply={supply} /></section>}
    <section id="ciclos" className="panel admin-cost-panel" aria-labelledby="cycles-title">
      <div className="admin-toolbar"><h2 id="cycles-title">Ciclos de cálculo</h2>
        {page && <p className="admin-meta">Corte <time dateTime={page.cutoff_at}>{page.cutoff_at}</time></p>}
      </div>
      {page && <>
        {!page.items.length && <p className="empty-state">Sin ciclos registrados.</p>}
        {page.items.length > 0 && <ul className="admin-records">{page.items.map(cycle => <li key={cycle.id}>
          <div><time dateTime={cycle.start_at}>{cycle.start_at}</time> → <time dateTime={cycle.end_at}>{cycle.end_at}</time>
            <span className="admin-cell-detail">{cycle.timezone}</span></div>
          {cycle.calculation && <button aria-pressed={selected?.id === cycle.calculation.id} onClick={() => { choose(cycle.calculation!); }}>Abrir revisión {cycle.calculation.revision}</button>}
        </li>)}</ul>}
        {page.next_cursor && <p className="section-description">Hay más ciclos; consulte el historial.</p>}
      </>}
      {supply && <div className="admin-actions"><button onClick={() => {
        /** Start an explicitly new cycle without accidentally treating the selected historical cycle as its predecessor. */
        setSelected(null); const url = new URL(window.location.href); url.searchParams.delete("calculation"); window.history.replaceState(null, "", url);
      }}>Calcular otro ciclo</button></div>}
      {supply ? <CalculationForm key={selected?.id ?? "new"} supply={supply} previous={selected} onSaved={saved} /> : <p className="notice notice--warning">Configure el suministro general antes de calcular.</p>}
    </section>
    {selected && <>
      <div className="panel admin-cost-panel"><CostBreakdown calculation={selected} /></div>
      <div className="panel admin-cost-panel"><FinancialPanel key={selected.id} calculation={selected} administrative={administrative} /></div>
    </>}
    <div id="historial-costos" className="panel admin-cost-panel"><h2>Historial por ciclo real</h2><CostHistory onSelect={choose} /></div>
  </>;
}
