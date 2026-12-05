"""Verify DS 5T cycle attribution, the historical peak calendar, and independent quarter-hour proofs."""

from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID

from backend.tests.costs_fixtures import profile_input
from ecs_ec.consumption.models import instant
from ecs_ec.costs.calendar import month_bounds, resolve_cycle_month
from ecs_ec.costs.demand_v2 import QUARTER, maximum, windows
from ecs_ec.costs.engine import LEGACY_ENGINE_VERSION, evaluate
from ecs_ec.costs.money import digest
from ecs_ec.costs.reproduction import reproduce
from ecs_ec.costs.schemas import CalculateRequest, DemandPeriodDetail, InputEvidence, PhysicalBlock, ProfileInput


def tariff() -> ProfileInput:
    """Provide the standard peak season with a documented September 2026 exception."""
    value = profile_input(UUID(int=1))
    base = value['segments'][0]
    policy = dict(version='days-v2', mode='documented_rule', rule_id='cycle_majority_days_v2', source_refs=['DS 5T 5.1'])
    exception_start = '2026-09-01T00:00:00-04:00'
    exception_end = '2026-10-01T00:00:00-03:00'
    value['segments'] = [
        base | dict(valid_to=exception_start, billing_month_policy=policy),
        base | dict(valid_from=exception_start, valid_to=exception_end, billing_month_policy=policy,
            peak_calendar=base['peak_calendar'] | dict(version='test-september-exception', months=[4, 5, 6, 7, 8])),
        base | dict(valid_from=exception_end, billing_month_policy=policy),
    ]
    return ProfileInput.model_validate(value)


def reading(start: datetime, kwh: str) -> PhysicalBlock:
    """Make one addressed physical quarter-hour fixture."""
    return PhysicalBlock(record_id=UUID(int=2), revision=1, source_id=UUID(int=3), category_revision=1, configuration_revision=1,
        start=start, end=start + QUARTER, energy_kwh=kwh, original_value=kwh, original_unit='kWh')


def test_cycle_attribution_uses_majority_and_accepts_documented_tie():
    """Attribute the whole reading cycle and require an exactly matched document for a tie."""
    from backend.tests.unit.costs.test_engine import evidence

    base = evidence()
    raw = base.request.model_dump()
    request = CalculateRequest.model_validate(raw | dict(start='2026-04-10T00:00:00-04:00', end='2026-05-10T00:00:00-04:00',
        billing_month_ref=None, billing_month_source_ref=None))
    captured = base.model_copy(update=dict(request=request, profile=tariff()))
    assert resolve_cycle_month(captured)[0] == '2026-04'
    tied = request.model_dump() | dict(start='2026-04-16T00:00:00-04:00', end='2026-05-16T00:00:00-04:00')
    assert resolve_cycle_month(captured.model_copy(update={'request': CalculateRequest.model_validate(tied)}))[0] is None
    proof = dict(start=tied['start'], end=tied['end'], document_reference='Lectura oficial', supply_id=request.supply_id, billing_month_ref='2026-05')
    document = CalculateRequest.model_validate(tied | dict(billing_month_ref='2026-05', billing_month_source_ref=proof))
    assert resolve_cycle_month(captured.model_copy(update={'request': document}))[0] == '2026-05'
    unresolved = document.model_copy(update={'boundary_limited': True})
    assert resolve_cycle_month(captured.model_copy(update={'request': unresolved}))[0] is None


def test_calendar_vigency_and_missing_off_peak_block():
    """A September spike must stay out of peak; a missing off-peak quarter only limits supplied demand."""
    profile = tariff()
    assert windows(profile, '2026-08').peak == ('2026-08',)
    assert windows(profile, '2026-09').peak == ('2026-04', '2026-05', '2026-06', '2026-07', '2026-08')
    assert windows(profile, '2026-09').supplied[0] == '2025-10'
    start = instant('2026-08-31T18:00:00-04:00')
    end = instant('2026-09-02T00:00:00-04:00')
    september_spike = instant('2026-09-01T18:00:00-04:00')
    rows = {stamp: reading(stamp, '30' if stamp == september_spike else '13' if stamp == start else '1')
        for stamp in (start + index * QUARTER for index in range((end - start) // QUARTER))}
    supplied = maximum('2026-08', 'supplied', start, end, profile, rows, None, UUID(int=3), end)
    peak = maximum('2026-08', 'peak', start, end, profile, rows, None, UUID(int=3), end)
    assert (supplied.maximum_kw, peak.maximum_kw, peak.calendar_versions) == ('120', '52', ('fixture-peak-v1',))
    missing = {time: row for time, row in rows.items() if time != september_spike}
    assert maximum('2026-08', 'supplied', start, end, profile, missing, None, UUID(int=3), end).maximum_kw is None
    assert maximum('2026-08', 'peak', start, end, profile, missing, None, UUID(int=3), end).maximum_kw == '52'


def test_dst_and_documentary_evidence_conflict():
    """Count elapsed quarters through Chilean DST and reject a document contradicted by even one measured block."""
    profile = tariff()
    start, end = month_bounds('2026-09', profile.timezone)
    document = DemandPeriodDetail(id=UUID(int=4), revision=1, created_at=end, retain_until=end + timedelta(days=365),
        start=start, end=end, month='2026-09', supply_id=UUID(int=1), source_id=UUID(int=3),
        document_reference='Registro del medidor', supplied_kw='40', peak_kw=None)
    result = maximum('2026-09', 'supplied', start, end, profile, {}, document, UUID(int=3), end)
    assert (result.expected_blocks, result.observed_blocks, result.maximum_kw) == (2876, 0, '40')
    contradicted = maximum('2026-09', 'supplied', start, end, profile, {start: reading(start, '11')}, document, UUID(int=3), end)
    assert contradicted.reason == 'demand_evidence_conflict' and contradicted.maximum_kw is None


def test_legacy_snapshot_keeps_its_original_version_and_hash():
    """Reproduce a schema-1 snapshot using its historical engine and unchanged canonical vocabulary."""
    from backend.tests.unit.costs.test_engine import evidence

    original = InputEvidence.model_validate(evidence().model_dump())
    payload = original.model_dump(mode='json')
    signature = digest(dict(engine_version=LEGACY_ENGINE_VERSION, inputs=payload))
    assert reproduce(payload, signature, LEGACY_ENGINE_VERSION) == evaluate(original)
