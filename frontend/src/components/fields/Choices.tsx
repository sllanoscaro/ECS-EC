/** Controls for values that come from a short list, or for several entries of the same kind. */
'use client';
import { useState } from 'react';
import { dateText } from '../costs/presentation';

/** Independent toggles for a short closed list. */
export function Choices<T extends string | number>({ legend, options, selected, onChange }: { legend: string; options: ReadonlyArray<{ value: T; label: string }>;
  selected: readonly T[]; onChange: (value: T[]) => void }) {
  return <fieldset className="cost-guide-choices"><legend>{legend}</legend><div>{options.map(option => <label key={option.value}><input type="checkbox" checked={selected.includes(option.value)}
    onChange={event => onChange(event.target.checked ? [...selected, option.value] : selected.filter(value => value !== option.value))} />{option.label}</label>)}</div></fieldset>;
}

/** Collect calendar dates one at a time, kept in order and without duplicates. */
export function DateList({ label = 'Fecha', dates, onChange }: { label?: string; dates: readonly string[]; onChange: (value: string[]) => void }) {
  const [date, setDate] = useState('');
  return <>
    <div className="cost-guide-dates"><label>{label}<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      <button type="button" disabled={!date || dates.includes(date)} onClick={() => { onChange([...dates, date].sort()); setDate(''); }}>Añadir fecha</button></div>
    {dates.length > 0 && <ul className="record-list">{dates.map(item => <li key={item}>{dateText(item)}<button type="button" onClick={() => onChange(dates.filter(value => value !== item))}>Quitar<span className="sr-only"> {dateText(item)}</span></button></li>)}</ul>}
  </>;
}

/** One entry per line; blank lines stay visible while typing but are not part of the value. */
export function LinesField({ label, value, onChange, placeholder }: { label: string; value: readonly string[]; onChange: (value: string[]) => void; placeholder: string }) {
  const [text, setText] = useState(value.join('\n'));
  const lines = (content: string) => content.split('\n').filter(line => line.trim());
  const shown = lines(text).join('\n') === value.join('\n') ? text : value.join('\n');
  return <label>{label}<textarea placeholder={placeholder} value={shown} onChange={event => { setText(event.target.value); onChange(lines(event.target.value)); }} /></label>;
}
