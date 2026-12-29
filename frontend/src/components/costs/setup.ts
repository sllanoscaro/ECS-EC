/** Pure rules of the guided costs setup: plain entries become the same documents the detailed editors save. */
import Decimal from 'decimal.js';
import type { Charge, CycleDetail, DemandPeriodDetail, PeakCalendar, ProfileDetail, ProfileInput, SupplyDetail } from '../../lib/api/costs';
import { calendarDay } from '../consumption/wallTime';

export type NetKind = Exclude<Charge['kind'], 'impuesto' | 'otro_documentado'>;
type Shape = Pick<Charge, 'quantity_unit' | 'vigency_strategy'>;
export const netCharges: ReadonlyArray<Shape & { kind: NetKind; unit: string; hint: string }> = [
  { kind: 'energia', quantity_unit: 'kWh', vigency_strategy: 'exact_intervals', unit: 'CLP por kWh', hint: 'Por la energía consumida' },
  { kind: 'transmision', quantity_unit: 'kWh', vigency_strategy: 'exact_intervals', unit: 'CLP por kWh', hint: 'Por la energía consumida' },
  { kind: 'servicio_publico', quantity_unit: 'kWh', vigency_strategy: 'exact_intervals', unit: 'CLP por kWh', hint: 'Por la energía consumida' },
  { kind: 'fijo', quantity_unit: 'cycle', vigency_strategy: 'cycle_once', unit: 'CLP por boleta', hint: 'Una vez por boleta' },
  { kind: 'potencia_suministrada', quantity_unit: 'kW', vigency_strategy: 'cycle_once', unit: 'CLP por kW', hint: 'Según las demandas máximas de doce meses' },
  { kind: 'demanda_punta', quantity_unit: 'kW', vigency_strategy: 'cycle_once', unit: 'CLP por kW', hint: 'Según la demanda máxima en horas punta' },
];

export type Entry = { applies: boolean; amount: string };
export type TariffDraft = { validFrom: string; document: string; conditions: string; tax: Entry; charges: Record<NetKind, Entry> };
export type PeakDraft = { months: number[]; weekdays: number[]; start: string; end: string; excluded: string[] };
export type Reading = { month: string; start: string; end: string };

/** Read a Chilean amount as canonical decimal text; "1.234" alone could be either value and is rejected. */
export function parseAmount(text: string): string | null {
  const value = text.trim();
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(value)) return null;
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(value)) return new Decimal(value.replaceAll('.', '').replace(',', '.')).toFixed();
  return /^\d+([.,]\d+)?$/.test(value) ? new Decimal(value.replace(',', '.')).toFixed() : null;
}

/** Move the decimal point of exact text, so a percentage never passes through binary or rounded division. */
function scaled(value: string, exponent: number): string {
  const [digits, power = '0'] = value.split('e');
  return new Decimal(`${digits}e${Number(power) + exponent}`).toFixed();
}

/** Civil date of an instant in the building timezone. */
export function localDate(instant: string | Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
}

/** First instant of a civil date, as UTC text. */
export function dateInstant(date: string, timezone: string): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? calendarDay(date, timezone) : null;
  return day ? new Date(day.start).toISOString() : '';
}

export function shiftMonth(month: string, offset: number): string {
  const [year, number] = month.split('-').map(Number);
  const ordinal = year * 12 + number - 1 + offset;
  return `${Math.floor(ordinal / 12)}-${String(ordinal % 12 + 1).padStart(2, '0')}`;
}

/** Same reading day in another month, limited to that month's last day. */
function shiftDate(date: string, offset: number): string {
  const month = shiftMonth(date.slice(0, 7), offset);
  const [year, number] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return `${month}-${String(Math.min(Number(date.slice(8)), last)).padStart(2, '0')}`;
}

/** Offer the last closed calendar month; the person replaces it with the dates of the bill. */
export function lastClosedMonth(now: Date, timezone: string): { start: string; end: string } {
  const month = localDate(now, timezone).slice(0, 7);
  return { start: `${shiftMonth(month, -1)}-01`, end: `${month}-01` };
}

/** Count days per month like the server does; more than two months has no answer. */
function monthDays(start: string, end: string): Array<[string, number]> {
  const from = Date.parse(start + 'T00:00:00Z'), to = Date.parse(end + 'T00:00:00Z');
  if (!(from < to)) return [];
  const last = new Date(to - 86400000).toISOString().slice(0, 10);
  const [first, final] = [start.slice(0, 7), last.slice(0, 7)];
  if (first === final) return [[first, (to - from) / 86400000]];
  if (shiftMonth(first, 1) !== final) return [];
  return [[first, (Date.parse(final + '-01T00:00:00Z') - from) / 86400000], [final, Number(last.slice(8))]];
}

