/** Timezone chosen by place name; a stored zone outside the browser's list stays selectable. */
import { timezoneLabel, timezoneOptions } from './timezone';

export function TimezoneSelect({ label, value, onChange, id }: { label: string; value: string; onChange: (value: string) => void; id?: string }) {
  const { chile, others } = timezoneOptions();
  return <label>{label}<select id={id} required value={value} onChange={event => onChange(event.target.value)}>
    {!chile.includes(value) && !others.includes(value) && <option value={value}>{value ? timezoneLabel(value) : 'Elegir zona'}</option>}
    <optgroup label="Chile">{chile.map(zone => <option key={zone} value={zone}>{timezoneLabel(zone)}</option>)}</optgroup>
    <optgroup label="Otros lugares">{others.map(zone => <option key={zone} value={zone}>{timezoneLabel(zone)}</option>)}</optgroup>
  </select></label>;
}
