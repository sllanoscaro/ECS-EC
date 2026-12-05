"""Actual002 original withdrawal cannot destroy004's protected reproducible financial evidence."""

import pytest
from uuid import UUID
from ecs_ec.core.unit_of_work import UnitOfWork
from ecs_ec.consumption.models import instant
from backend.tests.contract.costs.test_calculations_api import prepared, authenticate

pytestmark = pytest.mark.integration


async def test_reproduction_after_real_original_withdrawal(costs_client, costs_environment, account_factory, session_factory, identity_settings):
    """Withdraw at the original's real calendar minimum, while the later004 snapshot is still protected."""
    from ecs_ec.consumption.retention import Retention
    from ecs_ec.costs.reproduction import reproduce
    env, client = costs_environment, costs_client
    body = await prepared(env)
    headers = await authenticate(client, account_factory, session_factory, identity_settings)
    saved = (await client.post('/api/v1/costs/calculations', json=body, headers=headers)).json()
    record_id = UUID(saved['snapshot']['measurements'][0]['record_id'])
    target = instant('2027-01-01T01:00:00Z')
    env['clock'].advance((target-env['clock'].now()).total_seconds())
    retention = Retention(env['database'], env['clock'], authorized_processes={'process:costs_test': {env['building_id']}})
    result = await retention.withdraw_detail(building_id=env['building_id'], record_ids=[record_id], process='process:costs_test', reason='synthetic_expiry')
    assert result[0]['status'] == 'withdrawn'
    assert reproduce(saved['snapshot'], saved['input_hash'], saved['engine_version'])['complete_total'] == '100000'


async def test_reproduction_rejects_tampering_or_unknown_engine(costs_client, costs_environment, account_factory, session_factory, identity_settings):
    """Preserved inputs are verified before evaluation, rather than accepting mutable financial evidence."""
    import copy
    from ecs_ec.costs.reproduction import reproduce
    from ecs_ec.costs.repository import CostsProblem
    body = await prepared(costs_environment)
    headers = await authenticate(costs_client, account_factory, session_factory, identity_settings)
    saved = (await costs_client.post('/api/v1/costs/calculations', json=body, headers=headers)).json()
    forged = copy.deepcopy(saved['snapshot'])
    forged['measurements'][0]['energy_kwh'] = '1001'
    with pytest.raises(CostsProblem, match='snapshot_hash_mismatch'):
        reproduce(forged, saved['input_hash'], saved['engine_version'])
    with pytest.raises(CostsProblem, match='engine_version_unavailable'):
        reproduce(saved['snapshot'], saved['input_hash'], 'future-engine')


async def test_new_revision_reuses_measured_demand_proof_after_withdrawal(
        costs_client, costs_environment, account_factory, session_factory, identity_settings):
    """The same versioned physical proof remains available to a new calculation after source detail expires."""
    from datetime import timedelta
    from backend.tests.contract.consumption.test_reception_contract import publish
    from backend.tests.costs_fixtures import profile_input, seed_supply
    from backend.tests.unit.consumption.test_validation import record
    from ecs_ec.consumption.retention import Retention

    env, client = costs_environment, costs_client
    supply = await seed_supply(env['database'], env['clock'])
    env['clock'].advance(20000)
    start = '2026-01-01T03:00:00Z'
    end = '2026-01-01T03:15:00Z'
    await publish(env['reception'], [record(category_id='CAT-01', source_id=UUID(int=1), start=start, end=end, value='5')])
    headers = await authenticate(client, account_factory, session_factory, identity_settings)
    base = '/api/v1/costs'
    latest = (await client.get(f'{base}/profiles')).json()['latest_version_id']
    tariff = profile_input(supply.id, previous=latest)
    tariff['segments'][0]['billing_month_policy'] = dict(version='majority-test', rule_id='cycle_majority_days_v2',
        mode='documented_rule', source_refs=['synthetic:majority-test'])
    assert (await client.post(f'{base}/profiles', json=tariff, headers=headers)).status_code == 201
    query = dict(supply_id=str(supply.id), timezone='America/Santiago', start=start, end=end, boundary_criterion='Lectura de prueba')
    response = await client.post(f'{base}/calculations', json=query, headers=headers | {'Idempotency-Key': 'read-first'})
    assert response.status_code == 201, response.text
    original = response.json()
    proof = original['snapshot']['demand_maxima'][0]
    assert proof['maximum_kw'] == '20' and proof['record_id']
    env['clock'].advance(timedelta(days=366).total_seconds())
    retention = Retention(env['database'], env['clock'], authorized_processes={'process:costs_test': {env['building_id']}})
    removed = await retention.withdraw_detail(building_id=env['building_id'], record_ids=[UUID(proof['record_id'])],
        process='process:costs_test', reason='synthetic_expiry')
    assert removed[0]['status'] == 'withdrawn'
    headers = await authenticate(client, account_factory, session_factory, identity_settings)
    response = await client.post(f'{base}/calculations', json=query | {'reason': 'Comprobar evidencia conservada'},
        headers=headers | {'Idempotency-Key': 'read-after-withdrawal'})
    assert response.status_code == 201, response.text
    archived = response.json()['snapshot']['demand_maxima'][0]
    assert archived['maximum_kw'] == '20' and archived['archived_snapshot_id'] == original['snapshot_id']
