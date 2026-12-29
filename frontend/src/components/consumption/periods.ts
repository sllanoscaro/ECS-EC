/** Calendar periods of the Consumption page; each one fixes the detail that keeps the page readable and fast. */
import type { Catalog, Granularity, Period } from '../../lib/api/consumption';
import { instantLabel, instantMicros } from './format';
import { dayStart, wallCandidates, wallValue } from './wallTime';

export type PeriodKind = 'day' | 'week' | 'month' | 'year';
export const periodKinds: ReadonlyArray<{ value: PeriodKind; label: string; granularity: Granularity; detail: string }> = [
  { value: 'day', label: 'Día', granularity: 'detail', detail: 'cada 15 minutos' },
  { value: 'week', label: 'Semana', granularity: 'hour', detail: 'por hora' },
  { value: 'month', label: 'Mes', granularity: 'day', detail: 'por día' },
  { value: 'year', label: 'Año', granularity: 'month', detail: 'por mes' },
];
/** Find the fixed description of one period kind. */
export function periodKind(kind: PeriodKind) { return periodKinds.find(item => item.value === kind)!; }

/** Move a civil date without involving any timezone. */
export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
/** Name the first civil date of the week (Monday), month or year that contains a date. */
export function periodStart(kind: PeriodKind, date: string): string {
  if (kind === 'day') return date;
  if (kind === 'week') return addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  return kind === 'month' ? `${date.slice(0, 7)}-01` : `${date.slice(0, 4)}-01-01`;
}
/** Name the first civil date after the period that starts on the given date. */
function nextStart(kind: PeriodKind, start: string): string {
  if (kind === 'day') return addDays(start, 1);
  if (kind === 'week') return addDays(start, 7);
  return periodStart(kind, addDays(start, kind === 'month' ? 31 : 366));
}
/** Resolve the whole period that contains a civil date, in the building timezone. */
export function periodBounds(kind: PeriodKind, date: string, timezone: string): Period | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return null;
  const first = periodStart(kind, date);
  const start = dayStart(first, timezone), end = dayStart(nextStart(kind, first), timezone);
  return start && end ? { start, end, timezone } : null;
}

/** Limit the choices to dates with history, from the first reading to the day of the query. */
export function availableDates(catalog: Catalog): { first: string; last: string } {
  const first = wallValue(catalog.default_period.start).slice(0, 10), today = wallValue(catalog.cutoff_at).slice(0, 10);
  return { first, last: today < first ? first : today };
}
/** List the periods of one kind that touch the available dates, the most recent first. */
export function periodOptions(kind: PeriodKind, { first, last }: { first: string; last: string }): { value: string; label: string }[] {
  const options = [];
  for (let start = periodStart(kind, last); start >= periodStart(kind, first); start = periodStart(kind, addDays(start, -1))) {
    options.push({ value: start, label: periodLabel(kind, start) });
  }
  return options;
}

const civil = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', ...options });
/** Describe a period by its first civil date. */
export function periodLabel(kind: PeriodKind, start: string): string {
  const date = new Date(`${start}T00:00:00Z`);
  if (kind === 'day') return civil({ dateStyle: 'full' }).format(date);
  if (kind === 'week') return civil({ day: 'numeric', month: 'short', year: 'numeric' }).formatRange(date, new Date(`${addDays(start, 6)}T00:00:00Z`));
  return civil(kind === 'month' ? { month: 'long', year: 'numeric' } : { year: 'numeric' }).format(date);
}

export type HourOption = { value: string; label: string };
/** List the hours of one real day; a clock change removes or repeats the affected hour. */
export function dayHours(date: string, timezone: string): HourOption[] {
  const bounds = periodBounds('day', date, timezone);
  if (!bounds) return [];
  const hours = Array.from({ length: 24 }, (_, hour) => wallCandidates(`${date}T${String(hour).padStart(2, '0')}:00`, timezone)).flat()
    .filter(value => instantMicros(value) > instantMicros(bounds.start) && instantMicros(value) < instantMicros(bounds.end));
  return [...[bounds.start, ...hours].map(value => ({ value, label: instantLabel(value, timezone).replace(/^.*?(\d\d:\d\d)/, '$1') })), { value: bounds.end, label: '24:00' }];
}

const local = new Map<string, Intl.DateTimeFormat>();
/** Name one grouped block briefly: an hour range, a day or a month. */
export function blockTitle(block: { start: string; end: string }, granularity: Granularity, timezone: string): string {
  const format = (options: Intl.DateTimeFormatOptions, value: string) => {
    const key = timezone + JSON.stringify(options);
    if (!local.has(key)) local.set(key, new Intl.DateTimeFormat('es-CL', { timeZone: timezone, ...options }));
    return local.get(key)!.format(new Date(value));
  };
  const clock = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  if (granularity === 'hour') return `${format(clock, block.start)}–${format(clock, block.end)}`;
  if (granularity === 'day') return format({ weekday: 'short', day: 'numeric', month: 'short' }, block.start);
  return format(granularity === 'month' ? { month: 'long', year: 'numeric' } : { year: 'numeric' }, block.start);
}

/** Place axis labels under the days or months they name; a week groups its hours by day. */
export function blockTicks(blocks: readonly { start: string; end: string }[], granularity: Granularity, timezone: string): { at: bigint; label: string }[] {
  const options: Intl.DateTimeFormatOptions = granularity === 'hour' ? { weekday: 'short', day: 'numeric' }
    : granularity === 'day' ? { day: 'numeric' } : granularity === 'month' ? { month: 'short' } : { year: 'numeric' };
  const format = new Intl.DateTimeFormat('es-CL', { timeZone: timezone, ...options });
  const groups: { label: string; start: bigint; end: bigint }[] = [];
  for (const block of blocks) {
    const label = format.format(new Date(block.start)), previous = groups[groups.length - 1];
    if (previous?.label === label) previous.end = instantMicros(block.end);
    else groups.push({ label, start: instantMicros(block.start), end: instantMicros(block.end) });
  }
  return groups.map(group => ({ at: (group.start + group.end) / 2n, label: group.label }));
}
