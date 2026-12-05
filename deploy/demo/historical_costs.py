"""Seed an isolated BT4.3 demo using the PAS600 generator and the production measurement and costs services."""

import asyncio
import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from itertools import batched
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.engine import make_url

from demo_profile import CHECKSUM, EVIDENCE, channels
from prepare_costs import tariff
from ecs_ec.consumption.bootstrap import bootstrap
from ecs_ec.consumption.catalog_storage import BuildingRow, lock_configuration, read_revisions
from ecs_ec.consumption.models import BuildingContext, ConfigurationInput
from ecs_ec.consumption.queries import Consumption
from ecs_ec.consumption.reception import Reception
from ecs_ec.consumption.store import MeasurementStore
from ecs_ec.consumption.validation import RawMeasurement
from ecs_ec.core.clock import FrozenClock
from ecs_ec.core.database import Database
from ecs_ec.core.retention import anniversary
from ecs_ec.core.settings import Settings
from ecs_ec.core.unit_of_work import UnitOfWork
from ecs_ec.costs.demand_periods import append_period, recorded_periods
from ecs_ec.costs.distribution import project_distribution
from ecs_ec.costs.engine import evaluate
from ecs_ec.costs.models import BillingCycle, Calculation, Supply
from ecs_ec.costs.profiles import append_profile
from ecs_ec.costs.repository import selected_profile
from ecs_ec.costs.schemas import CalculateRequest, DemandPeriodInput, ProfileInput, SupplyInput
from ecs_ec.costs.services import Costs
from ecs_ec.costs.snapshots import capture
from ecs_ec.identity.services import Identity
from ecs_ec.identity.settings import IdentitySettings

REFERENCE = 'synthetic:costs-demo-historical-v2'
ACTOR = 'process:costs_demo_historical'
NAME = 'Edificio de demostración BT4.3'
ZONE = ZoneInfo('America/Santiago')
START = datetime(2025, 9, 10, tzinfo=ZONE)
END = datetime(2026, 10, 10, tzinfo=ZONE)
SOURCE_ID = UUID(channels()[0]['source_id'])

SPIKES = (
    (datetime(2026, 4, 15, 18, tzinfo=ZONE), Decimal('15')),
    (datetime(2026, 5, 15, 18, tzinfo=ZONE), Decimal('20')),
    (datetime(2026, 6, 15, 12, tzinfo=ZONE), Decimal('30')),
    (datetime(2026, 7, 15, 18, tzinfo=ZONE), Decimal('12')),
    (datetime(2026, 8, 15, 12, tzinfo=ZONE), Decimal('25')),
    (datetime(2026, 8, 17, 18, tzinfo=ZONE), Decimal('13')),
    (datetime(2026, 9, 8, 18, tzinfo=ZONE), Decimal('24')),
    (datetime(2026, 9, 15, 18, tzinfo=ZONE), Decimal('20')),
)
# Independent from the engine: 3031/2899 kWh, 120 and 100 kW supplied maxima, and a peak season led by 80 and 60 kW.
EXPECTED = {'2026-08': ('110', '52', '553764'), '2026-09': ('110', '70', '547509')}
CATEGORY_BLOCK_KWH = (
    Decimal('0.24'), Decimal('0.16'), Decimal('0.12'), Decimal('0.09'), Decimal('0.06'), Decimal('0.04'),
)
# References computed independently from 2,972 and 2,880 quarter-hours at the illustrative 100 CLP/kWh.
EXPECTED_CATEGORY_CLP = {
    '2026-08': ('71328', '47552', '35664', '26748', '17832', '11888'),
    '2026-09': ('69120', '46080', '34560', '25920', '17280', '11520'),
}


def periods() -> tuple[tuple[datetime, datetime], ...]:
    """Return contiguous reading cycles ending on day 10 of the next local month."""
    from ecs_ec.costs.calendar import shift_month

    boundaries = tuple(datetime(*shift_month(START.year, START.month, index), 10, tzinfo=ZONE) for index in range(14))
    return tuple(zip(boundaries[:-1], boundaries[1:], strict=True))


