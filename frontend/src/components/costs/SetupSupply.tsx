/** Step 1: describe the general supply; its meter comes from the consumption configuration. */
'use client';
import { useState, type FormEvent } from 'react';
import { financialApi, type SupplyDetail, type SupplyInput } from '../../lib/api/costs';
import { SelectOrOther } from '../fields/SelectOrOther';
import { distributorOptions } from './fieldOptions';
import { useFinancialOperation } from './useFinancialOperation';

const fields = [
  { key: 'general_board_ref', label: 'Nombre del tablero general', hint: 'Como lo identifican en el edificio.', example: 'Ej. Tablero general, subterráneo' },
  { key: 'location', label: 'Dirección del suministro', hint: 'La que aparece en la boleta.', example: 'Ej. Av. Principal 123, Santiago' },
  { key: 'connection_conditions', label: 'Condiciones de conexión', hint: 'Potencia conectada y tipo de empalme.', example: 'Ej. 100 kW, empalme trifásico' },
] as const;

export function SetupSupply({ supply, meter, onSaved, next, reload }: { supply: SupplyDetail | null; meter: { id: string; label: string } | null;
  onSaved: (value: SupplyDetail) => void; next: () => void; reload: () => void }) {
  const [draft, setDraft] = useState({ general_board_ref: supply?.general_board_ref ?? '', distributor: supply?.distributor ?? '', location: supply?.location ?? '',
    connection_conditions: supply?.connection_conditions ?? '', document: supply?.document_refs[0] ?? '' });
  const operation = useFinancialOperation();
  if (!meter) return <>
    <p className="notice notice--warning">Costos necesita un medidor propio para el total del edificio. Hoy el total se calcula sumando las categorías.</p>
    <p className="section-description">En Fuentes de consumo, elija «Medidor propio del total» en CAT-01 y guarde. Después vuelva a este paso.</p>
    <div className="actions"><a className="button" href="/administracion/consumo/">Ir a Fuentes de consumo</a><button type="button" onClick={reload}>Volver a comprobar</button></div>
  </>;
  function submit(event: FormEvent) {
    /** Keep any detail registered elsewhere, and skip the revision when nothing changed. */
    event.preventDefault();
    const body: SupplyInput = { category_id: 'CAT-01', general_source_id: meter!.id, general_board_ref: draft.general_board_ref.trim(), distributor: draft.distributor.trim(),
      location: draft.location.trim(), connection_conditions: draft.connection_conditions.trim(), document_refs: [draft.document.trim(), ...supply?.document_refs.slice(1) ?? []],
      measurement_point_differences: supply?.measurement_point_differences ?? [] };
    if (supply && (Object.keys(body) as Array<keyof SupplyInput>).every(key => JSON.stringify(body[key]) === JSON.stringify(supply[key]))) return next();
    void operation.run({ body, previous: supply?.revision }, key => financialApi.saveSupply(body, key, supply), onSaved);
  }
  return <form className="admin-form" onSubmit={submit}>
    <p className="section-description">Estos datos identifican el suministro que factura la distribuidora. Los encuentra en una boleta reciente.</p>
    {supply && supply.general_source_id !== meter.id && <p className="notice notice--warning">El medidor general cambió en Fuentes de consumo. Guarde este paso para usar el actual.</p>}
    <fieldset disabled={operation.busy}>
      <p className="cost-guide-fact">Medidor general <strong>{meter.label}</strong></p>
      <SelectOrOther label="Empresa distribuidora" required options={distributorOptions} value={draft.distributor} onChange={distributor => setDraft(old => ({ ...old, distributor }))} empty="Elegir empresa" otherOption="Otra empresa" otherLabel="Nombre de la distribuidora" placeholder="Ej. Cooperativa eléctrica de la zona" />
      {fields.map(field => <div key={field.key} className="cost-guide-field"><label>{field.label}<input name={field.key} placeholder={field.example} required pattern=".*\S.*" maxLength={300} aria-describedby={`setup-${field.key}`} value={draft[field.key]}
        onChange={event => setDraft({ ...draft, [field.key]: event.target.value })} /></label><small id={`setup-${field.key}`}>{field.hint}</small></div>)}
      <div className="cost-guide-field"><label>Documento de respaldo<input name="document" placeholder="Ej. Boleta 12345678 de noviembre de 2026" required pattern=".*\S.*" maxLength={300} aria-describedby="setup-document" value={draft.document} onChange={event => setDraft({ ...draft, document: event.target.value })} /></label>
        <small id="setup-document">El número de una boleta o del contrato.</small></div>
    </fieldset>
    {operation.error && <p className="notice notice--error" role="alert">{operation.error}{operation.conflict && <button type="button" onClick={reload}>Cargar la versión actual</button>}</p>}
    <div className="cost-guide-actions"><button className="primary-button" type="submit" disabled={operation.busy}>{operation.busy ? 'Guardando…' : 'Guardar y continuar'}</button></div>
  </form>;
}
