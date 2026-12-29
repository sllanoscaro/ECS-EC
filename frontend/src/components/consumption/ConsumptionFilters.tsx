/** Period filters by calendar unit: one day with optional hours, or a whole week, month or year. */
"use client";
import { useState, type FormEvent } from 'react';
import type { Catalog, CategoryId, Period } from '../../lib/api/consumption';
import { CategorySelector } from './CategorySelector';
import { instantMicros } from './format';
import { availableDates, dayHours, periodBounds, periodKind, periodKinds, periodOptions, periodStart, type PeriodKind } from './periods';

/** Keep edits as a draft until Consultar; switching the period stays around the date already chosen. */
export function ConsumptionFilters({ catalog, category, kind, apply }: {
  catalog: Catalog; category: CategoryId; kind: PeriodKind; apply: (category: CategoryId, kind: PeriodKind, value: Period) => void;
}) {
  const dates = availableDates(catalog), timezone = catalog.timezone;
  const [draftCategory, setDraftCategory] = useState(category);
  const [draftKind, setDraftKind] = useState(kind);
  const [date, setDate] = useState(dates.last);
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [error, setError] = useState('');
  const hours = draftKind === 'day' ? dayHours(date, timezone) : [];
  const starts = hours.slice(0, -1), ends = hours.slice(1);
  /** Keep the draft date inside the available history so every period kind can show it. */
  function choose(value: string) {
    setDate(value && value < dates.first ? dates.first : value > dates.last ? dates.last : value);
    setError('');
  }
  /** Hours are remembered by their local label, so they stay when only the day changes. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const bounds = periodBounds(draftKind, date, timezone);
    if (!bounds) { setError('Elija un día para consultar.'); return; }
    const start = starts.find(hour => hour.label === from)?.value ?? bounds.start;
    const end = ends.find(hour => hour.label === until)?.value ?? bounds.end;
    if (instantMicros(start) >= instantMicros(end)) { setError('La hora de término debe ser posterior a la hora de inicio.'); return; }
    setError(''); apply(draftCategory, draftKind, { start, end, timezone });
  }
  return <><form className="consumption-filters panel" onSubmit={submit}>
    <CategorySelector categories={catalog.categories} value={draftCategory} onChange={setDraftCategory} />
    <fieldset className="period-toggle"><legend>Período</legend><div className="segmented">
      {periodKinds.map(item => <label key={item.value}><input type="radio" name="consumption-period" value={item.value} checked={draftKind === item.value}
        onChange={() => { setDraftKind(item.value); if (!date) choose(dates.last); setError(''); }} /><span>{item.label}</span></label>)}
    </div></fieldset>
    {draftKind === 'day' ? <>
      <label>Fecha<input id="consumption-day" type="date" required min={dates.first} max={dates.last} value={date} onChange={event => { setDate(event.target.value); setError(''); }} /></label>
      <label>Hora de inicio<select value={starts.some(hour => hour.label === from) ? from : starts[0]?.label ?? ''} onChange={event => { setFrom(event.target.value); setError(''); }}>
        {starts.map(hour => <option key={hour.value} value={hour.label}>{hour.label}</option>)}</select></label>
      <label>Hora de término<select value={ends.some(hour => hour.label === until) ? until : ends[ends.length - 1]?.label ?? ''} onChange={event => { setUntil(event.target.value); setError(''); }}>
        {ends.map(hour => <option key={hour.value} value={hour.label}>{hour.label}</option>)}</select></label>
    </> : <label className="period-choice">{periodKind(draftKind).label}<select value={periodStart(draftKind, date)} onChange={event => choose(event.target.value)}>
      {periodOptions(draftKind, dates).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    <button id="consult-consumption" className="primary-button" type="submit">Consultar</button>
  </form>{error && <p className="notice notice--error" role="alert">{error}</p>}</>;
}
