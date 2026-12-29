/** Administrative evidence for historical BT4.3 reading periods. */
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { financialApi, type DemandPeriodDetail, type DemandPeriodInput, type SupplyDetail } from "../../lib/api/costs";
import { Problem } from "../../lib/api/session";

const empty = { month: "", start: "", end: "", reference: "", supplied: "", peak: "", calendars: "" };

export const demandPeriodProblems: Readonly<Record<string, string>> = {
  demand_period_source_mismatch: "El medidor general cambió. Actualice la configuración de costos.",
  demand_period_month_mismatch: "El mes debe coincidir con el que contiene más días del período de lectura.",
  demand_period_not_closed: "El período de lectura aún no ha cerrado.",
  demand_period_revision_conflict: "La revisión del período cambió. Actualice los períodos antes de guardar.",
  demand_period_overlaps: "Las fechas se superponen con otro período de lectura.",
};

/** Register real bounds independently of calculations, and edit the latest visible revision. */
export function DemandPeriodEditor({ supply }: { supply: SupplyDetail }) {
  const [draft, setDraft] = useState(empty);
  const [previous, setPrevious] = useState<DemandPeriodDetail | null>(null);
  const [periods, setPeriods] = useState<readonly DemandPeriodDetail[]>([]);
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const active = useRef(false);
  const pending = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoad("loading");
    void financialApi.demandPeriods(controller.signal).then(values => {
      if (!controller.signal.aborted) { setPeriods(values); setLoad("ready"); }
    }).catch(() => {
      if (!controller.signal.aborted) setLoad("error");
    });
    return () => controller.abort();
  }, [attempt]);

  function edit(value: DemandPeriodDetail | null) {
    /** Use the read revision as the correction precondition. */
    setPrevious(value);
    setError("");
    setMessage("");
    setDraft(value ? { month: value.month, start: value.start, end: value.end, reference: value.document_reference,
      supplied: value.supplied_kw ?? "", peak: value.peak_kw ?? "", calendars: (value.peak_calendar_versions ?? []).join(", ") } : empty);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    /** Keep the draft and idempotency key when a request fails. */
    event.preventDefault();
    if (active.current) return;
    active.current = true;
    const body: DemandPeriodInput = { supply_id: supply.id, source_id: supply.general_source_id, month: draft.month,
      start: draft.start, end: draft.end, document_reference: draft.reference, supplied_kw: draft.supplied || null,
      peak_kw: draft.peak || null, peak_calendar_versions: draft.peak ? draft.calendars.split(",").map(value => value.trim()).filter(Boolean) : [],
      expected_revision: previous?.revision ?? 0 };
    const encoded = JSON.stringify(body);
    if (pending.current?.body !== encoded) pending.current = { body: encoded, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await financialApi.saveDemandPeriod(body, pending.current.key);
      pending.current = null;
      edit(saved);
      setMessage(`Período ${saved.month} guardado, revisión ${saved.revision}.`);
      setAttempt(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Problem ? demandPeriodProblems[failure.code] ?? failure.message : "No se pudo guardar el período.");
    } finally { active.current = false; setBusy(false); }
  }

  return <>
    <h2 id="demand-periods-title">Períodos de lectura para demanda</h2>
    <p className="section-description">Registre las fechas efectivas del medidor general. Informe máximos en kW solo si el documento identifica valores leídos y su período de medición.</p>
    {load === "loading" && <p role="status">Consultando períodos…</p>}
    {load === "error" && <p role="alert">No se pudieron consultar los períodos. <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>}
    {load === "ready" && periods.length > 0 && <details className="admin-version-history">
      <summary id="registered-demand-periods">Períodos registrados ({periods.length})</summary>
      <ul className="record-list">{periods.map(value => <li key={value.id}><div>{value.month} · Revisión {value.revision}<span className="reference">{value.document_reference}</span></div>
        <button type="button" id={`edit-demand-${value.month}`} disabled={busy} onClick={() => edit(value)}>Corregir período</button>
      </li>)}</ul>
    </details>}
    <form className="admin-form" onSubmit={submit}><h3>{previous ? `Corregir período · ${previous.month}` : "Nuevo período de lectura"}</h3>
      <fieldset disabled={busy}>
        <label>Mes atribuido<input id="demand-month" type="month" required readOnly={previous !== null} value={draft.month} onChange={e => setDraft({ ...draft, month: e.target.value })} /></label>
        <label>Inicio de lectura con offset<input id="demand-start" required value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} /></label>
        <label>Fin de lectura con offset<input id="demand-end" required value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} /></label>
        <label>Referencia documental<input id="demand-reference" required value={draft.reference} onChange={e => setDraft({ ...draft, reference: e.target.value })} /></label>
        <label>Máximo leído de todas las horas (kW)<input id="demand-supplied" inputMode="decimal" value={draft.supplied} onChange={e => setDraft({ ...draft, supplied: e.target.value })} /></label>
        <label>Máximo leído en punta (kW)<input id="demand-peak" inputMode="decimal" value={draft.peak} onChange={e => setDraft({ ...draft, peak: e.target.value })} /></label>
        {draft.peak && <label>Versiones del calendario de punta, separadas por comas<input id="demand-calendars" required value={draft.calendars} onChange={e => setDraft({ ...draft, calendars: e.target.value })} /></label>}
        <button type="submit" className="primary-button" id="save-demand-period">{previous ? "Guardar corrección" : "Registrar período"}</button>
        {previous && <button type="button" onClick={() => edit(null)}>Registrar otro período</button>}
      </fieldset>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="notice notice--error">{error}</p>}
  </>;
}
