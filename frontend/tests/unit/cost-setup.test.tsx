/** The guide saves one document per step, resumes from saved state and never calculates on its own. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { consumptionApi, type Configuration } from '../../src/lib/api/consumption';
import { costsApi, financialApi, type CalculationDetail, type DemandPeriodDetail, type ProfileDetail, type ProfilePage, type SupplyDetail } from '../../src/lib/api/costs';
import { Problem } from '../../src/lib/api/session';
import { CostSetup } from '../../src/components/costs/CostSetup';
import { useState } from 'react';

const stamp = '2026-12-29T12:00:00Z';
const configuration = (measured = true) => ({ timezone: 'America/Santiago', categories: [{ category_id: 'CAT-01', has_meter: measured, source_id: measured ? 'meter' : null, source_label: measured ? 'Medidor de prueba' : null }] }) as unknown as Configuration;
const page = (latest: ProfileDetail | null = null, published: ProfileDetail | null = null): ProfilePage => ({ items: latest ? [latest] : [], next_cursor: null, cutoff_at: stamp,
  latest_version_id: latest?.id ?? null, selected_published_version_id: published?.id ?? null, latest_version: latest, selected_published_version: published });
const supplyOf = (extra: Partial<SupplyDetail> = {}): SupplyDetail => ({ id: 'supply', revision: 1, created_at: stamp, retain_until: stamp, general_board_ref: 'Tablero', category_id: 'CAT-01', general_source_id: 'meter',
  distributor: 'Distribuidora', location: 'Calle 1', connection_conditions: 'Empalme', document_refs: ['Boleta 1'], measurement_point_differences: [], ...extra });

/** Keep the saved supply where the page keeps it. */
function Harness({ initial = null, onCalculated = () => undefined }: { initial?: SupplyDetail | null; onCalculated?: (value: CalculationDetail) => void }) {
  const [supply, setSupply] = useState(initial);
  return <CostSetup supply={supply} onSupply={setSupply} onProfile={() => undefined} onPeriods={() => undefined} onCalculated={onCalculated} />;
}
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { level: 2, name });

let revision = 0;
beforeEach(() => {
  revision = 0;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(stamp) });
  vi.spyOn(consumptionApi, 'configuration').mockResolvedValue(configuration());
  vi.spyOn(financialApi, 'profiles').mockResolvedValue(page());
  vi.spyOn(financialApi, 'demandPeriods').mockResolvedValue([]);
  vi.spyOn(costsApi, 'cycles').mockResolvedValue({ items: [], next_cursor: null, cutoff_at: stamp });
  vi.spyOn(financialApi, 'saveSupply').mockImplementation(async body => supplyOf(body));
  vi.spyOn(financialApi, 'saveProfile').mockImplementation(async body => ({ ...body, id: `profile-${++revision}`, revision, previous_version_id: body.expected_previous_version_id, created_at: stamp, retain_until: stamp }));
  vi.spyOn(financialApi, 'saveDemandPeriod').mockImplementation(async body => ({ ...body, id: body.month, revision: 1, created_at: stamp, retain_until: stamp }) as DemandPeriodDetail);
  vi.spyOn(costsApi, 'calculate').mockResolvedValue({ id: 'calculation', revision: 1, execution_state: 'completado', complete_total: '1234567', available_subtotal: '1234567', reason_codes: [] } as unknown as CalculationDetail);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