/** Month that a reading period belongs to: the one with more days. A tie returns both candidates. */
export function readingMonths(start: string, end: string): string[] {
  const months = monthDays(start, end);
  if (months.length === 2 && months[0][1] !== months[1][1]) return [months[0][1] > months[1][1] ? months[0][0] : months[1][0]];
  return months.map(([month]) => month);
}

/** Eleven consecutive earlier periods, read on the same day of each month. */
export function previousReadings(start: string, month: string): Reading[] {
  return Array.from({ length: 11 }, (_, index) => ({ month: shiftMonth(month, -index - 1), start: shiftDate(start, -index - 1), end: shiftDate(start, -index) }));
}

/** Months the server already reads from closed calculations of the same meter, without a registered period. */
export function calculatedReadings(cycles: readonly CycleDetail[], sourceId: string, before: string): Map<string, CycleDetail> {
  const matches = new Map<string, CycleDetail[]>();
  for (const cycle of cycles) {
    const result = cycle.calculation;
    const month = result?.snapshot.billing_month_ref;
    if (!result || !month || result.snapshot.schema_version !== 2 || result.execution_state !== 'completado' || result.temporal_state !== 'cerrado'
      || result.snapshot.supply.general_source_id !== sourceId || Date.parse(cycle.end_at) > Date.parse(before)) continue;
    matches.set(month, [...matches.get(month) ?? [], cycle]);
  }
  return new Map([...matches].flatMap(([month, found]) => found.length === 1 ? [[month, found[0]] as const] : []));
}

export function needsDemand(profile: ProfileDetail): boolean {
  return profile.required_kinds.some(kind => kind === 'potencia_suministrada' || kind === 'demanda_punta');
}

/** First month whose peak calendar the calculation consults: the one before the applicable season. */
export function firstPeakMonth(month: string, seasons: readonly number[]): string {
  const active = (value: string) => seasons.includes(Number(value.slice(5)));
  if (active(month)) return month;
  let current = shiftMonth(month, -1);
  for (let step = 0; step < 12 && !active(current); step++) current = shiftMonth(current, -1);
  for (let step = 0; step < 12 && active(current); step++) current = shiftMonth(current, -1);
  return current;
}

const emptyEntry = (applies = true): Entry => ({ applies, amount: '' });
export function emptyTariff(): TariffDraft {
  return { validFrom: '', document: '', conditions: '', tax: emptyEntry(),
    charges: Object.fromEntries(netCharges.map(item => [item.kind, emptyEntry()])) as Record<NetKind, Entry> };
}

/** Recover plain entries, or null when a profile holds conditions that only the detailed editor can show. */
export function tariffDraft(profile: ProfileDetail): TariffDraft | null {
  const [segment] = profile.segments;
  if (profile.segments.length !== 1 || segment.valid_to !== null) return null;
  const validFrom = localDate(segment.valid_from, profile.timezone);
  if (Date.parse(dateInstant(validFrom, profile.timezone)) !== Date.parse(segment.valid_from)) return null;
  const references = [profile.source_refs, segment.source_refs, segment.billing_month_policy.source_refs, ...segment.charges.map(charge => charge.source_refs)];
  const document = profile.source_refs[0];
  if (!document || references.some(list => list.length !== 1 || list[0] !== document)) return null;
  const draft = { ...emptyTariff(), validFrom, document, conditions: profile.territory_conditions };
  const entries = new Map<Charge['kind'], Entry>();
  const net = segment.charges.filter(charge => charge.kind !== 'impuesto');
  for (const charge of segment.charges) {
    const expected = charge.kind === 'impuesto' ? { quantity_unit: 'CLP', vigency_strategy: 'cycle_once' } : netCharges.find(item => item.kind === charge.kind);
    if (!expected || entries.has(charge.kind) || charge.unit_price === null || charge.applicability !== 'always' || charge.quantity_unit !== expected.quantity_unit
      || charge.vigency_strategy !== expected.vigency_strategy || charge.tax_basis !== (charge.kind === 'impuesto' ? 'impuesto_separado' : 'neto')
      || (charge.kind === 'impuesto' && (charge.tax_codes.length !== net.length || net.some(item => !charge.tax_codes.includes(item.code))))) return null;
    entries.set(charge.kind, { applies: true, amount: (charge.kind === 'impuesto' ? scaled(charge.unit_price, 2) : charge.unit_price).replace('.', ',') });
  }
  if (profile.required_kinds.length !== entries.size || profile.required_kinds.some(kind => !entries.has(kind))) return null;
  return { ...draft, tax: entries.get('impuesto') ?? emptyEntry(false),
    charges: Object.fromEntries(netCharges.map(item => [item.kind, entries.get(item.kind) ?? emptyEntry(false)])) as Record<NetKind, Entry> };
}

