/** Rules that turn the guide's plain entries into the documents validated by the server. */
import { describe, expect, it } from 'vitest';
import type { ProfileDetail, ProfileInput, SupplyDetail } from '../../src/lib/api/costs';
import { buildProfile, dateInstant, emptyTariff, firstPeakMonth, lastClosedMonth, parseAmount, peakCalendar, peakDraft, previousReadings, readingMonths, sameProfile, tariffDraft, type PeakDraft } from '../../src/components/costs/setup';

const zone = 'America/Santiago';
const supply = { id: 'supply', general_source_id: 'meter' } as SupplyDetail;
const winter: PeakDraft = { months: [9, 4, 5, 6, 7, 8], weekdays: [0, 1, 2, 3, 4], start: '18:00', end: '22:00', excluded: [] };
const saved = (input: ProfileInput, id = 'saved'): ProfileDetail => ({ ...input, id, revision: 1, previous_version_id: null, created_at: '', retain_until: '' });

/** A complete tariff without the public service charge. */
function tariff() {
  const draft = { ...emptyTariff(), validFrom: '2025-11-01', document: ' Pliego de prueba ', conditions: 'Comuna de prueba', tax: { applies: true, amount: '19' } };
  draft.charges = { ...draft.charges, energia: { applies: true, amount: '123,45' }, transmision: { applies: true, amount: '8' }, servicio_publico: { applies: false, amount: '' },
    fijo: { applies: true, amount: '1.234.567' }, potencia_suministrada: { applies: true, amount: '1000' }, demanda_punta: { applies: true, amount: '500' } };
  return draft;
}

describe('amounts', () => {
  it.each([['123,45', '123.45'], ['0.5', '0.5'], ['12.345,6', '12345.6'], ['1234', '1234'], ['0.123', '0.123']])('reads %s', (text, value) => expect(parseAmount(text)).toBe(value));
  it.each(['1.234', '', '-5', '1,2,3', 'abc', '1e5'])('rejects %s', text => expect(parseAmount(text)).toBeNull());
});

describe('periods', () => {
  it('proposes the last closed month in the building timezone', () => {
    expect(lastClosedMonth(new Date('2026-12-01T02:00:00Z'), zone)).toEqual({ start: '2026-10-01', end: '2026-11-01' });
    expect(lastClosedMonth(new Date('2027-01-01T12:00:00Z'), zone)).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });
  it('attributes a period to the month with more days and exposes ties', () => {
    expect(readingMonths('2026-11-01', '2026-12-01')).toEqual(['2026-11']);
    expect(readingMonths('2026-10-20', '2026-11-20')).toEqual(['2026-11']);
    expect(readingMonths('2026-04-16', '2026-05-16')).toEqual(['2026-04', '2026-05']);
    expect(readingMonths('2026-05-01', '2026-05-01')).toEqual([]);
    expect(readingMonths('2026-01-10', '2026-04-10')).toEqual([]);
  });
  it('chains eleven earlier readings and limits the day to short months', () => {
    const rows = previousReadings('2026-11-01', '2026-11');
    expect(rows).toHaveLength(11);
    expect(rows[0]).toEqual({ month: '2026-10', start: '2026-10-01', end: '2026-11-01' });
    expect(rows[10]).toEqual({ month: '2025-12', start: '2025-12-01', end: '2026-01-01' });
    expect(previousReadings('2026-03-31', '2026-04')[0]).toEqual({ month: '2026-03', start: '2026-02-28', end: '2026-03-31' });
  });
  it('resolves local midnight, including the day whose midnight does not exist', () => {
    expect(dateInstant('2026-11-01', zone)).toBe('2026-11-01T03:00:00.000Z');
    expect(dateInstant('2026-09-06', zone)).toBe('2026-09-06T04:00:00.000Z');
    expect(dateInstant('', zone)).toBe('');
  });
  it('finds how far back the peak calendar is consulted', () => {
    expect(firstPeakMonth('2026-11', winter.months)).toBe('2026-03');
    expect(firstPeakMonth('2027-03', winter.months)).toBe('2026-03');
    expect(firstPeakMonth('2026-06', winter.months)).toBe('2026-06');
  });
});

describe('tariff', () => {
  const input = buildProfile(tariff(), peakCalendar(winter, null), null, supply, zone, 'published');
  it('composes documented charges, tax basis and shared references', () => {
    const [segment] = input.segments;
    expect(input.required_kinds).toEqual(['energia', 'transmision', 'fijo', 'potencia_suministrada', 'demanda_punta', 'impuesto']);
    expect(segment.charges.map(charge => charge.unit_price)).toEqual(['123.45', '8', '1234567', '1000', '500', '0.19']);
    expect(segment.charges.at(-1)).toMatchObject({ quantity_unit: 'CLP', tax_basis: 'impuesto_separado', tax_codes: ['energia', 'transmision', 'fijo', 'potencia_suministrada', 'demanda_punta'] });
    expect(new Set([input, segment, segment.billing_month_policy, ...segment.charges].flatMap(item => item.source_refs))).toEqual(new Set(['Pliego de prueba']));
    expect(segment.peak_calendar).toMatchObject({ version: 'punta-v1', months: [4, 5, 6, 7, 8, 9] });
  });
  it('recovers the same entries and recognizes an unchanged revision', () => {
    const profile = saved(input), draft = tariffDraft(profile)!;
    expect(draft.charges.energia).toEqual({ applies: true, amount: '123,45' });
    expect(draft.charges.servicio_publico.applies).toBe(false);
    expect(draft.tax).toEqual({ applies: true, amount: '19' });
    expect(sameProfile(buildProfile(draft, peakCalendar(peakDraft(profile), profile), profile, supply, zone, 'published'), profile)).toBe(true);
    draft.charges.energia.amount = '124';
    expect(sameProfile(buildProfile(draft, peakCalendar(winter, profile), profile, supply, zone, 'published'), profile)).toBe(false);
  });
  it('renames changed peak hours and keeps the name of equal ones', () => {
    const profile = saved(input);
    expect(peakCalendar({ ...winter, months: [4, 5, 6, 7, 8, 9] }, profile).version).toBe('punta-v1');
    expect(peakCalendar({ ...winter, end: '23:00' }, profile).version).toBe('punta-v2');
  });
  it('keeps the rules of the last revision and leaves detailed profiles to their editor', () => {
    const [segment] = input.segments;
    const custom = saved({ ...input, segments: [{ ...segment, rounding_policy: { ...segment.rounding_policy, stage: 'total' }, charges: segment.charges.map(charge => charge.kind === 'energia' ? { ...charge, code: 'energy' } : { ...charge, tax_codes: charge.tax_codes.map(code => code === 'energia' ? 'energy' : code) }) }] });
    const next = buildProfile(tariffDraft(custom)!, peakCalendar(winter, custom), custom, supply, zone, 'draft');
    expect(next.segments[0].rounding_policy.stage).toBe('total');
    expect(next.segments[0].charges[0].code).toBe('energy');
    expect(next.expected_previous_version_id).toBe('saved');
    expect(tariffDraft(saved({ ...input, segments: [{ ...segment, valid_to: '2026-01-01T03:00:00Z' }, { ...segment, valid_from: '2026-01-01T03:00:00Z' }] }))).toBeNull();
    expect(tariffDraft(saved({ ...input, segments: [{ ...segment, charges: segment.charges.map(charge => ({ ...charge, source_refs: ['Otro documento'] })) }] }))).toBeNull();
  });
});
