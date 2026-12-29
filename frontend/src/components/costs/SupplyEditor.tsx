/** Structured004 physical-supply configuration with explicit preconditions and draft preservation on conflict. */
"use client";
import { useEffect, useState, type FormEvent } from "react";
import { costsApi, financialApi, type SupplyInput, type SupplyDetail } from "../../lib/api/costs";
import { consumptionApi } from "../../lib/api/consumption";
import { LinesField } from "../fields/Choices";
import { SelectOrOther } from "../fields/SelectOrOther";
import { distributorOptions } from "./fieldOptions";
import { useFinancialOperation } from "./useFinancialOperation";

/** Copy only writable administrative fields, keeping the server's revision outside the request body. */
function writable(value: SupplyDetail): SupplyInput {
  const { general_board_ref, category_id, general_source_id, distributor, location, connection_conditions, document_refs, measurement_point_differences } = value;
  return { general_board_ref, category_id, general_source_id, distributor, location, connection_conditions, document_refs, measurement_point_differences };
}

/** Create withIf-None-Match or edit the last-read strong ETag; only explicit reload may replace a conflicted draft. */
export function SupplyEditor({ current, onSaved }: { current: SupplyDetail | null; onSaved: (value: SupplyDetail) => void }) {
  const [reference, setReference] = useState(current);
  const [body, setBody] = useState<SupplyInput>(current ? writable(current) : { general_board_ref: "", category_id: "CAT-01", general_source_id: "",
    distributor: null, location: null, connection_conditions: null, document_refs: [], measurement_point_differences: [] });
  const operation = useFinancialOperation();
  const [reloadError, setReloadError] = useState(false);
  const [meter, setMeter] = useState<{ id: string; label: string } | null | undefined>();
  useEffect(() => {
    /** The only valid meter is the one measuring the whole building; an already saved one stays available. */
    const controller = new AbortController();
    void consumptionApi.configuration(controller.signal).then(value => {
      const total = value.categories.find(item => item.category_id === "CAT-01");
      if (!controller.signal.aborted) setMeter(total?.has_meter && total.source_id ? { id: total.source_id, label: total.source_label ?? "Medidor del total" } : null);
    }).catch(() => { if (!controller.signal.aborted) setMeter(null); });
    return () => controller.abort();
  }, []);
  function patch(value: Partial<SupplyInput>) { /** Preserve every other draft field when one supply attribute changes. */ setBody(old => ({ ...old, ...value })); }
  function submit(event: FormEvent) {
    /** Bind the operation identity to both the exact body and the reviewed prior revision. */
    event.preventDefault(); void operation.run({ body, previous: reference?.revision }, key => financialApi.saveSupply(body, key, reference), value => { setReference(value); onSaved(value); });
  }
  async function reload() {
    /** Review latest state only at the user's explicit conflict action; an error never implies an empty supply. */
    setReloadError(false);
    try { const value = await costsApi.supply(); setReference(value); setBody(writable(value)); }
    catch { setReloadError(true); }
  }
  return <>
    <h2 id="supply-title">Suministro general <span className="admin-meta">· {reference ? `Revisión ${reference.revision}` : "Alta inicial"}</span></h2>
    {reference && <dl className="admin-supply-facts">
      <div><dt>Tablero general</dt><dd>{reference.general_board_ref}</dd></div>
      <div><dt>Distribuidora</dt><dd>{reference.distributor ?? "Sin registrar"}</dd></div>
      <div><dt>Ubicación</dt><dd>{reference.location ?? "Sin registrar"}</dd></div>
      {reference.connection_conditions && <div><dt>Condiciones de conexión</dt><dd>{reference.connection_conditions}</dd></div>}
    </dl>}
    <details className="admin-edit-disclosure" open={!reference}><summary id="edit-supply">{reference ? "Editar suministro" : "Configurar suministro"}</summary>
    <form className="admin-form" onSubmit={submit}><p className="section-description">El medidor general es el que mide el total del edificio. Se elige en <a href="/administracion/consumo/">Fuentes de consumo</a>.</p>
    <fieldset disabled={operation.busy}>
      <label>Tablero general<input required maxLength={300} placeholder="Ej. Tablero general, subterráneo" value={body.general_board_ref} onChange={e => { patch({ general_board_ref: e.target.value }); }} /></label>
      <label>Medidor general<select id="supply-meter" required value={body.general_source_id} onChange={e => { patch({ general_source_id: e.target.value }); }}>
        <option value="">{meter === null ? "No hay un medidor del total configurado" : "Elegir medidor"}</option>
        {meter && <option value={meter.id}>{meter.label}</option>}
        {reference && reference.general_source_id !== meter?.id && <option value={reference.general_source_id}>Medidor guardado en este suministro</option>}
      </select></label>
      <SelectOrOther label="Distribuidora" options={distributorOptions} value={body.distributor ?? ""} onChange={value => { patch({ distributor: value || null }); }} empty="Sin registrar" otherOption="Otra empresa" otherLabel="Nombre de la distribuidora" placeholder="Ej. Cooperativa eléctrica de la zona" />
      <label>Ubicación del suministro<input maxLength={300} placeholder="Ej. Av. Principal 123, Santiago" value={body.location ?? ""} onChange={e => { patch({ location: e.target.value || null }); }} /></label>
      <label>Condiciones de conexión<input maxLength={300} placeholder="Ej. 100 kW, empalme trifásico" value={body.connection_conditions ?? ""} onChange={e => { patch({ connection_conditions: e.target.value || null }); }} /></label>
      <LinesField label="Documentos de respaldo del suministro (uno por línea)" placeholder="Ej. Contrato de suministro 4567" value={body.document_refs} onChange={document_refs => { patch({ document_refs }); }} />
      <LinesField label="Diferencias del punto de medición (una por línea)" placeholder="Ej. El medidor no incluye la bomba de incendio" value={body.measurement_point_differences} onChange={measurement_point_differences => { patch({ measurement_point_differences }); }} />
      <div className="actions"><button className="primary-button" type="submit">Confirmar suministro</button></div>
    </fieldset>
    {operation.error && <p className="notice notice--error" role="alert">{operation.error}</p>}
    {operation.conflict && <button type="button" onClick={() => { void reload(); }}>Revisar suministro actual</button>}
    {reloadError && <p role="alert">No se pudo revisar el suministro actual. Se conserva el borrador.</p>}
  </form></details></>;
}
