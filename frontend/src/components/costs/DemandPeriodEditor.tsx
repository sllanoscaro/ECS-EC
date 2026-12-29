/** Administrative evidence for historical BT4.3 reading periods. */
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { financialApi, type DemandPeriodDetail, type DemandPeriodInput, type SupplyDetail } from "../../lib/api/costs";
import { Problem } from "../../lib/api/session";
import { Choices } from "../fields/Choices";
import { InstantField } from "../fields/InstantField";
import { decimalInput } from "./fieldOptions";
import { monthText } from "./presentation";

const empty = { month: "", start: "", end: "", reference: "", supplied: "", peak: "", calendars: [] as string[] };

export const demandPeriodProblems: Readonly<Record<string, string>> = {
  demand_period_source_mismatch: "El medidor general cambió. Actualice la configuración de costos.",
  demand_period_month_mismatch: "El mes debe coincidir con el que contiene más días del período de lectura.",
  demand_period_not_closed: "El período de lectura aún no ha cerrado.",
  demand_period_revision_conflict: "La revisión del período cambió. Actualice los períodos antes de guardar.",
  demand_period_overlaps: "Las fechas se superponen con otro período de lectura.",
};

/** Register real bounds independently of calculations, and edit the latest visible revision. */
export function DemandPeriodEditor({ supply, timezone = "America/Santiago" }: { supply: SupplyDetail; timezone?: string }) {
  const [draft, setDraft] = useState(empty);
  const [previous, setPrevious] = useState<DemandPeriodDetail | null>(null);
  const [periods, setPeriods] = useState<readonly DemandPeriodDetail[]>([]);
  const [calendars, setCalendars] = useState<readonly string[]>([]);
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
    /** Offer the peak calendars of the saved tariffs; without them only the registered ones remain. */
    void financialApi.profiles(controller.signal).then(page => {
      if (!controller.signal.aborted) setCalendars([...new Set([page.selected_published_version, page.latest_version, ...page.items].flatMap(value => value?.segments.map(item => item.peak_calendar.version) ?? []).filter(Boolean))]);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [attempt]);

  function edit(value: DemandPeriodDetail | null) {
    /** Use the read revision as the correction precondition. */
    setPrevious(value);
    setError("");
    setMessage("");
    setDraft(value ? { month: value.month, start: value.start, end: value.end, reference: value.document_reference,
      supplied: value.supplied_kw ?? "", peak: value.peak_kw ?? "", calendars: [...value.peak_calendar_versions ?? []] } : empty);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    /** Keep the draft and idempotency key when a request fails. */
    event.preventDefault();
    if (active.current) return;
    if (draft.peak && !draft.calendars.length) { setError("Marque el horario de punta que usa el máximo leído."); return; }
    active.current = true;
    const body: DemandPeriodInput = { supply_id: supply.id, source_id: supply.general_source_id, month: draft.month,
      start: draft.start, end: draft.end, document_reference: draft.reference, supplied_kw: draft.supplied || null,
      peak_kw: draft.peak || null, peak_calendar_versions: draft.peak ? draft.calendars : [],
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
      setMessage(`Período de ${monthText(saved.month).toLowerCase()} guardado, revisión ${saved.revision}.`);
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
      <ul className="record-list">{periods.map(value => <li key={value.id}><div>{monthText(value.month)} · Revisión {value.revision}<span className="reference">{value.document_reference}</span></div>
        <button type="button" id={`edit-demand-${value.month}`} disabled={busy} onClick={() => edit(value)}>Corregir período</button>
      </li>)}</ul>
    </details>}
    <form className="admin-form" onSubmit={submit}><h3>{previous ? `Corregir período · ${monthText(previous.month)}` : "Nuevo período de lectura"}</h3>
      <fieldset disabled={busy}>
        <label>Mes al que corresponde<input id="demand-month" type="month" placeholder="Ej. 2026-11" required readOnly={previous !== null} value={draft.month} onChange={e => setDraft({ ...draft, month: e.target.value })} /></label>
        <InstantField label="Lectura anterior" id="demand-start" required timezone={timezone} value={draft.start} onChange={start => setDraft(old => ({ ...old, start }))} />
        <InstantField label="Lectura actual" id="demand-end" required timezone={timezone} value={draft.end} onChange={end => setDraft(old => ({ ...old, end }))} />
        <label>Documento de respaldo<input id="demand-reference" required maxLength={300} placeholder="Ej. Boleta 12345678 de noviembre de 2026" value={draft.reference} onChange={e => setDraft({ ...draft, reference: e.target.value })} /></label>
        <label>Máximo leído de todas las horas (kW)<input id="demand-supplied" {...decimalInput} placeholder="Ej. 45.2" value={draft.supplied} onChange={e => setDraft({ ...draft, supplied: e.target.value })} /></label>
        <label>Máximo leído en punta (kW)<input id="demand-peak" {...decimalInput} placeholder="Ej. 38.7" value={draft.peak} onChange={e => setDraft({ ...draft, peak: e.target.value })} /></label>
        {draft.peak && <Choices legend="Horario de punta que usa ese máximo" options={[...new Set([...calendars, ...draft.calendars])].map(value => ({ value, label: value }))} selected={draft.calendars} onChange={value => setDraft({ ...draft, calendars: value })} />}
        <button type="submit" className="primary-button" id="save-demand-period">{previous ? "Guardar corrección" : "Registrar período"}</button>
        {previous && <button type="button" onClick={() => edit(null)}>Registrar otro período</button>}
      </fieldset>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="notice notice--error">{error}</p>}
  </>;
}
