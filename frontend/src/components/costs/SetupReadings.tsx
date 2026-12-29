/** Step 4: choose the billed period and register, in one action, the eleven earlier readings that demand charges need. */
'use client';
import { useRef, useState, type FormEvent } from 'react';
import { financialApi, type CycleDetail, type DemandPeriodDetail, type DemandPeriodInput, type SupplyDetail } from '../../lib/api/costs';
import { Problem } from '../../lib/api/session';
import { demandPeriodProblems } from './DemandPeriodEditor';
import { dateInstant, localDate, parseAmount, readingMonths, type Reading } from './setup';
import { cycleDate, dateText, monthText } from './presentation';

type Edit = { start: string; end: string; supplied: string; peak: string };

export function SetupReadings({ supply, timezone, cycle, setCycle, months, month, setMonth, demand, readings, registered, calculated, pending, known, failed, retry, calendar, onSaved, back, next }: {
  supply: SupplyDetail; timezone: string; cycle: { start: string; end: string }; setCycle: (value: { start: string; end: string }) => void;
  months: readonly string[]; month: string | null; setMonth: (value: string) => void; demand: boolean; readings: readonly Reading[];
  registered: ReadonlyMap<string, DemandPeriodDetail>; calculated: ReadonlyMap<string, CycleDetail>; pending: readonly Reading[]; known: boolean; failed: boolean; retry: () => void;
  calendar: string | null; onSaved: (values: DemandPeriodDetail[]) => void; back: () => void; next: () => void;
}) {
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [document, setDocument] = useState('');
  const [adjust, setAdjust] = useState(false);
  const [maxima, setMaxima] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const operations = useRef(new Map<string, { body: string; key: string }>());
  const today = localDate(new Date(), timezone);
  const problem = !months.length ? 'Elija dos fechas de lectura que abarquen uno o dos meses.' : cycle.end > today ? 'La lectura actual no puede ser posterior a hoy.' : '';
  const id = (row: Reading) => `${row.month}:${row.start}`;
  const value = (row: Reading): Edit => edits[id(row)] ?? { start: row.start, end: row.end, supplied: '', peak: '' };
  function edit(row: Reading, change: Partial<Edit>) {
    setEdits(old => ({ ...old, [id(row)]: { ...value(row), ...change } }));
    setErrors(({ [row.month]: _, ...rest }) => rest);
  }

  async function submit(event: FormEvent) {
    /** Save each month separately, so a rejected one keeps its entries and the rest stay registered. */
    event.preventDefault();
    if (problem || active.current) return;
    if (!pending.length) return next();
    const found: Record<string, string> = {};
    const bodies = pending.flatMap(row => {
      const entry = value(row), supplied = maxima && entry.supplied ? parseAmount(entry.supplied) : null, peak = maxima && entry.peak ? parseAmount(entry.peak) : null;
      if (maxima && ((entry.supplied && supplied === null) || (entry.peak && peak === null))) found[row.month] = 'Escriba los kW con coma decimal y sin separar los miles.';
      else if (supplied !== null && peak !== null && Number(peak) > Number(supplied)) found[row.month] = 'El máximo en punta no puede superar al de todas las horas.';
      else if (!readingMonths(entry.start, entry.end).includes(row.month)) found[row.month] = `Estas fechas no corresponden a ${monthText(row.month).toLowerCase()}. Ajústelas para que ese mes tenga más días.`;
      const body: DemandPeriodInput = { supply_id: supply.id, source_id: supply.general_source_id, month: row.month, start: dateInstant(entry.start, timezone), end: dateInstant(entry.end, timezone),
        document_reference: document.trim(), supplied_kw: supplied, peak_kw: peak, peak_calendar_versions: peak !== null && calendar ? [calendar] : [], expected_revision: 0 };
      return found[row.month] ? [] : [body];
    });
    if (Object.keys(found).length) { setErrors(found); setAdjust(old => old || Object.values(found).some(text => text.startsWith('Estas'))); return; }
    active.current = true; setBusy(true); setErrors({});
    const saved: DemandPeriodDetail[] = [];
    for (const body of bodies) {
      const encoded = JSON.stringify(body);
      if (operations.current.get(body.month)?.body !== encoded) operations.current.set(body.month, { body: encoded, key: crypto.randomUUID() });
      try { saved.push(await financialApi.saveDemandPeriod(body, operations.current.get(body.month)!.key)); operations.current.delete(body.month); }
      catch (failure) { found[body.month] = failure instanceof Problem ? demandPeriodProblems[failure.code] ?? failure.message : 'No se pudo guardar. Intente de nuevo.'; }
    }
    active.current = false; setBusy(false); setErrors(found);
    if (saved.length) onSaved(saved);
    if (!Object.keys(found).length) next();
  }

  return <form className="admin-form" onSubmit={submit}>
    <p className="section-description">Escriba las dos fechas de lectura de la boleta que quiere calcular. Propusimos el último mes cerrado.</p>
    <fieldset disabled={busy}>
      <label>Lectura anterior<input name="cycle-start" type="date" required max={today} value={cycle.start} onChange={event => setCycle({ ...cycle, start: event.target.value })} /></label>
      <label>Lectura actual<input name="cycle-end" type="date" required max={today} value={cycle.end} onChange={event => setCycle({ ...cycle, end: event.target.value })} /></label>
      {problem ? <p className="notice notice--warning" role="status">{problem}</p> : <p>Cuenta el consumo desde las 00:00 de la primera fecha hasta las 00:00 de la segunda.{month && ` Corresponde a ${monthText(month).toLowerCase()}.`}</p>}
      {!problem && months.length === 2 && <label className="field-wide">El período tiene los mismos días en dos meses. ¿Cuál indica la boleta?
        <select name="cycle-month" required value={month ?? ''} onChange={event => setMonth(event.target.value)}><option value="">Elegir mes</option>{months.map(item => <option key={item} value={item}>{monthText(item)}</option>)}</select></label>}
    </fieldset>
    {!problem && month && !demand && <p className="section-description">Su tarifa no tiene cargos de demanda, así que no necesita lecturas anteriores.</p>}
    {!problem && month && demand && <fieldset disabled={busy}>
      <h3 className="field-wide">Once lecturas anteriores</h3>
      <p>Los cargos de demanda comparan doce meses. {pending.length ? 'Propusimos el mismo día de lectura en cada mes; revise las fechas y guárdelas juntas.' : 'Ya están todas registradas.'}</p>
      {!known && !failed && <p role="status">Comprobando los meses ya calculados…</p>}
      {failed && <p className="notice notice--error" role="alert">No se pudieron comprobar los meses anteriores.<button type="button" onClick={retry}>Reintentar</button></p>}
      {pending.length > 0 && <>
        <div className="cost-guide-field field-wide"><label>Documento de respaldo de estas lecturas<input name="readings-document" placeholder="Ej. Boletas de dic. 2025 a oct. 2026" required pattern=".*\S.*" maxLength={300} value={document} aria-describedby="setup-readings-document" onChange={event => setDocument(event.target.value)} /></label>
          <small id="setup-readings-document">Se guarda junto a cada una de las lecturas.</small></div>
        <label><input type="checkbox" checked={adjust} onChange={event => setAdjust(event.target.checked)} />Ajustar las fechas de algún mes</label>
        <label><input type="checkbox" checked={maxima} onChange={event => setMaxima(event.target.checked)} />Agregar las demandas máximas que indican las boletas (solo si faltan mediciones de esos meses)</label>
      </>}
      <div className="table-scroll"><table className="cost-guide-readings"><thead><tr><th>Mes</th><th>Lectura anterior</th><th>Lectura actual</th>{maxima && pending.length > 0 && <><th>Máximo (kW)</th><th>Máximo en punta (kW)</th></>}<th>Estado</th></tr></thead>
        <tbody>{readings.map(row => {
          const saved = registered.get(row.month), prior = calculated.get(row.month), open = !saved && !prior, entry = value(row), name = monthText(row.month);
          const shown = saved ? [saved.start, saved.end] : prior ? [prior.start_at, prior.end_at] : null;
          const field = (key: keyof Edit, label: string, type: string) => <input type={type} aria-label={`${label}, ${name}`} aria-invalid={errors[row.month] ? true : undefined} aria-describedby={errors[row.month] ? `reading-error-${row.month}` : undefined}
            inputMode={type === 'text' ? 'decimal' : undefined} placeholder={type === 'text' ? 'Ej. 45,2' : undefined} required={type === 'date'} value={entry[key]} onChange={event => edit(row, { [key]: event.target.value })} />;
          return <tr key={row.month}><th scope="row">{name}</th>
            <td>{open && adjust ? field('start', 'Lectura anterior', 'date') : shown ? cycleDate(shown[0], timezone) : entry.start && dateText(entry.start)}</td>
            <td>{open && adjust ? field('end', 'Lectura actual', 'date') : shown ? cycleDate(shown[1], timezone) : entry.end && dateText(entry.end)}</td>
            {maxima && pending.length > 0 && <><td>{open && field('supplied', 'Máximo', 'text')}</td><td>{open && calendar && field('peak', 'Máximo en punta', 'text')}</td></>}
            <td>{errors[row.month] ? <span id={`reading-error-${row.month}`} className="field-error">{errors[row.month]}</span> : <span className={`status ${open ? 'status--off' : ''}`}>{saved ? 'Registrada' : prior ? 'Ya calculada' : 'Por guardar'}</span>}</td></tr>;
        })}</tbody></table></div>
      {registered.size > 0 && <p>Para corregir una lectura registrada, use la <a href="#periodos-demanda">edición avanzada</a>.</p>}
    </fieldset>}
    {Object.keys(errors).length > 0 && <p className="notice notice--error" role="alert">{Object.keys(errors).length === 1 ? 'Hay una lectura por corregir.' : `Hay ${Object.keys(errors).length} lecturas por corregir.`} Las demás se conservan.</p>}
    <div className="cost-guide-actions"><button type="button" onClick={back}>Atrás</button>
      <button className="primary-button" type="submit" disabled={busy || Boolean(problem) || !month || !known}>{busy ? 'Guardando…' : pending.length ? `Guardar ${pending.length === 1 ? 'la lectura' : `${pending.length} lecturas`} y continuar` : 'Continuar'}</button></div>
  </form>;
}
