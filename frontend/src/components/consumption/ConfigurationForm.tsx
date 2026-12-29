/** Consumption-only installation form; its route must be mounted under006's current administrative permission. */
"use client";

import { useState, type FormEvent } from "react";
import { categoryColors } from "../../lib/visual";
import { consumptionApi, type Category, type CategoryId, type Configuration, type ConfigurationInput, type SourceEntry, type AvailableSource } from "../../lib/api/consumption";
import { Problem } from "../../lib/api/session";
import { InstantField } from "../fields/InstantField";
import { SelectOrOther } from "../fields/SelectOrOther";
import { TimezoneSelect } from "../fields/TimezoneSelect";

const meterCode = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/** Predict source changes for explanation only; the server derives and validates all actual revisions. */
function signature(entries: readonly SourceEntry[], category: CategoryId): string {
  const entry = entries.find(item => item.category_id === category);
  if (entry?.has_meter) return `measured:${entry.source_id}`;
  if (category !== "CAT-01") return "unavailable";
  const basis = entries.filter(item => item.category_id !== "CAT-01" && item.has_meter)
    .map(item => `${item.category_id}:${item.source_id}`).sort();
  return basis.length ? `calculated:${basis.join(",")}` : "unavailable";
}

/** Edit seven physical sources while preserving drafts on conflict/dependency errors; callbacks perform authorized IO. */
export function ConfigurationForm({ configuration, timezone, categories, availableSources = [], save = consumptionApi.configure, reload = consumptionApi.configuration }: {
  availableSources?: readonly AvailableSource[]; configuration: Configuration | null; timezone: string; categories: readonly Category[];
  save?: (input: ConfigurationInput) => Promise<Configuration>; reload?: () => Promise<Configuration>;
}) {
  const [current, setCurrent] = useState(configuration);
  const [zone, setZone] = useState(configuration?.timezone ?? timezone);
  const [effective, setEffective] = useState("");
  const [entries, setEntries] = useState<SourceEntry[]>(categories.map(category => {
    /** Select only writable fields so server-derived metadata never becomes editable state. */
    const entry = configuration?.categories.find(item => item.category_id === category.id);
    return { category_id: category.id, has_meter: entry?.has_meter ?? false,
      source_id: entry?.source_id ?? null, source_label: entry?.source_label ?? null };
  }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const changed = categories.filter(category => !current || signature(current.categories, category.id) !== signature(entries, category.id)).map(category => category.id);
  const basis = entries.filter(entry => entry.category_id !== "CAT-01" && entry.has_meter).map(entry => entry.category_id);

  /** Update a single writable entry; removing a meter clears both source fields rather than inventing defaults. */
  function edit(category: CategoryId, update: Partial<SourceEntry>) {
    setEntries(previous => previous.map(entry => entry.category_id === category ? { ...entry, ...update } : entry));
  }
  /** Offer the meters that already sent readings; one that another category uses cannot be chosen twice. */
  function meterOptions(category: CategoryId) {
    return availableSources.map(source => {
      const user = entries.find(entry => entry.category_id !== category && entry.has_meter && entry.source_id === source.source_id)?.category_id;
      return { value: source.source_id, label: user ? `${source.source_label} (en uso en ${user})` : source.source_label, disabled: Boolean(user) };
    });
  }
  /** Apply a confirmed response, clearing only stale status while preserving the server's current revision. */
  function accept(value: Configuration) {
    setCurrent(value); setZone(value.timezone); setEffective("");
    setEntries(value.categories.map(({ category_id, has_meter, source_id, source_label }) => ({ category_id, has_meter, source_id, source_label })));
    setConflict(false); setError(null);
  }
  /** Submit full explicit configuration; errors retain all edits and never pretend a503 means empty history. */
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(null); setMessage(null); setConflict(false);
    try {
      const value = await save({ expected_revision: current?.revision ?? 0,
        effective_from: current ? null : effective, timezone: zone, categories: entries });
      accept(value); setMessage(`Configuración guardada. Revisión ${value.revision}.`);
    } catch (failure) {
      setError(failure instanceof Problem ? failure.message : "No se pudo guardar la configuración.");
      setConflict(failure instanceof Problem && failure.status === 409);
    } finally { setBusy(false); }
  }
  /** Reload only on explicit conflict action, retaining edits if that authorized read also fails. */
  async function refresh() {
    setBusy(true);
    try { accept(await reload()); setMessage("Configuración actual recargada."); }
    catch { setError("No se pudo recargar la configuración."); }
    finally { setBusy(false); }
  }
  return <form className="panel admin-form" aria-labelledby="sources-title" onSubmit={submit}>
    <div className="admin-toolbar">
      <h2 id="sources-title">Configuración de consumo</h2>
      <p className="admin-meta">{current ? `Revisión actual ${current.revision}` : "Configuración inicial"}</p>
    </div>
    {current && <p className="section-description">Los cambios rigen al aplicar y se conserva el historial.</p>}
    <fieldset className="admin-source-settings" disabled={busy}>
      <legend className="sr-only">Contexto y fuentes</legend>
      <div className="admin-fields">
        <TimezoneSelect label="Zona horaria del edificio" value={zone} onChange={setZone} />
        {!current && <InstantField label="Usar estos medidores desde" required timezone={zone} value={effective} onChange={setEffective} />}
      </div>
      <div className="admin-source-list">
        {categories.map(category => {
          /** Keep every category configurable, including an absent total and an entirely empty basis. */
          const entry = entries.find(item => item.category_id === category.id)!;
          return <fieldset className="admin-source" key={category.id}>
            <legend><span className="admin-category-dot" aria-hidden="true" style={{ backgroundColor: categoryColors[category.id] }} />
              <span className="admin-meta">{category.id}</span> {category.name}
            </legend>
            <div className="admin-source-fields">
              {category.id === "CAT-01" ? <label>Origen de la energía total
                <select id="total-source-mode" value={entry.has_meter ? "measured" : "calculated"} onChange={event => {
                  edit(category.id, event.target.value === "measured" ? { has_meter: true } : { has_meter: false, source_id: null, source_label: null });
                }}><option value="calculated">Total calculado de las categorías</option><option value="measured">Medidor propio del total</option></select>
              </label> : <label><input id={`source-meter-${category.id}`} type="checkbox" checked={entry.has_meter} onChange={event => { edit(category.id, event.target.checked ? { has_meter: true } : { has_meter: false, source_id: null, source_label: null }); }} />Con medidor <span className="sr-only">{category.id}</span></label>}
              {entry.has_meter && <>
                <SelectOrOther label={category.id === "CAT-01" ? "Medidor del total" : `Medidor de ${category.id}`} required value={entry.source_id ?? ""} options={meterOptions(category.id)}
                  empty="Elegir medidor" otherOption="Otro medidor, por código" otherLabel={`Código del medidor de ${category.id}`} pattern={meterCode} maxLength={36}
                  placeholder="Ej. 3f2b8c1e-7a4d-4c9b-9e21-5d6f7a8b9c0d" title="Copie el código completo que muestra el sistema de medición: 36 caracteres entre letras, números y guiones."
                  onChange={id => { edit(category.id, availableSources.find(source => source.source_id === id) ?? { source_id: id }); }} />
                <label className="admin-source-name">Nombre del medidor de {category.id}<input required maxLength={200} placeholder={`Ej. Medidor de ${category.name.toLowerCase()}`} value={entry.source_label ?? ""} onChange={event => { edit(category.id, { source_label: event.target.value }); }} /></label>
              </>}
            </div>
          </fieldset>;
        })}
      </div>
      <div className="admin-source-summary">
        <h3>Vista previa de fuentes</h3>
        <p>{entries.find(entry => entry.category_id === "CAT-01")?.has_meter ? "Total medido: se usa exclusivamente su fuente." : basis.length ? `Total calculado de las categorías presentes. Base: ${basis.join(", ")}` : "Sin datos: no hay categorías presentes para calcular el total."}</p>
        <p>{changed.length ? `Cambios de fuente previstos: ${changed.join(", ")}` : "Sin cambios de fuente previstos."}</p>
        <p className="section-description">El sistema confirma los cambios al guardar. Cambiar el nombre de un medidor no cambia de dónde vienen los datos.</p>
      </div>
      <div className="actions"><button className="primary-button" type="submit">{busy ? "Guardando…" : "Guardar configuración"}</button></div>
    </fieldset>
    {message && <p className="notice notice--quiet" role="status">{message}</p>}{error && <p className="notice notice--error" role="alert">{error}</p>}
    {conflict && <button type="button" disabled={busy} onClick={() => { void refresh(); }}>Recargar configuración actual</button>}
  </form>;
}
