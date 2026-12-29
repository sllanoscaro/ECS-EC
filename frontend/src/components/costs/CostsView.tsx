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
import { cycleBoundary, cycleDate } from './presentation';
import { CostsConsultation } from './CostsConsultation';
import { CostSetup } from "./CostSetup";
import { useInstallationTimezone } from "../buildingTime";
import { timezoneLabel } from "../fields/timezone";

const sections = [
  { id: "asistente", label: "Paso a paso" },
  { id: "ciclos", label: "Ciclos y boletas" },
  { id: "historial-costos", label: "Historial" },
];
/** Complete editors behind the guide, for corrections and conditions its simple forms do not cover. */
const advanced = [
  { id: "suministro", label: "Suministro" },
  { id: "perfil-tarifario", label: "Perfil BT4.3" },
  { id: "periodos-demanda", label: "Períodos de demanda" },
];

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
  // The complete editors stay mounted, so they reload after the guide saves the same documents.
  const [profileVersion, setProfileVersion] = useState(0);
  const [periodVersion, setPeriodVersion] = useState(0);
  const [section, setSection] = useState("asistente");
  useEffect(() => {
    if (!administrative) return;
    /** Restore section links and browser history, including direct links to a calculation. */
    function readSection() {
      const location = new URL(window.location.href);
      const target = [...sections, ...advanced].find(item => item.id === location.hash.slice(1));
      setSection(target?.id ?? (location.searchParams.has("calculation") ? "ciclos" : "asistente"));
    }
    readSection();
    window.addEventListener("hashchange", readSection);
    return () => window.removeEventListener("hashchange", readSection);
  }, [administrative]);
  const known = useInstallationTimezone();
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
  function calculated(value: CalculationDetail) {
    /** Keep the guide open on its result while the cycle list catches up; a failed refresh keeps the previous list. */
    choose(value);
    void costsApi.cycles().then(setPage).catch(() => undefined);
  }
  if (!administrative) return <CostsConsultation page={page} selected={selected} busy={busy} error={error} refresh={() => setAttempt(value => value + 1)} choose={choose} />;
  if (busy) return <p className="panel loading-state admin-loading" role="status">Consultando costos…</p>;
  if (error) return <div className="notice notice--error" role="alert">{error}<button onClick={() => { setAttempt(value => value + 1); }}>Reintentar</button></div>;
  const timezone = known ?? "America/Santiago";
  const editing = advanced.some(item => item.id === section);
  const active = !supply && editing ? "suministro" : section;
  return <>
    {/* Before the first supply there is nothing to browse: the guide is the whole page. */}
    {(supply || active !== "asistente") && <div className="admin-toolbar admin-cost-toolbar">
      <nav aria-label="Secciones de configuración de costos">{sections.map(item =>
        <a key={item.id} id={`nav-${item.id}`} href={`#${item.id}`} aria-current={active === item.id ? "location" : undefined}>{item.label}</a>
      )}<a id="nav-avanzada" href="#suministro" aria-current={editing ? "location" : undefined}>Edición avanzada</a></nav>
      <button id="refresh-admin-costs" onClick={() => { setAttempt(value => value + 1); }}><Icon name="refresh" size={17} />Actualizar costos</button>
    </div>}
    {active === "asistente" && <CostSetup supply={supply} onSupply={setSupply} onProfile={() => setProfileVersion(value => value + 1)}
      onPeriods={() => setPeriodVersion(value => value + 1)} onCalculated={calculated} />}
    {editing && supply && <div className="admin-cost-toolbar"><nav aria-label="Edición avanzada">{advanced.map(item =>
      <a key={item.id} id={`nav-${item.id}`} href={`#${item.id}`} aria-current={active === item.id ? "location" : undefined}>{item.label}</a>
    )}</nav></div>}
    <section id="suministro" hidden={active !== "suministro"} className="panel admin-cost-panel" aria-labelledby="supply-title">
      <SupplyEditor key={supply ? `${supply.id}:${supply.revision}` : "initial-supply"} current={supply} onSaved={setSupply} />
    </section>
    {supply && <section id="perfil-tarifario" hidden={active !== "perfil-tarifario"} className="panel admin-cost-panel" aria-labelledby="profile-title"><ProfileEditor key={profileVersion} supply={supply} /></section>}
    {supply && <section id="periodos-demanda" hidden={active !== "periodos-demanda"} className="panel admin-cost-panel" aria-labelledby="demand-periods-title"><DemandPeriodEditor key={`${supply.general_source_id}:${periodVersion}`} supply={supply} timezone={timezone} /></section>}
    <section id="ciclos" hidden={active !== "ciclos"} className="panel admin-cost-panel" aria-labelledby="cycles-title">
      <div className="admin-toolbar"><h2 id="cycles-title">Ciclos de cálculo</h2>
        {page && <p className="admin-meta">Corte <time dateTime={page.cutoff_at}>{cycleDate(page.cutoff_at, timezone, true)}</time></p>}
      </div>
      {page && <>
        {!page.items.length && <p className="empty-state">Sin ciclos registrados.</p>}
        {page.items.length > 0 && <ul className="record-list">{page.items.map(cycle => <li key={cycle.id}>
          <div><time dateTime={cycle.start_at}>{cycleBoundary(cycle.start_at, cycle.end_at, cycle.timezone)}</time> → <time dateTime={cycle.end_at}>{cycleBoundary(cycle.end_at, cycle.start_at, cycle.timezone)}</time>
            <span className="reference">{timezoneLabel(cycle.timezone)}</span></div>
          {cycle.calculation && <button aria-pressed={selected?.id === cycle.calculation.id} onClick={() => { choose(cycle.calculation!); }}>Abrir revisión {cycle.calculation.revision}</button>}
        </li>)}</ul>}
        {page.next_cursor && <p className="section-description">Hay más ciclos; consulte el historial.</p>}
      </>}
      {supply && <div className="actions"><button onClick={() => {
        /** Start an explicitly new cycle without accidentally treating the selected historical cycle as its predecessor. */
        setSelected(null); const url = new URL(window.location.href); url.searchParams.delete("calculation"); window.history.replaceState(null, "", url);
      }}>Calcular otro ciclo</button></div>}
      {supply ? <CalculationForm key={selected?.id ?? "new"} supply={supply} timezone={timezone} previous={selected} onSaved={saved} /> : <p className="notice notice--warning">Configure el suministro general antes de calcular.</p>}
    </section>
    {selected && <div hidden={active !== "ciclos"}>
      <div className="panel admin-cost-panel"><CostBreakdown calculation={selected} /></div>
      <div className="panel admin-cost-panel"><FinancialPanel key={selected.id} calculation={selected} administrative={administrative} /></div>
    </div>}
    <div id="historial-costos" hidden={active !== "historial-costos"} className="panel admin-cost-panel"><h2>Historial por ciclo real</h2><CostHistory timezone={timezone} onSelect={value => { choose(value); window.location.hash = "ciclos"; }} /></div>
  </>;
}
