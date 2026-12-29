"""Prepared demo history covers seven days plus the Costs period without delaying today's simulator."""
import importlib
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, text

from ecs_ec.consumption.bootstrap import bootstrap
from ecs_ec.consumption.models import (AggregateContribution, BuildingContext, ConfigurationInput, ConsumptionAggregate,
    IncorporatedRecord)
from ecs_ec.consumption.reception import Reception
from ecs_ec.core.settings import Settings
from ecs_ec.core.unit_of_work import UnitOfWork

pytestmark = pytest.mark.integration
ZONE = 'America/Santiago'
BUILDING = UUID(int=99)
PROCESS = 'process:history_test'


@pytest.fixture
def demo(monkeypatch):
    """Import the mounted local-demo modules exactly as the setup container does."""
    root = Path(__file__).parents[4]
    monkeypatch.syspath_prepend(str(root/'tools/pas600_simulator/src'))
    monkeypatch.syspath_prepend(str(root/'deploy/demo'))
    return {name: importlib.import_module(name) for name in ('history', 'runner', 'prepare_costs', 'demo_profile')}


async def provision(database, clock, demo, effective_from, *, calculated=False):
    """Replace the fixture context with the demo sources, optionally with a calculated total."""
    async with database.engine.begin() as connection:
        await connection.execute(text('TRUNCATE consumption_building CASCADE'))
    entries = [dict(category_id=c['category_id'], has_meter=True, source_id=c['source_id'], source_label='Demo') for c in demo['demo_profile'].channels()]
    if calculated:
        entries[0].update(has_meter=False, source_id=None, source_label=None)
    async with UnitOfWork(database.sessions) as uow:
        await bootstrap(uow, building=BuildingContext(id=BUILDING, name='Demo', timezone=ZONE, created_at=clock.now()),
            configuration=ConfigurationInput(expected_revision=0, effective_from=effective_from, timezone=ZONE, categories=entries),
            clock=clock, actor_ref='process:consumption_bootstrap')
        await uow.commit()


async def publish_today(database, clock, demo):
    """Send the simulator's own daily prefix through the real calendar reception."""
    configuration = dict(categories=[dict(c, has_meter=True) for c in demo['demo_profile'].channels()])
    sources = {c['category_id']: c['source_id'] for c in configuration['categories']}
    samples = demo['runner'].demo_samples(demo['runner'].scenario(clock.now(), ZONE, configuration))
    rows = [dict(building_id=BUILDING, category_id=s.category_id, source_id=UUID(sources[s.category_id]), start=s.start, end=s.end,
        value=str(s.energy), unit='kWh', source_evidence_ref='synthetic:test', correlation_ref='synthetic:test') for s in samples]
    reception = Reception(database, clock, authorized_processes={PROCESS: {BUILDING}}, calendar_processes=(PROCESS,))
    return (await reception.accept(uuid4(), BUILDING, 'synthetic', PROCESS, rows, 'synthetic:test')).results


async def assert_aggregates(database):
    """Every stored block must equal its permanent records and contribution ledger."""
    async with UnitOfWork(database.sessions) as uow:
        broken = (await uow.session.execute(select(ConsumptionAggregate.id).join(AggregateContribution,
            AggregateContribution.aggregate_id == ConsumptionAggregate.id).join(IncorporatedRecord,
            IncorporatedRecord.id == AggregateContribution.record_id).group_by(ConsumptionAggregate.id).having(
            (func.sum(IncorporatedRecord.energy_quanta) != ConsumptionAggregate.energy_quanta)
            | (func.count() != ConsumptionAggregate.contribution_count)))).all()
        assert broken == []