def samples(building_id: UUID) -> Iterator[RawMeasurement]:
    """Generate deterministic interval energy with the existing PAS600 generator and known individual peaks."""
    from pas600_simulator.generator import generate_samples
    from pas600_simulator.scenario import SimulationScenario

    scenario = SimulationScenario().model_dump(mode='json')
    channel = scenario['categories'][0]
    channel['meter'].update(semantics='interval', timestamp_role='interval_end')
    channel['meter']['provenance'].update(evidence=EVIDENCE, sha256=CHECKSUM)
    inactive = [dict(category_id=item['category_id'], has_meter=False, meter=None, expected_range=None, rates=None)
        for item in scenario['categories'][1:]]
    scenario.update(seed=REFERENCE, timezone=ZONE.key, publication_time=END.isoformat())
    runs = []
    cursor = START
    for instant, energy in SPIKES:
        runs.extend(((cursor, instant, Decimal(1)), (instant, instant + timedelta(minutes=15), energy)))
        cursor = instant + timedelta(minutes=15)
    runs.append((cursor, END, Decimal(1)))
    for start, end, amount in runs:
        settings = SimulationScenario.model_validate(scenario | dict(start=start.isoformat(), end=end.isoformat(),
            categories=[channel | dict(expected_range=dict(min=str(amount), max=str(amount), unit='kWh', duration_minutes=15)), *inactive]))
        for sample in generate_samples(settings):
            yield RawMeasurement(building_id=building_id, source_id=SOURCE_ID, category_id='CAT-01',
                start=sample.start, end=sample.end, value=str(sample.energy), unit='kWh',
                source_evidence_ref=REFERENCE, correlation_ref=REFERENCE)


def category_days(building_id: UUID) -> Iterator[tuple[RawMeasurement, ...]]:
    """Simulate independent daily meter totals over the displayed cycles, including a shorter DST day."""
    category_sources = tuple(zip(channels()[1:], CATEGORY_BLOCK_KWH, strict=True))
    for start, end in periods():
        if start.strftime('%Y-%m') not in EXPECTED:
            continue
        day = start
        while day < end:
            next_day = day + timedelta(days=1)
            quarters = (next_day.astimezone(UTC) - day.astimezone(UTC)) // timedelta(minutes=15)
            yield tuple(RawMeasurement(building_id=building_id, source_id=UUID(channel['source_id']),
                category_id=channel['category_id'], start=day, end=next_day, value=str(block_kwh * quarters),
                unit='kWh', source_evidence_ref=REFERENCE, correlation_ref=REFERENCE)
                for channel, block_kwh in category_sources)
            day = next_day


def profile(supply_id: UUID) -> ProfileInput:
    """Publish illustrative prices and a separate 2026 calendar segment excluding September."""
    base = tariff(supply_id, ZONE.key, datetime(2025, 4, 1, tzinfo=ZONE).isoformat())
    segment = base['segments'][0]
    source = (REFERENCE,)
    policy = dict(version='demo-majority-v2', mode='documented_rule', source_refs=source, rule_id='cycle_majority_days_v2')
    dates = (datetime(2026, 9, 1, tzinfo=ZONE).isoformat(), datetime(2026, 10, 1, tzinfo=ZONE).isoformat())
    segments = tuple(segment | dict(valid_from=start, valid_to=end, source_refs=source, billing_month_policy=policy,
        peak_calendar=segment['peak_calendar'] | dict(version=version, months=months))
        for start, end, version, months in (
            (segment['valid_from'], dates[0], 'demo-peak-standard', [4, 5, 6, 7, 8, 9]),
            (dates[0], dates[1], 'demo-peak-september-exception', [4, 5, 6, 7, 8]),
            (dates[1], None, 'demo-peak-standard', [4, 5, 6, 7, 8, 9]),
        ))
    return ProfileInput.model_validate(base | dict(source_refs=source, segments=segments))