/** Complete steps 1 to 3 with the visible labels only. */
async function publishTariff() {
  await title('Suministro general');
  type(/Nombre del tablero/, 'Tablero norte'); type(/Empresa distribuidora/, '__other'); type('Nombre de la distribuidora', 'Distribuidora'); type(/Dirección/, 'Calle 1'); type(/Condiciones de conexión/, 'Empalme'); type(/Documento de respaldo/, 'Boleta 1');
  press('Guardar y continuar');
  await title('Cargos de la tarifa BT4.3');
  press('Usar 1 de noviembre de 2025'); type(/Pliego o documento/, 'Pliego'); type(/Comuna o sector/, 'Comuna');
  for (const [kind, price] of [['energia', '100,5'], ['transmision', '8'], ['fijo', '2000'], ['potencia_suministrada', '1000'], ['demanda_punta', '500'], ['impuesto', '19']]) {
    fireEvent.change(document.getElementById(`setup-price-${kind}`)!, { target: { value: price } });
  }
  fireEvent.click(document.getElementById('setup-applies-servicio_publico')!);
  press('Guardar y continuar');
  await title('Horas punta');
  for (const month of ['Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre']) fireEvent.click(screen.getByLabelText(month));
  for (const day of ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes']) fireEvent.click(screen.getByLabelText(day));
  press('Publicar tarifa y continuar');
  await title('Período de la boleta y lecturas anteriores');
}

it('goes from an empty configuration to the first calculation', async () => {
  const onCalculated = vi.fn();
  render(<Harness onCalculated={onCalculated} />);
  await publishTariff();
  expect(vi.mocked(financialApi.saveSupply).mock.calls[0][0]).toMatchObject({ general_source_id: 'meter', general_board_ref: 'Tablero norte', document_refs: ['Boleta 1'] });
  const [draft, published] = vi.mocked(financialApi.saveProfile).mock.calls.map(call => call[0]);
  expect(draft.publication_state).toBe('draft');
  expect(published).toMatchObject({ publication_state: 'published', expected_previous_version_id: 'profile-1' });
  expect(published.segments[0].charges[0].unit_price).toBe('100.5');
  expect(published.segments[0].peak_calendar.months).toEqual([4, 5, 6, 7, 8, 9]);

  await waitFor(() => expect((screen.getByRole('button', { name: 'Guardar 11 lecturas y continuar' }) as HTMLButtonElement).disabled).toBe(false));
  type(/Documento de respaldo de estas lecturas/, 'Boletas anteriores');
  press('Guardar 11 lecturas y continuar');
  await title('Revisar y calcular');
  const months = vi.mocked(financialApi.saveDemandPeriod).mock.calls.map(call => call[0]);
  expect(months.map(body => body.month).sort()).toEqual(['2025-12', ...Array.from({ length: 10 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)]);
  expect(months.find(body => body.month === '2026-10')).toMatchObject({ start: '2026-10-01T03:00:00.000Z', end: '2026-11-01T03:00:00.000Z', supplied_kw: null, peak_calendar_versions: [] });

  expect(costsApi.calculate).not.toHaveBeenCalled();
  press('Calcular costo');
  expect(await screen.findByText('$1.234.567')).toBeTruthy();
  expect(vi.mocked(costsApi.calculate).mock.calls[0][0]).toMatchObject({ start: '2026-11-01T03:00:00.000Z', end: '2026-12-01T03:00:00.000Z', reason: null, billing_month_ref: null });
  expect(onCalculated).toHaveBeenCalledTimes(1);
});

it('keeps a rejected reading for correction and does not resend the accepted ones', async () => {
  render(<Harness />);
  await publishTariff();
  vi.mocked(financialApi.saveDemandPeriod).mockImplementation(async body => {
    if (body.month === '2026-03') throw new Problem(409, 'demand_period_overlaps', 'Conflicto');
    return { ...body, id: body.month, revision: 1, created_at: stamp, retain_until: stamp } as DemandPeriodDetail;
  });
  await waitFor(() => expect((screen.getByRole('button', { name: /^Guardar 11/ }) as HTMLButtonElement).disabled).toBe(false));
  type(/Documento de respaldo de estas lecturas/, 'Boletas anteriores');
  press('Guardar 11 lecturas y continuar');
  expect(await screen.findByText(/se superponen/)).toBeTruthy();
  expect(financialApi.saveDemandPeriod).toHaveBeenCalledTimes(11);
  vi.mocked(financialApi.saveDemandPeriod).mockClear();
  press('Guardar la lectura y continuar');
  await waitFor(() => expect(financialApi.saveDemandPeriod).toHaveBeenCalledTimes(1));
  expect(vi.mocked(financialApi.saveDemandPeriod).mock.calls[0][0].month).toBe('2026-03');
});

it('asks for a physical general meter before anything else', async () => {
  vi.mocked(consumptionApi.configuration).mockResolvedValue(configuration(false));
  render(<Harness />);
  expect(await screen.findByText(/necesita un medidor propio/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ir a Fuentes de consumo' }).getAttribute('href')).toBe('/administracion/consumo/');
  expect((screen.getByRole('button', { name: /Cargos/ }) as HTMLButtonElement).disabled).toBe(true);
});

it('resumes at the first unsaved step and leaves a detailed tariff to its editor', async () => {
  render(<Harness initial={supplyOf()} />);
  await title('Cargos de la tarifa BT4.3');
  await act(async () => {});
  // Without a published tariff there are no readings to give for finished.
  expect(document.querySelectorAll('.cost-steps [data-done]')).toHaveLength(1);
  cleanup();
  const charge = { code: 'energia', kind: 'energia', quantity_unit: 'kWh', unit_price: '100', tax_basis: 'neto', applicability: 'always', vigency_strategy: 'exact_intervals', source_refs: ['Pliego'], tax_codes: [] } as const;
  const segment = { valid_from: '2025-11-01T03:00:00Z', valid_to: '2026-07-01T04:00:00Z', source_refs: ['Pliego'], historical_rule: 'two_monthly_maxima_12_months_v1', charges: [charge],
    peak_calendar: { version: 'punta-v1', months: [4], weekdays: [0], start_time: '18:00', end_time: '22:00', excluded_dates: [] },
    billing_month_policy: { version: 'mes-v1', mode: 'documented_rule', source_refs: ['Pliego'], rule_id: 'cycle_majority_days_v2' }, rounding_policy: { precision: 50, quantum: '1', mode: 'ROUND_HALF_UP', stage: 'component' } } as const;
  const profile: ProfileDetail = { id: 'detailed', revision: 3, supply_id: 'supply', expected_previous_version_id: null, previous_version_id: null, created_at: stamp, retain_until: stamp, tariff: 'BT4.3', currency: 'CLP',
    publication_state: 'published', timezone: 'America/Santiago', source_refs: ['Pliego'], territory_conditions: 'Comuna', required_kinds: ['energia'], segments: [segment, { ...segment, valid_from: '2026-07-01T04:00:00Z', valid_to: null }] };
  vi.mocked(financialApi.profiles).mockResolvedValue(page(profile, profile));
  render(<Harness initial={supplyOf()} />);
  await title('Período de la boleta y lecturas anteriores');
  expect(screen.getByText(/no tiene cargos de demanda/)).toBeTruthy();
  await act(async () => press(/Cargos/));
  expect(screen.getByText(/Se conserva tal como está/)).toBeTruthy();
  press('Continuar'); await title('Horas punta');
  press('Continuar'); await title('Período de la boleta y lecturas anteriores');
  expect(financialApi.saveProfile).not.toHaveBeenCalled();
});
