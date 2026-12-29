/** Draft filters apply atomically on submit; each period kind sends one exact calendar range. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConsumptionFilters } from '../../../src/components/consumption/ConsumptionFilters';
import type { PeriodKind } from '../../../src/components/consumption/periods';
import type { Catalog } from '../../../src/lib/api/consumption';
afterEach(cleanup);
const timezone = 'America/Santiago';
const catalog: Catalog = {building_id:'synthetic', timezone, cutoff_at:'2026-12-29T19:20:00-03:00', default_period:{start:'2025-12-01T00:00:00-03:00', end:'2026-12-29T19:15:00-03:00', timezone}, categories: [{id:'CAT-01' as const,name:'Total'}, {id:'CAT-05' as const,name:'Enchufes'}].map(category => ({...category,scope:'Edificio sintético',has_meter:true,source_mode:'measured' as const,base_categories:[],category_revision:1}))};
/** Open the filters with one kind already applied. */
function open(kind: PeriodKind) {
  const apply = vi.fn();
  render(<ConsumptionFilters catalog={catalog} category="CAT-01" kind={kind} apply={apply} />);
  return { apply, consult: () => fireEvent.click(screen.getByRole('button', {name:'Consultar'})) };
}

it('shows only the control of the chosen period and applies nothing before Consultar', () => {
  const { apply, consult } = open('week');
  expect(screen.getAllByRole('radio').map(radio => (radio as HTMLInputElement).labels![0].textContent)).toEqual(['Día','Semana','Mes','Año']);
  expect(screen.queryByLabelText('Hora de inicio')).toBeNull();
  fireEvent.click(screen.getByLabelText('Mes'));
  expect(screen.queryByRole('combobox', {name:'Semana'})).toBeNull();
  fireEvent.change(screen.getByLabelText('Categoría'), {target:{value:'CAT-05'}});
  expect(apply).not.toHaveBeenCalled();
  consult();
  expect(apply).toHaveBeenCalledExactlyOnceWith('CAT-05', 'month', {start:'2026-12-01T00:00:00-03:00', end:'2027-01-01T00:00:00-03:00', timezone});
});
it.each([
  ['week', 'Semana', '2026-11-30', '2026-11-30T00:00:00-03:00', '2026-12-07T00:00:00-03:00'],
  ['week', 'Semana', '2026-08-31', '2026-08-31T00:00:00-04:00', '2026-09-07T00:00:00-03:00'],
  ['month', 'Mes', '2026-02-01', '2026-02-01T00:00:00-03:00', '2026-03-01T00:00:00-03:00'],
  ['year', 'Año', '2025-01-01', '2025-01-01T00:00:00-03:00', '2026-01-01T00:00:00-03:00'],
] as const)('sends the whole %s chosen in the list', (kind, label, value, start, end) => {
  const { apply, consult } = open(kind);
  fireEvent.change(screen.getByRole('combobox', {name:label}), {target:{value}});
  consult();
  expect(apply).toHaveBeenCalledExactlyOnceWith('CAT-01', kind, {start, end, timezone});
});
it('keeps the chosen date when the period kind changes', () => {
  open('month');
  fireEvent.change(screen.getByRole('combobox', {name:'Mes'}), {target:{value:'2026-03-01'}});
  fireEvent.click(screen.getByLabelText('Día'));
  expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-03-01');
  fireEvent.click(screen.getByLabelText('Semana'));
  expect((screen.getByRole('combobox', {name:'Semana'}) as HTMLSelectElement).value).toBe('2026-02-23');
});
it.each([
  ['2026-11-30', '2026-11-30T00:00:00-03:00', '2026-12-01T00:00:00-03:00'],
  ['2026-04-04', '2026-04-04T00:00:00-03:00', '2026-04-05T00:00:00-04:00'],
  ['2026-09-06', '2026-09-06T01:00:00-03:00', '2026-09-07T00:00:00-03:00'],
])('queries the entire local day %s when no hours are chosen', (date, start, end) => {
  const { apply, consult } = open('day');
  fireEvent.change(screen.getByLabelText('Fecha'), {target:{value:date}});
  consult();
  expect(apply).toHaveBeenCalledExactlyOnceWith('CAT-01', 'day', {start, end, timezone});
});
it('narrows a day by hours, keeps them for another day and rejects an inverted range', () => {
  const { apply, consult } = open('day');
  fireEvent.change(screen.getByLabelText('Hora de inicio'), {target:{value:'08:00'}});
  fireEvent.change(screen.getByLabelText('Hora de término'), {target:{value:'12:00'}});
  fireEvent.change(screen.getByLabelText('Fecha'), {target:{value:'2026-07-01'}});
  consult();
  expect(apply).toHaveBeenCalledExactlyOnceWith('CAT-01', 'day', {start:'2026-07-01T08:00:00-04:00', end:'2026-07-01T12:00:00-04:00', timezone});
  fireEvent.change(screen.getByLabelText('Hora de término'), {target:{value:'07:00'}});
  consult();
  expect(apply).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alert').textContent).toContain('posterior a la hora de inicio');
});
it('tells apart a repeated hour and omits a missing one', () => {
  const { apply, consult } = open('day');
  fireEvent.change(screen.getByLabelText('Fecha'), {target:{value:'2026-04-04'}});
  fireEvent.change(screen.getByLabelText('Hora de inicio'), {target:{value:'23:00 (después del cambio de hora)'}});
  consult();
  expect(apply.mock.calls[0][2].start).toBe('2026-04-04T23:00:00-04:00');
  fireEvent.change(screen.getByLabelText('Fecha'), {target:{value:'2026-09-06'}});
  expect([...(screen.getByLabelText('Hora de inicio') as HTMLSelectElement).options][0].value).toBe('01:00');
});