async def configure(database: Database, clock: FrozenClock, building_id: UUID, service: Costs) -> UUID:
    """Configure the synthetic meter from the first historic date, refusing installations owned by another process."""
    async with UnitOfWork(database.sessions) as uow:
        building = await uow.session.scalar(select(BuildingRow))
        if building is None:
            await bootstrap(uow, building=BuildingContext(id=building_id, name=NAME, timezone=ZONE.key, created_at=clock.now()),
                configuration=ConfigurationInput(expected_revision=0, effective_from=START, timezone=ZONE.key,
                    categories=[dict(category_id=channel['category_id'], has_meter=True, source_id=channel['source_id'],
                        source_label=f"Medidor simulado {channel['category_id']}") for channel in channels()]),
                clock=clock, actor_ref=ACTOR)
        elif (building.id, building.name, building.timezone) != (building_id, NAME, ZONE.key):
            raise RuntimeError('historical_demo_refuses_existing_installation')
        await lock_configuration(uow, building_id)
        installed = (await read_revisions(uow, building_id))[-1]
        configured_sources = {row.category_id: str(row.source_id) for row in installed.categories if row.has_meter}
        if installed.effective_from > START or configured_sources != {row['category_id']: row['source_id'] for row in channels()}:
            raise RuntimeError('historical_demo_pending_category_sources_use_a_new_isolated_bt43_demo_database')
        supply = await uow.session.scalar(select(Supply).where(Supply.building_id == building_id))
        if supply is None:
            data = SupplyInput(general_board_ref='Medidor general simulado', category_id='CAT-01', general_source_id=SOURCE_ID,
                distributor='Distribuidora de demostración', location=NAME, connection_conditions='BT sintética',
                document_refs=(REFERENCE,), measurement_point_differences=())
            supply = Supply(id=uuid5(building_id, REFERENCE), building_id=building_id, revision=1, data=data.model_dump(mode='json'),
                created_at=clock.now(), updated_at=clock.now(), actor_ref=ACTOR, retain_until=anniversary(clock.now(), ZONE.key))
            uow.session.add(supply)
            await uow.session.flush()
            await service.evidence.append(uow, building_id=building_id, row=supply, action='costs.supply.changed')
            await append_profile(uow, supply, profile(supply.id), ACTOR, clock)
        current = await selected_profile(uow, supply.id, clock.now())
        if supply.actor_ref != ACTOR or current is None or current.actor_ref != ACTOR or supply.revision != 1 or current.revision != 1:
            raise RuntimeError('historical_demo_supply_or_profile_changed')
        existing = {row.month for row in await recorded_periods(uow, supply.id, clock.now()) if row.actor_ref == ACTOR and row.revision == 1}
        for start, end in periods():
            month = start.strftime('%Y-%m')
            if month not in existing:
                await append_period(uow, supply, DemandPeriodInput(supply_id=supply.id, source_id=SOURCE_ID, month=month,
                    start=start, end=end, document_reference=REFERENCE, supplied_kw=None, peak_kw=None), ACTOR, clock, ZONE.key)
        await uow.commit()
        return supply.id


async def admit_batch(reception: Reception, clock: FrozenClock, building_id: UUID, publication: str,
        batch: tuple[RawMeasurement, ...]) -> int:
    """Use the normal admission checks and a stable attempt identity, then advance the isolated clock."""
    reference = f'{REFERENCE}/{publication}'
    attempt = uuid5(building_id, reference)
    result = await reception.accept(attempt, building_id, reference, ACTOR,
        [sample.model_dump(mode='python') for sample in batch], str(attempt))
    if len(result.results) != len(batch) or any(value.status not in {'accepted', 'duplicate'} for value in result.results):
        raise RuntimeError(f'historical_demo_unaccepted_batch:{publication}')
    clock.advance(900)
    return len(batch)