def test_period_covers_seven_days_and_the_twelve_months_of_the_last_closed_month(demo):
    """Bounds are local calendar dates, including a period that starts under another offset."""
    window = demo['history'].history_period(datetime(2026, 12, 29, 13, 50, tzinfo=UTC), ZONE)
    assert window.general_start == datetime(2025, 12, 1, 3, tzinfo=UTC)
    assert window.categories_start == window.cycle_start == datetime(2026, 11, 1, 3, tzinfo=UTC)
    assert window.cycle_end == datetime(2026, 12, 1, 3, tzinfo=UTC)
    assert window.today == datetime(2026, 12, 29, 3, tzinfo=UTC)
    winter = demo['history'].history_period(datetime(2026, 7, 2, 15, tzinfo=UTC), ZONE)
    assert winter.general_start == datetime(2025, 7, 1, 4, tzinfo=UTC)
    assert winter.categories_start == datetime(2026, 6, 1, 4, tzinfo=UTC)


async def test_history_gives_a_complete_month_cost_and_keeps_today_for_the_simulator(
        history_environment, database, clock, demo, identity_settings, monkeypatch, tmp_path):
    """First start fills the period; Costs is complete; today's delivery is accepted; later starts fill only gaps."""
    clock.advance(15 * 3600)  # 2026-01-01 12:00 in Santiago
    history, costs = demo['history'], demo['prepare_costs']
    window = history.history_period(clock.now(), ZONE)
    await provision(database, clock, demo, window.general_start)
    added = await history.fill_history(database, clock, BUILDING, window)
    assert added == 365 * 96 + 6 * 31 * 96
    assert await history.fill_history(database, clock, BUILDING, window) == 0
    results = await publish_today(database, clock, demo)
    assert len(results) == 7 * 48 and {r.status for r in results} == {'accepted'}
    await assert_aggregates(database)

    for name, value in dict(CSRF_KEY=identity_settings.csrf_key.get_secret_value(), BUILDING_ID=str(BUILDING), ENVIRONMENT='test',
            LOGIN_BUCKET_KEY=identity_settings.login_bucket_key.get_secret_value(), PUBLIC_URL='http://localhost:8000', DEVELOPMENT_HTTP='true').items():
        monkeypatch.setenv('IDENTITY_' + name, value)
    monkeypatch.setattr(costs, 'MARKER', tmp_path/'marker.json')
    costs.MARKER.write_text(json.dumps(dict(configuration_revision=1, effective_from=window.general_start.isoformat())))
    settings = Settings(_env_file=None, environment='local', demo_calendar=True, building_timezone=ZONE)
    preview = await costs.prepare_financial_demo(database, clock, settings, BUILDING)
    calculation = preview['cycle']['calculation']
    assert (preview['cycle']['start_at'], preview['cycle']['end_at']) == ('2025-12-01T03:00:00Z', '2026-01-01T03:00:00Z')
    assert calculation['sufficiency'] == 'completo' and calculation['complete_total'] is not None
    assert preview['distribution']['state'] == 'available'
    assert float(preview['distribution']['unassigned_percent']) < 5
    repeated = await costs.prepare_financial_demo(database, clock, settings, BUILDING)
    assert repeated['cycle']['calculation']['id'] == calculation['id']

    clock.advance(24 * 3600)
    later = history.history_period(clock.now(), ZONE)
    assert await history.fill_history(database, clock, BUILDING, later) == 7 * 48
    assert {r.status for r in await publish_today(database, clock, demo)} == {'accepted'}
    await assert_aggregates(database)


async def test_calculated_total_is_evaluated_by_its_owner_without_replacing_readings(history_environment, database, clock, demo):
    """An installation that keeps a calculated total only receives its partial readings and pending totals."""
    from ecs_ec.consumption.pending_totals import PendingTotals
    clock.advance(15 * 3600)
    full = demo['history'].history_period(clock.now(), ZONE)
    await provision(database, clock, demo, full.today - timedelta(days=1, hours=6), calculated=True)
    assert await demo['history'].fill_history(database, clock, BUILDING, full) == 6 * (96 + 24)
    await PendingTotals(database, clock, calendar=True).run_due(BUILDING)
    async with UnitOfWork(database.sessions) as uow:
        counts = dict((await uow.session.execute(select(IncorporatedRecord.kind, func.count()).group_by(IncorporatedRecord.kind))).all())
    assert counts == {'measured': 720, 'calculated': 120}
    await assert_aggregates(database)
