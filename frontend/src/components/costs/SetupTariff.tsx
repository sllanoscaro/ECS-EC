/** Steps 2 and 3: prices as printed in the tariff sheet, then the peak hours that publish it. */
'use client';
import { useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react';
import { financialApi, type ProfileDetail, type SupplyDetail } from '../../lib/api/costs';
import { buildProfile, lastClosedMonth, netCharges, parseAmount, peakCalendar, sameProfile, shiftMonth, type Entry, type PeakDraft, type TariffDraft } from './setup';
import { chargeNames, cycleDate, dateText, monthName } from './presentation';
import { useFinancialOperation } from './useFinancialOperation';

type Shared = { supply: SupplyDetail; timezone: string; latest: ProfileDetail | null; published: ProfileDetail | null;
  back: () => void; next: () => void; reload: () => void; onSaved: (value: ProfileDetail) => void };

/** A profile with several validity periods or special charges is shown, never flattened into the simple form. */
function DetailedProfile({ latest, published, back, next }: { latest: ProfileDetail; published: ProfileDetail | null; back: () => void; next: () => void }) {
  return <>
    <p className="notice notice--quiet">La tarifa guardada tiene vigencias o condiciones que este formulario no muestra. Se conserva tal como está.</p>
    <p className="section-description">{published ? `Los cálculos usan la revisión ${published.revision}, publicada.` : `La revisión ${latest.revision} es un borrador; publíquela para poder calcular.`} Para cambiarla, use la <a href="#perfil-tarifario">edición avanzada</a>.</p>
    <div className="cost-guide-actions"><button type="button" onClick={back}>Atrás</button><button className="primary-button" type="button" disabled={!published} onClick={next}>Continuar</button></div>
  </>;
}

/** One charge: whether the bill includes it and its price; unselected prices stay typed but are not sent. */
function ChargeRow({ id, name, hint, unit, entry, onChange }: { id: string; name: string; hint: string; unit: string; entry: Entry; onChange: (value: Entry) => void }) {
  return <li>
    <label><input type="checkbox" id={`setup-applies-${id}`} checked={entry.applies} onChange={event => onChange({ ...entry, applies: event.target.checked })} />
      <span id={`setup-name-${id}`}>{name}<small>{hint}</small></span></label>
    <span className="cost-guide-price"><input id={`setup-price-${id}`} aria-labelledby={`setup-name-${id} setup-unit-${id}`} inputMode="decimal" autoComplete="off" required disabled={!entry.applies} value={entry.amount}
      ref={input => { input?.setCustomValidity(entry.applies && entry.amount && parseAmount(entry.amount) === null ? 'Escriba un número con coma decimal y sin separar los miles. Por ejemplo, 1234,56.' : ''); }}
      onChange={event => onChange({ ...entry, amount: event.target.value })} /><span id={`setup-unit-${id}`}>{unit}</span></span>
  </li>;
}

export function SetupTariff({ supply, timezone, latest, published, guided, draft, setDraft, peak, back, next, reload, onSaved }: Shared & { guided: boolean; draft: TariffDraft;
  setDraft: Dispatch<SetStateAction<TariffDraft>>; peak: PeakDraft }) {
  const operation = useFinancialOperation();
  const [checked, setChecked] = useState(false);
  const none = !netCharges.some(item => draft.charges[item.kind].applies);
  if (latest && !guided) return <DetailedProfile latest={latest} published={published} back={back} next={() => next()} />;
  const suggested = `${shiftMonth(lastClosedMonth(new Date(), timezone).start.slice(0, 7), -12)}-01`;
  function submit(event: FormEvent) {
    /** Save prices as a draft: the published tariff stays in use until the peak hours are confirmed. */
    event.preventDefault();
    setChecked(true);
    if (none) return;
    const body = buildProfile(draft, peakCalendar(peak, published), latest, supply, timezone, 'draft');
    if (sameProfile({ ...body, publication_state: latest?.publication_state ?? 'draft' }, latest)) return next();
    void operation.run(body, key => financialApi.saveProfile(body, key), onSaved);
  }
  return <form className="admin-form" onSubmit={submit}>
    <p className="section-description">Copie los valores del pliego tarifario de su distribuidora. Los precios van sin IVA.</p>
    <fieldset disabled={operation.busy}>
      <div className="cost-guide-field"><label>Tarifa vigente desde<input name="valid-from" type="date" required value={draft.validFrom} aria-describedby="setup-valid-from" onChange={event => setDraft(old => ({ ...old, validFrom: event.target.value }))} /></label>
        <small id="setup-valid-from">Debe incluir el período de la boleta y las horas punta de los doce meses anteriores. {draft.validFrom !== suggested && <button type="button" className="link-button" onClick={() => setDraft(old => ({ ...old, validFrom: suggested }))}>Usar {dateText(suggested)}</button>}</small></div>
      <div className="cost-guide-field"><label>Pliego o documento<input name="tariff-document" required pattern=".*\S.*" maxLength={300} value={draft.document} aria-describedby="setup-tariff-document" onChange={event => setDraft(old => ({ ...old, document: event.target.value }))} /></label>
        <small id="setup-tariff-document">Nombre y fecha del documento de donde salen los precios.</small></div>
      <label className="field-wide">Comuna o sector tarifario<input name="conditions" required pattern=".*\S.*" maxLength={300} value={draft.conditions} onChange={event => setDraft(old => ({ ...old, conditions: event.target.value }))} /></label>
      <fieldset className="cost-guide-charges" aria-describedby="setup-charges-help"><legend>Cargos</legend>
        <p id="setup-charges-help">Desmarque los que su boleta no incluye.</p>
        <ul>{netCharges.map(item => <ChargeRow key={item.kind} id={item.kind} name={chargeNames[item.kind]} hint={item.hint} unit={item.unit} entry={draft.charges[item.kind]}
          onChange={value => setDraft(old => ({ ...old, charges: { ...old.charges, [item.kind]: value } }))} />)}
          <ChargeRow id="impuesto" name="IVA" hint="Sobre la suma de los cargos marcados" unit="%" entry={draft.tax} onChange={value => setDraft(old => ({ ...old, tax: value }))} /></ul>
      </fieldset>
      <p>{latest?.segments[0] ? 'Se conservan las reglas de redondeo y de mes de facturación guardadas.' : 'Cada cargo se redondea al peso y el mes de facturación es el que tiene más días del período.'} Para otros cargos, reglas o precios que cambian desde una fecha, use la <a href="#perfil-tarifario">edición avanzada</a>.</p>
    </fieldset>
    {checked && none && <p className="notice notice--error" role="alert">Marque al menos un cargo además del IVA.</p>}
    {operation.error && <p className="notice notice--error" role="alert">{operation.error}{operation.conflict && <button type="button" onClick={reload}>Cargar la versión actual</button>}</p>}
    <div className="cost-guide-actions"><button type="button" onClick={back}>Atrás</button><button className="primary-button" type="submit" disabled={operation.busy}>{operation.busy ? 'Guardando…' : 'Guardar y continuar'}</button></div>
  </form>;
}

const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Independent toggles for a short closed list. */
function Choices({ legend, options, selected, onChange }: { legend: string; options: ReadonlyArray<{ value: number; label: string }>; selected: readonly number[]; onChange: (value: number[]) => void }): ReactNode {
  return <fieldset className="cost-guide-choices"><legend>{legend}</legend><div>{options.map(option => <label key={option.value}><input type="checkbox" checked={selected.includes(option.value)}
    onChange={event => onChange(event.target.checked ? [...selected, option.value] : selected.filter(value => value !== option.value))} />{option.label}</label>)}</div></fieldset>;
}

export function SetupPeak({ supply, timezone, latest, published, guided, draft, setDraft, back, next, reload, onSaved }: Shared & { guided: TariffDraft | null; draft: PeakDraft; setDraft: Dispatch<SetStateAction<PeakDraft>> }) {
  const operation = useFinancialOperation();
  const [checked, setChecked] = useState(false);
  const [holiday, setHoliday] = useState('');
  if (!latest) return null;
  if (!guided) return <DetailedProfile latest={latest} published={published} back={back} next={next} />;
  const applies = guided.charges.demanda_punta.applies;
  const problem = !applies ? '' : !draft.months.length || !draft.weekdays.length ? 'Marque al menos un mes y un día.' : draft.start >= draft.end ? 'La hora de término debe ser posterior a la de inicio.' : '';
  function submit(event: FormEvent) {
    /** Publish the saved prices with these hours as one revision; an identical publication is not repeated. */
    event.preventDefault();
    setChecked(true);
    if (problem) return;
    const body = buildProfile(guided!, peakCalendar(draft, published), latest, supply, timezone, 'published');
    if (sameProfile(body, latest)) return next();
    void operation.run(body, key => financialApi.saveProfile(body, key), onSaved);
  }
  return <form className="admin-form" onSubmit={submit}>
    <p className="section-description">{applies ? 'Indique cuándo rige el horario de punta según el pliego. Solo esas horas cuentan para el cargo de demanda en punta.' : 'Su tarifa no incluye el cargo de demanda en punta, así que no necesita horario. Publíquela para continuar.'}</p>
    {applies && <fieldset disabled={operation.busy}>
      <Choices legend="Meses" options={Array.from({ length: 12 }, (_, index) => ({ value: index + 1, label: monthName(index + 1) }))} selected={draft.months} onChange={months => setDraft(old => ({ ...old, months }))} />
      <Choices legend="Días" options={weekdays.map((label, value) => ({ value, label }))} selected={draft.weekdays} onChange={days => setDraft(old => ({ ...old, weekdays: days }))} />
      <label>Desde las<input name="peak-start" type="time" step={900} required value={draft.start} onChange={event => setDraft(old => ({ ...old, start: event.target.value }))} /></label>
      <label>Hasta las<input name="peak-end" type="time" step={900} required value={draft.end} onChange={event => setDraft(old => ({ ...old, end: event.target.value }))} /></label>
      <details className="admin-profile-group" open={draft.excluded.length > 0 || undefined}><summary>Feriados u otros días sin horario de punta (opcional)</summary>
        <div className="cost-guide-dates"><label>Fecha<input type="date" value={holiday} onChange={event => setHoliday(event.target.value)} /></label>
          <button type="button" disabled={!holiday || draft.excluded.includes(holiday)} onClick={() => { setDraft(old => ({ ...old, excluded: [...old.excluded, holiday].sort() })); setHoliday(''); }}>Añadir fecha</button></div>
        {draft.excluded.length > 0 && <ul className="record-list">{draft.excluded.map(date => <li key={date}>{dateText(date)}<button type="button" onClick={() => setDraft(old => ({ ...old, excluded: old.excluded.filter(value => value !== date) }))}>Quitar<span className="sr-only"> {dateText(date)}</span></button></li>)}</ul>}
      </details>
    </fieldset>}
    {published && latest.publication_state === 'draft' && <p className="notice notice--quiet">Los cálculos usan la revisión {published.revision}, publicada el {cycleDate(published.created_at, timezone)}, hasta que publique estos cambios.</p>}
    {checked && problem && <p className="notice notice--error" role="alert">{problem}</p>}
    {operation.error && <p className="notice notice--error" role="alert">{operation.error}{operation.conflict && <button type="button" onClick={reload}>Cargar la versión actual</button>}</p>}
    <div className="cost-guide-actions"><button type="button" onClick={back}>Atrás</button><button className="primary-button" type="submit" disabled={operation.busy}>{operation.busy ? 'Publicando…' : 'Publicar tarifa y continuar'}</button></div>
  </form>;
}
