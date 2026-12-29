/** Calendar periods, list options and axis labels in the building timezone. */
import { expect, it } from 'vitest';
import { availableDates, blockTicks, blockTitle, periodBounds, periodOptions, periodStart } from '../../../src/components/consumption/periods';
import type { Catalog } from '../../../src/lib/api/consumption';
const timezone = 'America/Santiago';

it('starts weeks on Monday, also across a year', () => {
  expect(periodStart('week', '2027-01-03')).toBe('2026-12-28');
  expect(periodStart('week', '2026-12-28')).toBe('2026-12-28');
  expect(periodBounds('year', '2024-02-29', timezone)).toEqual({ start: '2024-01-01T00:00:00-03:00', end: '2025-01-01T00:00:00-03:00', timezone });
  expect(periodBounds('day', '', timezone)).toBeNull();
});
it('offers only periods with history, the most recent first', () => {
  const dates = { first: '2025-12-01', last: '2026-12-29' };
  const weeks = periodOptions('week', dates), months = periodOptions('month', dates);
  expect([weeks.length, weeks[0].value, weeks[weeks.length - 1].value]).toEqual([57, '2026-12-28', '2025-12-01']);
  expect([months.length, months[0].label, months[12].label]).toEqual([13, 'diciembre de 2026', 'diciembre de 2025']);
  expect(periodOptions('year', dates).map(option => option.label)).toEqual(['2026', '2025']);
});
it('includes today before its first reading arrives', () => {
  expect(availableDates({ cutoff_at: '2026-12-30T00:05:00-03:00', default_period: { start: '2026-12-01T00:00:00-03:00', end: '2026-12-30T00:00:00-03:00', timezone } } as Catalog)).toEqual({ first: '2026-12-01', last: '2026-12-30' });
});
it('names grouped blocks and places one label per day or month', () => {
  const hours = ['2026-12-28T22:00:00-03:00', '2026-12-28T23:00:00-03:00', '2026-12-29T00:00:00-03:00'].map((start, i, all) => ({ start, end: all[i + 1] ?? '2026-12-29T01:00:00-03:00' }));
  expect(blockTitle(hours[0], 'hour', timezone)).toBe('22:00–23:00');
  expect(blockTicks(hours, 'hour', timezone).map(tick => tick.label)).toHaveLength(2);
  const month = { start: '2026-03-01T00:00:00-03:00', end: '2026-04-01T00:00:00-03:00' };
  expect(blockTitle(month, 'month', timezone)).toBe('marzo de 2026');
  expect(blockTicks([month], 'month', timezone)[0].label).toContain('mar');
});
