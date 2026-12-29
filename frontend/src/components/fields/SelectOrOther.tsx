/** Closed list that still accepts a value nobody foresaw, typed in a second field. */
'use client';
import { useState } from 'react';

export type Option = { value: string; label: string; disabled?: boolean };
const other = '__other';

export function SelectOrOther({ label, value, options, onChange, otherOption = 'Otro', otherLabel, placeholder, required = false, maxLength = 300, pattern = '.*\\S.*', title, empty = 'Elegir', id }: {
  label: string; value: string; options: readonly Option[]; onChange: (value: string) => void; otherOption?: string; otherLabel: string; placeholder: string;
  required?: boolean; maxLength?: number; pattern?: string; title?: string; empty?: string; id?: string;
}) {
  const [typing, setTyping] = useState(false);
  const custom = typing || (value !== '' && !options.some(option => option.value === value));
  return <>
    {options.length > 0 && <label>{label}<select id={id} required={required} value={custom ? other : value} onChange={event => {
      const typed = event.target.value === other;
      setTyping(typed); onChange(typed ? '' : event.target.value);
    }}>
      <option value="">{empty}</option>
      {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      <option value={other}>{otherOption}</option>
    </select></label>}
    {(custom || !options.length) && <label>{options.length ? otherLabel : label}<input id={id && (options.length ? `${id}-other` : id)} required={required || custom} maxLength={maxLength} pattern={pattern} title={title}
      placeholder={placeholder} value={value} onChange={event => { setTyping(true); onChange(event.target.value); }} /></label>}
  </>;
}
