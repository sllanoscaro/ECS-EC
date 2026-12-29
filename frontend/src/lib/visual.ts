/** Stable energy-category encoding shared by dashboard, detail charts and breakdowns.
 * Values are tokens from globals.css, so each category keeps its hue in light and dark. */
import type { CategoryId } from './api/consumption';

export const categoryColors: Record<CategoryId, string> = {
  'CAT-01': 'var(--cat-01)', 'CAT-02': 'var(--cat-02)', 'CAT-03': 'var(--cat-03)',
  'CAT-04': 'var(--cat-04)', 'CAT-05': 'var(--cat-05)', 'CAT-06': 'var(--cat-06)', 'CAT-07': 'var(--cat-07)',
};

/** Localize canonical decimal strings without converting energy or money to floating point. */
export function readableDecimal(value: string): string {
  const [integer, fraction] = value.split('.');
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraction === undefined ? '' : ',' + fraction);
}

/** Format a full date and time; an unreadable value is shown as received instead of failing. */
export function fullInstant(value: string, timezone = 'UTC'): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('es-CL', { timeZone: timezone, year: 'numeric', month: 'short',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date);
}

/** Format an instant for reading, retaining original exact value in evidence/title attributes. */
export function shortInstant(value: string, timezone: string, timeOnly = false): string {
  return new Intl.DateTimeFormat('es-CL', { timeZone: timezone,
    ...(timeOnly ? {} : { day: '2-digit', month: 'short' as const }), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
}
