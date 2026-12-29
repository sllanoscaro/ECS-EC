/** Explicit004 administrative calculation operation; inputs survive validation and same-body retries reuse their key. */
"use client";
import { useRef, useState, type FormEvent } from "react";
import { costsApi, type CalculationDetail, type SupplyDetail, type CalculateRequest } from "../../lib/api/costs";
import { Problem } from "../../lib/api/session";
import { InstantField } from "../fields/InstantField";
import { SelectOrOther } from "../fields/SelectOrOther";
import { TimezoneSelect } from "../fields/TimezoneSelect";
import { boundaryOptions } from "./fieldOptions";

/** Confirm one real cycle and optional documentary month; a recalculation requires a reason and preserves the prior revision. */
export function CalculationForm({ supply, previous, timezone = "America/Santiago", onSaved, save = costsApi.calculate }: {
  timezone?: string; supply: SupplyDetail; previous: CalculationDetail | null; onSaved: (value: CalculationDetail) => void;
  save?: (body: CalculateRequest, key: string) => Promise<CalculationDetail>;
}) {
  const [start, setStart] = useState(previous?.snapshot.request.start ?? "");
  const [end, setEnd] = useState(previous?.snapshot.request.end ?? "");
  const [zone, setZone] = useState(previous?.snapshot.request.timezone ?? timezone);
  const [reason, setReason] = useState("");
  const [month, setMonth] = useState("");
  const [document, setDocument] = useState("");
  const [criterion, setCriterion] = useState("Límites efectivos documentados");
  const [limited, setLimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  const operation = useRef<{ body: string; key: string } | null>(null);
  async function submit(event: FormEvent) {
    /** Preserve drafts and retry identity after a lost response; change body/new confirmation creates another operation. */
    event.preventDefault(); if (active.current) return; active.current = true;
    const body: CalculateRequest = { supply_id: supply.id, start, end, timezone: zone, boundary_criterion: criterion,
      boundary_limited: limited, reason: reason || null, billing_month_ref: month || null,
      billing_month_source_ref: month ? { document_reference: document, supply_id: supply.id, start, end, billing_month_ref: month } : null };
    const encoded = JSON.stringify(body);
    if (operation.current?.body !== encoded) operation.current = { body: encoded, key: crypto.randomUUID() };
    setBusy(true); setError("");
    try { const result = await save(body, operation.current!.key); operation.current = null; onSaved(result); }
    catch (failure) { setError(failure instanceof Problem ? failure.message : "No se pudo calcular. Puede reintentar la misma operación."); }
    finally { active.current = false; setBusy(false); }
  }
  return <details className="admin-edit-disclosure" open={!previous}><summary id="edit-calculation">{previous ? `Recalcular desde revisión ${previous.revision}` : "Nuevo cálculo"}</summary>
    <form className="admin-form" onSubmit={submit}>
    <p className="section-description">{supply.general_board_ref} · Suministro revisión {supply.revision}</p><fieldset disabled={busy}>
    <InstantField label="Inicio del ciclo" required timezone={zone} value={start} onChange={setStart} />
    <InstantField label="Fin del ciclo" required timezone={zone} value={end} onChange={setEnd} />
    <TimezoneSelect label="Zona horaria" value={zone} onChange={setZone} />
    <SelectOrOther label="De dónde salen las fechas" required options={boundaryOptions} value={criterion} onChange={setCriterion} otherOption="Otro origen" otherLabel="Origen de las fechas" placeholder="Ej. Acta de lectura del medidor" />
    <label><input type="checkbox" checked={limited} onChange={event => { setLimited(event.target.checked); }} />El documento solo indica fechas; límites efectivos no confirmados</label>
    <label>Mes de demanda documentado (opcional)<input type="month" placeholder="Ej. 2026-11" value={month} onChange={event => { setMonth(event.target.value); }} /></label>
    <label>Documento que indica el mes<input required={Boolean(month)} maxLength={300} placeholder="Ej. Boleta 12345678 de noviembre de 2026" value={document} onChange={event => { setDocument(event.target.value); }} /></label>
    <p>Indique el mes respaldado por el documento si la política exige evidencia explícita o si el ciclo tiene el mismo número de días en ambos meses.</p>
    <label>Motivo del recálculo<input required={Boolean(previous)} placeholder="Ej. Se corrigió el precio de la energía" value={reason} onChange={event => { setReason(event.target.value); }} /></label>
    <button className="primary-button" type="submit">Confirmar cálculo</button></fieldset>{error && <p className="notice notice--error" role="alert">{error}</p>}
  </form></details>;
}
