"""Exercise documentary BT4.3 history through authenticated HTTP, with actual PostgreSQL and CAT-01."""

from uuid import UUID

import pytest

from backend.tests.contract.consumption.test_reception_contract import publish
from backend.tests.contract.costs.test_calculations_api import authenticate
from backend.tests.costs_fixtures import profile_input, seed_supply
from backend.tests.unit.consumption.test_validation import record
from ecs_ec.costs.calendar import month_bounds
from ecs_ec.costs.reproduction import reproduce

pytestmark = pytest.mark.integration


async def test_read_maxima_and_missing_month_through_costs_api(
        costs_client, costs_environment, account_factory, session_factory, identity_settings):
    """Require every history member and obtain bases of 110 and 75 kW from independent documented maxima."""
    env = costs_environment
    supply = await seed_supply(env['database'], env['clock'])
    env['clock'].advance(14400)
    start, end = '2026-01-01T03:00:00Z', '2026-01-01T03:15:00Z'
    await publish(env['reception'], [record(category_id='CAT-01', source_id=UUID(int=1), start=start, end=end, value='5')])
    client = costs_client
    headers = await authenticate(client, account_factory, session_factory, identity_settings)
    base = '/api/v1/costs'
    latest = (await client.get(f'{base}/profiles')).json()['latest_version_id']
    tariff = profile_input(supply.id, previous=latest)
    tariff['required_kinds'] = ['energia', 'demanda_punta', 'potencia_suministrada']
    segment = tariff['segments'][0]
    segment['billing_month_policy'] = dict(version='majority-test', rule_id='cycle_majority_days_v2',
        mode='documented_rule', source_refs=['synthetic:majority-test'])
    charge = segment['charges'][0]
    segment['charges'] += [
        charge | dict(code='supplied', kind='potencia_suministrada', quantity_unit='kW', unit_price='1000', vigency_strategy='cycle_once'),
        charge | dict(code='peak', kind='demanda_punta', quantity_unit='kW', unit_price='500', vigency_strategy='cycle_once'),
    ]
    added = await client.post(f'{base}/profiles', json=tariff, headers=headers)
    assert added.status_code == 201, added.text

    async def register(month: int):
        """Register the read maximum for a month, never its charged demand or cost."""
        ref = f'2025-{month:02}'
        lower, upper = month_bounds(ref, 'America/Santiago')
        document = dict(supply_id=str(supply.id), source_id=str(UUID(int=1)), month=ref, document_reference=f'Lecturas {ref}',
            start=lower.isoformat(), end=upper.isoformat(), supplied_kw={4: '70', 5: '80', 6: '100', 7: '120'}.get(month, '50'),
            peak_kw={4: '70', 5: '80'}.get(month, '40') if 4 <= month <= 9 else None,
            peak_calendar_versions=['fixture-peak-v1'] if 4 <= month <= 9 else [], expected_revision=0)
        response = await client.post(f'{base}/demand-periods', json=document, headers=headers | {'Idempotency-Key': ref})
        assert response.status_code == 201, response.text
        repeated = await client.post(f'{base}/demand-periods', json=document, headers=headers | {'Idempotency-Key': ref})
        assert repeated.json() == response.json()

    for month in (2, 3, 4, 5, 6, 8, 9, 10, 11, 12):
        await register(month)
    query = dict(supply_id=str(supply.id), timezone='America/Santiago', start=start, end=end, boundary_criterion='Lectura de prueba')
    partial = await client.post(f'{base}/calculations', json=query, headers=headers | {'Idempotency-Key': 'partial'})
    assert partial.status_code == 201, partial.text
    assert partial.json()['complete_total'] is None
    assert partial.json()['available_subtotal'] == '500'
    assert 'demand_period_missing' in partial.json()['reason_codes']
    await register(7)
    complete = await client.post(f'{base}/calculations', json=query | {'reason': 'Incorporar julio'},
        headers=headers | {'Idempotency-Key': 'complete'})
    assert complete.status_code == 201, complete.text
    result = complete.json()
    assert result['engine_version'] == 'bt43-v2' and result['complete_total'] == '148000'
    assert {row['code']: row['basis_value'] for row in result['components']} == {'energy': '5', 'supplied': '110', 'peak': '75'}
    assert {(row['kind'], row['month']) for row in result['monthly_maxima'] if row['selected']} == {
        ('supplied', '2025-06'), ('supplied', '2025-07'), ('peak', '2025-04'), ('peak', '2025-05')}
    assert reproduce(result['snapshot'], result['input_hash'], result['engine_version'])['complete_total'] == '148000'

    assert len((await client.get(f'{base}/demand-periods')).json()) == 11
    await authenticate(client, account_factory, session_factory, identity_settings, 'operador')
    assert (await client.get(f'{base}/demand-periods')).status_code == 403
    assert (await client.get(f'{base}/calculations/{result["id"]}')).json()['complete_total'] == '148000'
