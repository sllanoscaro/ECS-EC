/** Local date filters keep exact boundaries, including hours repeated or skipped by a clock change. */
"use client";
import { useState, type FormEvent } from 'react';
import type { Catalog, CategoryId, Period } from '../../lib/api/consumption';
import { CategorySelector } from './CategorySelector';
import { instantMicros } from './format';
import { RepeatedHour } from '../fields/InstantField';
import { calendarDay, wallCandidates, wallValue } from './wallTime';

/** Submit only existing wall instants; ask which pass of a repeated hour applies without discarding precision. */
export function ConsumptionFilters({ catalog, category, period, apply }: {
  catalog: Catalog; category: CategoryId; period: Period; apply: (category: CategoryId, value: Period, selection: 'day' | 'range') => void;
}) {
  const [draftCategory, setDraftCategory] = useState(category);
  const [day, setDay] = useState('');
  const [start, setStart] = useState(wallValue(period.start).slice(0, 16));
  const [end, setEnd] = useState(wallValue(period.end).slice(0, 16));
  const [startChoice, setStartChoice] = useState(period.start);
  const [endChoice, setEndChoice] = useState(period.end);
  const [error, setError] = useState('');
  const starts = wallCandidates(start, period.timezone), ends = wallCandidates(end, period.timezone);
  function selectDay(date: string) {
    setDay(date);
    const bounds = calendarDay(date, period.timezone);
    setStart(bounds ? wallValue(bounds.start).slice(0, 16) : '');
    setEnd(bounds ? wallValue(bounds.end).slice(0, 16) : '');
    setStartChoice(bounds?.start ?? '');
    setEndChoice(bounds?.end ?? '');
    setError(date && !bounds ? 'La fecha seleccionada no tiene un día válido en la zona del edificio.' : '');
  }
  /** Retain invalid drafts and the previous query; no implicit correction of nonexistent local times. */
  function submit(event: FormEvent) {
    event.preventDefault();
    // Untouched minute controls retain the original exact boundary, including fractional seconds.
    const lower = start === wallValue(period.start).slice(0, 16) && startChoice === period.start ? period.start : starts.length === 1 ? starts[0] : starts.find(v => v === startChoice);
    const upper = end === wallValue(period.end).slice(0, 16) && endChoice === period.end ? period.end : ends.length === 1 ? ends[0] : ends.find(v => v === endChoice);
    if (!lower || !upper || instantMicros(lower) >= instantMicros(upper)) { setError('Revise las fechas y horas. Desde debe ser anterior a Hasta; si la hora se repite por el cambio de hora, elija cuál.'); return; }
    setError(''); apply(draftCategory, { start: lower, end: upper, timezone: period.timezone }, day ? 'day' : 'range');
  }
  return <><form className="consumption-filters panel" onSubmit={submit}>
    <CategorySelector categories={catalog.categories} value={draftCategory} onChange={setDraftCategory} />
    <label>Día completo<input id="consumption-day" type="date" value={day} onChange={event => selectDay(event.target.value)} /></label>
    <label>Desde<input required type="datetime-local" step="60" value={start} onChange={e => { setDay(''); setStart(e.target.value); setStartChoice(''); }} /></label>
    {starts.length > 1 && <RepeatedHour label="Desde" options={starts} value={starts.find(value => value.slice(-6) === startChoice.slice(-6)) ?? ''} onChange={value => { setDay(''); setStartChoice(value); }} />}
    <label>Hasta<input required type="datetime-local" step="60" value={end} onChange={e => { setDay(''); setEnd(e.target.value); setEndChoice(''); }} /></label>
    {ends.length > 1 && <RepeatedHour label="Hasta" options={ends} value={ends.find(value => value.slice(-6) === endChoice.slice(-6)) ?? ''} onChange={value => { setDay(''); setEndChoice(value); }} />}
    <button id="consult-consumption" className="primary-button" type="submit">Consultar</button>
  </form>{error && <p className="notice notice--error" role="alert">{error}</p>}</>;
}
