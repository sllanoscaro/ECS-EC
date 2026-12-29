"""Synthetic history that precedes startup: twelve complete months plus the month in progress.

Values come from the same daily deterministic generator as the live simulator, so a day looks the
same whether it was published over SFTP or prepared here. Today always belongs to the simulator.
"""
import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import insert, select

from demo_profile import channels
from runner import day_scenario, demo_samples
from ecs_ec.consumption.aggregates import energy_quanta
from ecs_ec.consumption.calendar import TZDATA_VERSION, containing_block, duration_us
from ecs_ec.consumption.catalog_storage import configuration_segments
from ecs_ec.consumption.models import CategoryUpdate, ConsumptionAggregate, IncorporatedRecord
from ecs_ec.consumption.queries import decimal_text
from ecs_ec.consumption.reception import request_total_evaluation
from ecs_ec.consumption.retention import retention_deadline
from ecs_ec.consumption.store import lock_history
from ecs_ec.core.unit_of_work import UnitOfWork
from ecs_ec.costs.calendar import history_window, shift_month

REFERENCE = 'synthetic:ecs-ec-local-demo-history-v1'
QUARTER = timedelta(minutes=15)


@dataclass(frozen=True)
class HistoryWindow:
    """UTC bounds of the prepared history, the same for the seven categories."""

    start: datetime
    today: datetime


def history_period(now, timezone):
    """Resolve the twelve complete months before the current one, up to today's local midnight.

    That is always at least one year, and it is also the general meter evidence that BT4.3
    supplied power needs to bill the last closed month.
    """
    today = containing_block(now, 'day', timezone).start
    local = today.astimezone(ZoneInfo(timezone))
    month = '{:04}-{:02}'.format(*shift_month(local.year, local.month, -1))
    return HistoryWindow(start=history_window(month, timezone)[0], today=today)


def missing_samples(start, end, timezone, revisions, occupied):
    """Yield only absent quarter hours whose configured source is that category's demo meter."""
    sources = {c['category_id']: UUID(c['source_id']) for c in channels()}
    configuration = dict(categories=[dict(c, has_meter=True) for c in channels()])
    day = start
    while day < end:
        block = containing_block(day, 'day', timezone)
        quarters = [block.start + QUARTER * i for i in range(int((block.end - block.start) / QUARTER))]
        wanted = {c for c in sources if any((c, q) not in occupied for q in quarters)}
        if wanted:
            scenario = day_scenario(block.start, block.end, block.end, timezone, configuration)
            scenario = scenario.model_copy(update={'categories': [c for c in scenario.categories if c.category_id in wanted]})
            segments = {c: configuration_segments(revisions, c, block.start, block.end) for c in wanted}
            for sample in demo_samples(scenario):
                if (sample.category_id, sample.start) in occupied:
                    continue
                segment = next((s for s in segments[sample.category_id] if s.start <= sample.start and sample.end <= s.end), None)
                if segment and segment.source_mode == 'measured' and segment.source_id == sources[sample.category_id]:
                    yield sample, segment
        day = block.end


async def copy_rows(uow, table, columns, rows):
    """Stream one table through PostgreSQL COPY inside the caller's transaction."""
    from psycopg.types.json import Jsonb
    connection = (await (await uow.session.connection()).get_raw_connection()).driver_connection
    names = ', '.join(f'"{name}"' for name in columns)
    async with connection.cursor() as cursor:
        async with cursor.copy(f'COPY {table} ({names}) FROM STDIN') as copy:
            for row in rows:
                await copy.write_row([Jsonb(v) if isinstance(v, dict) else v for v in row])


async def add_aggregates(uow, building_id, timezone, records, now, deadline):
    """Apply the owner's hour/day/month/year sums and contribution ledger to a batch of new records."""
    totals, links = {}, []
    current = {}
    for record in records:
        for granularity in ('hour', 'day', 'month', 'year'):
            block = current.get(granularity)
            if block is None or not block.start <= record['start'] < block.end:
                block = current[granularity] = containing_block(record['start'], granularity, timezone)
            if record['end'] > block.end:
                continue
            total = totals.setdefault((record['category_id'], granularity, block.start), [block, 0, 0, 0])
            total[1] += record['energy_quanta']
            total[2] += duration_us(record['start'], record['end'])
            total[3] += 1
            links.append(((record['category_id'], granularity, block.start), record))
    existing = {(r.category_id, r.granularity, r.start): r for r in (await uow.session.scalars(select(ConsumptionAggregate).where(
        ConsumptionAggregate.building_id == building_id, ConsumptionAggregate.timezone == timezone,
        ConsumptionAggregate.end > records[0]['start'])))}
    identifiers, created = {}, []
    for key, (block, quanta, covered, count) in totals.items():
        row = existing.get(key)
        if row is None:
            identifiers[key] = uuid4()
            created.append(dict(id=identifiers[key], building_id=building_id, category_id=key[0], granularity=key[1],
                start=block.start, end=block.end, timezone=timezone, start_offset=block.start_offset, end_offset=block.end_offset,
                tzdata_version=block.tzdata_version, energy_quanta=quanta, covered_duration_us=covered, contribution_count=count,
                created_at=now, last_new_data_at=now, revision=1, retain_until=deadline))
            continue
        if row.end != block.end:
            raise RuntimeError('tzdata_reconciliation_required')
        identifiers[key] = row.id
        row.energy_quanta = int(row.energy_quanta) + quanta
        row.covered_duration_us = int(row.covered_duration_us) + covered
        row.contribution_count += count
        row.revision += 1
        row.last_new_data_at, row.retain_until = now, max(row.retain_until, deadline)
    await uow.session.flush()
    if created:
        await uow.session.execute(insert(ConsumptionAggregate), created)
    await copy_rows(uow, 'aggregate_contribution', ('aggregate_id', 'record_id', 'record_revision', 'snapshot', 'incorporated_at'),
        ((identifiers[key], r['id'], 1, dict(start=r['start'].isoformat(), end=r['end'].isoformat(),
            energy_quanta=str(r['energy_quanta']), kind='measured', configuration_revision=r['configuration_revision'],
            category_revision=r['category_revision'], provenance=r['provenance_snapshot']), now) for key, r in links))


