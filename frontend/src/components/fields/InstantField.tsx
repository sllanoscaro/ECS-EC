/** Date and time in local wall time that yields the exact instant the server expects. */
'use client';
import { useState } from 'react';
import { localMinute, wallCandidates } from '../consumption/wallTime';

/** Tell apart the two passes of an hour that the clock change repeats, without showing offsets. */
export function RepeatedHour({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string; onChange: (value: string) => void }) {
  return <label>{label}: esta hora ocurre dos veces<select required value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Elegir cuál</option>
    {options.map((option, index) => <option key={option} value={option}>{index === 0 ? 'Antes del cambio de hora' : 'Después del cambio de hora'}</option>)}
  </select></label>;
}

/** Keep a received instant intact until it is edited. An hour that is missing or not yet resolved is reported as empty. */
export function InstantField({ label, value, timezone, onChange, required = false, id }: { label: string; value: string; timezone: string;
  onChange: (value: string) => void; required?: boolean; id?: string }) {
  const [entry, setEntry] = useState<{ wall: string; value: string; timezone: string } | null>(null);
  const current = entry?.value === value && entry.timezone === timezone ? entry : null;
  const wall = current?.wall ?? localMinute(value, timezone);
  const candidates = current ? wallCandidates(wall, timezone) : [];
  function choose(next: string, instant: string) {
    setEntry({ wall: next, value: instant, timezone });
    onChange(instant);
  }
  return <><label>{label}<input id={id} type="datetime-local" step="60" required={required} value={wall}
    ref={input => { input?.setCustomValidity(current?.wall && !candidates.length ? 'Esta hora no existe por el cambio de hora. Elija otra.' : ''); }}
    onChange={event => {
      const options = wallCandidates(event.target.value, timezone);
      choose(event.target.value, options.length === 1 ? options[0] : '');
    }} /></label>
    {candidates.length > 1 && <RepeatedHour label={label} options={candidates} value={value} onChange={instant => choose(wall, instant)} />}</>;
}