export function peakDraft(profile: ProfileDetail | null): PeakDraft {
  const calendar = profile?.segments[0]?.peak_calendar;
  return calendar ? { months: [...calendar.months], weekdays: [...calendar.weekdays], start: calendar.start_time, end: calendar.end_time, excluded: [...calendar.excluded_dates] }
    : { months: [], weekdays: [], start: '18:00', end: '22:00', excluded: [] };
}

const ordered = (values: readonly number[]) => [...values].sort((a, b) => a - b);
const calendarContent = (value: PeakDraft) => JSON.stringify([ordered(value.months), ordered(value.weekdays), value.start, value.end, [...value.excluded].sort()]);

/** Name changed hours as another version: registered peak maxima refer to the version they were read with. */
export function peakCalendar(draft: PeakDraft, published: ProfileDetail | null): PeakCalendar {
  const previous = published?.segments.at(-1)?.peak_calendar.version;
  const numbered = previous?.match(/^(.*-v)(\d+)$/);
  const version = !previous ? 'punta-v1' : calendarContent(peakDraft(published)) === calendarContent(draft) ? previous
    : numbered ? `${numbered[1]}${Number(numbered[2]) + 1}` : `${previous}-v2`;
  return { version, months: ordered(draft.months), weekdays: ordered(draft.weekdays), start_time: draft.start, end_time: draft.end, excluded_dates: [...draft.excluded].sort() };
}

/** Compose the complete revision. Rounding and month rules come from the last revision, or the documented defaults. */
export function buildProfile(draft: TariffDraft, calendar: PeakCalendar, latest: ProfileDetail | null, supply: SupplyDetail, timezone: string,
  state: ProfileInput['publication_state']): ProfileInput {
  const references = [draft.document.trim()];
  const base = latest?.segments[0];
  const code = (kind: Charge['kind']) => base?.charges.find(charge => charge.kind === kind)?.code ?? kind;
  const shared = { applicability: 'always', source_refs: references };
  const net: Charge[] = netCharges.filter(item => draft.charges[item.kind].applies).map(item => ({ ...shared, code: code(item.kind), kind: item.kind,
    quantity_unit: item.quantity_unit, unit_price: parseAmount(draft.charges[item.kind].amount), tax_basis: 'neto', vigency_strategy: item.vigency_strategy, tax_codes: [] }));
  const rate = parseAmount(draft.tax.amount);
  const tax: Charge[] = draft.tax.applies ? [{ ...shared, code: code('impuesto'), kind: 'impuesto', quantity_unit: 'CLP', unit_price: rate === null ? null : scaled(rate, -2),
    tax_basis: 'impuesto_separado', vigency_strategy: 'cycle_once', tax_codes: net.map(charge => charge.code) }] : [];
  const charges = [...net, ...tax];
  return { supply_id: supply.id, expected_previous_version_id: latest?.id ?? null, tariff: 'BT4.3', currency: 'CLP', publication_state: state,
    timezone: latest?.timezone ?? timezone, source_refs: references, territory_conditions: draft.conditions.trim(), required_kinds: charges.map(charge => charge.kind),
    segments: [{ valid_from: dateInstant(draft.validFrom, latest?.timezone ?? timezone), valid_to: null, source_refs: references, peak_calendar: calendar,
      historical_rule: base?.historical_rule ?? 'two_monthly_maxima_12_months_v1',
      billing_month_policy: { version: 'mes-mayoritario-v1', mode: 'documented_rule', rule_id: 'cycle_majority_days_v2', ...base?.billing_month_policy, source_refs: references },
      rounding_policy: base?.rounding_policy ?? { precision: 50, quantum: '1', mode: 'ROUND_HALF_UP', stage: 'component' }, charges }] };
}

/** Avoid appending a revision that says the same as the last one. */
export function sameProfile(input: ProfileInput, saved: ProfileDetail | null): boolean {
  if (!saved) return false;
  const content = (value: ProfileInput | ProfileDetail) => JSON.stringify([value.publication_state, value.timezone, value.territory_conditions, value.source_refs, [...value.required_kinds].sort(),
    value.segments.map(segment => [Date.parse(segment.valid_from), segment.source_refs, segment.peak_calendar.version, calendarContent({ months: [...segment.peak_calendar.months],
      weekdays: [...segment.peak_calendar.weekdays], start: segment.peak_calendar.start_time, end: segment.peak_calendar.end_time, excluded: [...segment.peak_calendar.excluded_dates] }),
      segment.charges.map(charge => [charge.kind, charge.code, charge.unit_price && new Decimal(charge.unit_price).toFixed(), [...charge.tax_codes].sort()]).sort()])]);
  return content(input) === content(saved);
}

/** Registered periods by month, only when they end before the cycle that needs them. */
export function registeredReadings(periods: readonly DemandPeriodDetail[], before: string): Map<string, DemandPeriodDetail> {
  return new Map(periods.filter(period => Date.parse(period.end) <= Date.parse(before)).map(period => [period.month, period]));
}