async def fill_history(database, clock, building_id, window, timezone):
    """Add every absent synthetic interval before today, one month per transaction; repeat runs only fill new gaps.

    An interrupted preparation keeps its finished months and continues on the next start.
    """
    added, start = 0, window.start
    while start < window.today:
        end = min(containing_block(start, 'month', timezone).end, window.today)
        added += await fill_range(database, clock, building_id, start, end, window.today)
        start = end
    return added


async def fill_range(database, clock, building_id, start, end, today):
    """Complete one range atomically without replacing existing readings.

    Admission state is left as if the last publication had been at local midnight, so the
    simulator's first delivery of today is still accepted immediately.
    """
    async with UnitOfWork(database.sessions) as uow:
        building, states, global_state, revisions = await lock_history(uow, building_id)
        now, timezone = clock.now(), building.timezone
        occupied = set()
        for category, first, last in (await uow.session.execute(select(IncorporatedRecord.category_id, IncorporatedRecord.start,
                IncorporatedRecord.end).where(IncorporatedRecord.building_id == building_id,
                IncorporatedRecord.end > start, IncorporatedRecord.start < end))).all():
            slot = first.replace(minute=first.minute // 15 * 15, second=0, microsecond=0)
            while slot < last:
                occupied.add((category, slot))
                slot += QUARTER
        deadline = retention_deadline(now, timezone)
        updates, records = {}, []
        for sample, segment in missing_samples(start, end, timezone, revisions, occupied):
            category = sample.category_id
            if category not in updates:
                updates[category] = CategoryUpdate(id=uuid4(), attempt_id=None, building_id=building_id, category_id=category,
                    kind='physical', evaluated_at=now, new_data_at=now, previous_new_data_at=states[category].last_new_data_at,
                    next_admissible_at=None, accepted_count=0, duplicate_count=0, rejected_count=0, revision=1, retain_until=deadline)
            updates[category].accepted_count += 1
            records.append(dict(id=uuid4(), revision=1, building_id=building_id, category_id=category, kind='measured',
                source_id=segment.source_id, start=sample.start, end=sample.end, energy_kwh=sample.energy,
                energy_quanta=energy_quanta(sample.energy), configuration_revision=segment.configuration_revision,
                category_revision=segment.category_revision, first_incorporated_at=now, update_id=updates[category].id,
                source_evidence_ref=REFERENCE, correlation_ref=REFERENCE,
                provenance_snapshot=dict(mode='measured', source_id=str(segment.source_id),
                    category_revision=segment.category_revision, configuration_revision=segment.configuration_revision),
                detail_state='retained', retain_until=deadline, retention_timezone=timezone, tzdata_version=TZDATA_VERSION))
        if not records:
            return 0
        records.sort(key=lambda r: (r['start'], r['category_id']))
        for category, update in updates.items():
            state = states[category]
            latest = max(r['end'] for r in records if r['category_id'] == category)
            state.latest_interval_end = max(latest, state.latest_interval_end or latest)
            if state.last_new_data_at is None or state.last_new_data_at < today:
                state.last_new_data_at, state.next_admissible_at = today, today + QUARTER
                state.calendar_admission = True
            state.revision += 1
            update.next_admissible_at = state.next_admissible_at
            uow.session.add(update)
        global_state.has_accepted_history = True
        global_state.first_new_data_at = global_state.first_new_data_at or now
        await uow.session.flush()
        await copy_rows(uow, 'incorporated_record', tuple(records[0]), (r.values() for r in records))
        await copy_rows(uow, 'accepted_measurement', ('record_id', 'original_value', 'original_unit', 'original_value_text',
            'first_accepted_at', 'retain_until'), ((r['id'], r['energy_kwh'], 'kWh', decimal_text(r['energy_kwh']), now, deadline) for r in records))
        await add_aggregates(uow, building_id, timezone, records, now, deadline)
        # Later installations may calculate CAT-01; its owner evaluates those intervals after startup.
        calculated = [r for r in revisions if not r.entry('CAT-01').has_meter]
        if calculated:
            for r in records:
                if r['category_id'] != 'CAT-01' and r['start'] >= calculated[0].effective_from:
                    row = IncorporatedRecord(**{k: r[k] for k in ('building_id', 'category_id', 'start', 'end', 'correlation_ref')})
                    await request_total_evaluation(uow, row, updates[r['category_id']], now, timezone, revisions)
        await uow.commit()
        return len(records)


async def prepare_history(database, clock, building_id, timezone):
    """Fill the current window at each startup and report the range without exposing readings."""
    window = history_period(clock.now(), timezone)
    added = await fill_history(database, clock, building_id, window, timezone)
    print(json.dumps(dict(status='history_ready', added=added, history_from=window.start.isoformat(),
        until=window.today.isoformat())), flush=True)
    return window
