/** Three explicit color schemes as native radios; the system preference is the default. */
"use client";
import { useSyncExternalStore } from 'react';
import { chooseTheme, currentTheme, subscribeTheme, type Theme } from '../../lib/theme';
import { Icon } from './Icon';

const options: ReadonlyArray<[Theme, string, string]> = [['light', 'Claro', 'sun'], ['dark', 'Oscuro', 'moon'], ['system', 'Sistema', 'monitor']];

/** Show text in the expanded sidebar and icons, still named for assistive technology, in the rail. */
export function ThemeSelector() {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, currentTheme, () => 'system');
  return <fieldset className="theme-selector"><legend className="sr-only">Tema de la interfaz</legend>
    {options.map(([value, label, icon]) => <label key={value} title={label}><input type="radio" name="theme" value={value} checked={theme === value} onChange={() => chooseTheme(value)} /><Icon name={icon} /><span>{label}</span></label>)}
  </fieldset>;
}