async def load(database: Database, clock: FrozenClock, building_id: UUID) -> tuple[int, int]:
    """Incorporate general quarter-hours and daily meter readings for each displayed category."""
    reception = Reception(database, clock, authorized_processes={ACTOR: {building_id}})
    count = 0
    for index, batch in enumerate(batched(samples(building_id), 96)):
        count += await admit_batch(reception, clock, building_id, f'daily/{index}', batch)
    expected_count = (END.astimezone(UTC) - START.astimezone(UTC)) // timedelta(minutes=15)
    if count != expected_count:
        raise RuntimeError(f'historical_demo_coverage:{count}/{expected_count}')
    categories = 0
    for index, batch in enumerate(category_days(building_id)):
        categories += await admit_batch(reception, clock, building_id, f'category-day/{index}', batch)
    return count, categories

async def calculate(database: Database, clock: FrozenClock, building_id: UUID, service: Costs, supply_id: UUID) -> list[dict[str, str]]:
    """Validate both known demand bases and persist one calculation for each demo cycle."""
    results = []
    async with UnitOfWork(database.sessions) as uow:
        await lock_configuration(uow, building_id)
        for start, end in periods():
            month = start.strftime('%Y-%m')
            if month not in EXPECTED:
                continue
            request = CalculateRequest(supply_id=supply_id, timezone=ZONE.key, start=start, end=end, boundary_criterion=REFERENCE)
            existing = await uow.session.scalar(select(Calculation).join(BillingCycle).where(BillingCycle.supply_id == supply_id,
                BillingCycle.start_at == request.start, BillingCycle.end_at == request.end).order_by(Calculation.revision.desc()).limit(1))
            if existing:
                if existing.actor_ref != ACTOR:
                    raise RuntimeError('historical_demo_calculation_changed')
                result = await service._calculation_view(uow, existing)
            else:
                async with UnitOfWork(database.sessions) as read:
                    await read.session.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'))
                    inputs = await capture(read, consumption=service.consumption, supply_id=supply_id, request=request, cutoff_at=clock.now())
                result = evaluate(inputs)
                result = await service._save_calculation(uow, ACTOR, inputs, result)
            bases = {row['code']: row['basis_value'] for row in result['components']}
            if (bases['supplied'], bases['peak'], result['complete_total']) != EXPECTED[month]:
                raise RuntimeError(f'historical_demo_unexpected_result:{month}:{bases}:{result["reason_codes"]}')
            async with UnitOfWork(database.sessions) as read:
                await read.session.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'))
                readings = await service.consumption.read_report_snapshot(building_id, request.start, request.end,
                    'detail', clock.now(), None, unit_of_work=read)
            distribution = project_distribution(result, readings)
            category_amounts = tuple(item['estimated_amount'] for item in distribution['categories'])
            if distribution['state'] != 'available' or category_amounts != EXPECTED_CATEGORY_CLP[month]:
                raise RuntimeError(f'historical_demo_unexpected_category_distribution:{month}:{distribution["reason_code"]}:{category_amounts}')
            results.append(dict(month=month, supplied_kw=bases['supplied'], peak_kw=bases['peak'], total_clp=result['complete_total']))
        await uow.commit()
    return results


async def main() -> None:
    """Seed only a dedicated, local database using a deterministic internal clock."""
    settings, identity_settings = Settings(), IdentitySettings()
    url = settings.database_url.get_secret_value()
    if settings.environment != 'local' or settings.building_timezone != ZONE.key or not (make_url(url).database or '').endswith('_bt43_demo'):
        raise RuntimeError('historical_demo_requires_isolated_local_bt43_demo_database_and_santiago')
    database = Database(url)
    clock = FrozenClock(datetime(2026, 11, 1, tzinfo=UTC))
    try:
        building_id = identity_settings.building_id
        consumption = Consumption(database, clock, building_id, MeasurementStore())
        service = Costs(database, clock, Identity(database, identity_settings, clock, ZONE.key), consumption)
        supply_id = await configure(database, clock, building_id, service)
        count, categories = await load(database, clock, building_id)
        results = await calculate(database, clock, building_id, service, supply_id)
        print(json.dumps(dict(demo=True, accepted_intervals=count, category_days=categories, cycles=results)), flush=True)
    finally:
        await database.close()


if __name__ == '__main__':
    asyncio.run(main())
