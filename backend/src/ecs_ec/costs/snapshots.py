"""004 physical input capture on001/002 and shared009 REPEATABLE READ UoW; no source reconstruction."""

from datetime import datetime
from typing import NamedTuple
from sqlalchemy import select

from ecs_ec.consumption.queries import Consumption
from ecs_ec.core.unit_of_work import UnitOfWork

from ecs_ec.costs.calendar import resolve_cycle_month
from ecs_ec.costs import demand_v2
from ecs_ec.costs.demand_periods import recorded_periods
from ecs_ec.costs.models import BillingCycle, Calculation, InputSnapshot, Supply
from ecs_ec.costs.repository import selected_profile, view
from ecs_ec.costs.schemas import DemandKind, DemandMaximum, DemandPeriodDetail, InputEvidence, InputEvidenceV2, ProfileInput, SupplyInput, PhysicalBlock


def copy_block(row):
    """Copy all original quantitative evidence needed after002's original payload expires."""
    return PhysicalBlock(record_id=row.record_id, revision=row.revision, category_revision=row.provenance_snapshot['category_revision'],
        configuration_revision=row.provenance_snapshot['configuration_revision'], source_id=row.provenance_snapshot['source_id'],
        start=row.start, end=row.end, energy_kwh=format(row.energy_kwh, 'f'), original_value=row.original_value_text,
        original_unit=row.original_unit)


async def capture(uow, *, consumption, supply_id, request, cutoff_at):
    """Capture actual supply, one published profile and physical inputs inside the caller's coherent read transaction."""
    supply = await uow.session.get(Supply, supply_id)
    profile = await selected_profile(uow, supply_id, cutoff_at)
    source, general_reason = (), 'insufficient_evidence'
    end = min(request.end, cutoff_at)
    if request.start < end:
        general = await consumption.read_general_snapshot(supply.building_id, request.start, end, cutoff_at, uow)
        source = tuple(copy_block(row) for row in general.rows)
        general_reason = general.reason_code
    evidence = InputEvidence(request=request, cutoff_at=cutoff_at, supply_id=supply.id, supply_revision=supply.revision,
        supply=SupplyInput.model_validate(supply.data), profile_id=profile.id if profile else None,
        profile_revision=profile.revision if profile else None, profile=ProfileInput.model_validate(profile.data) if profile else None,
        measurements=source, general_reason=general_reason, history=(), history_reason=None,
        billing_month_ref=None, billing_month_source_ref=None, billing_month_policy_version=None)
    month, month_source, policy = resolve_cycle_month(evidence)
    candidates = demand_v2.DemandWindows((), (), False)
    maxima = ()
    if month is not None and evidence.profile is not None:
        candidates = demand_v2.windows(evidence.profile, month)
        maxima = await capture_demand(uow, consumption, supply, evidence, month, candidates)
    return InputEvidenceV2.model_validate(evidence.model_dump() | dict(schema_version=2, billing_month_ref=month,
        billing_month_source_ref=month_source, billing_month_policy_version=policy, supplied_months=candidates.supplied,
        peak_months=candidates.peak, peak_season_unresolved=candidates.season_unresolved, demand_maxima=maxima))


class ReadingWindow(NamedTuple):
    """A verified range for the assigned month, with optional documentary maxima."""

    start: datetime
    end: datetime
    evidence: DemandPeriodDetail | None


async def capture_demand(uow: UnitOfWork, consumption: Consumption, supply: Supply, evidence: InputEvidence, assigned_month: str,
        candidates: demand_v2.DemandWindows) -> tuple[DemandMaximum, ...]:
    """Resolve actual cycle ranges once and copy only the monthly proofs needed for reproduction."""
    if evidence.profile is None:
        return ()
    request = evidence.request
    documented = {entry.month: DemandPeriodDetail.model_validate(view(entry))
        for entry in await recorded_periods(uow, supply.id, evidence.cutoff_at)}
    current = documented.get(assigned_month)
    current_window = ReadingWindow(request.start, request.end, current
        if current is not None and (current.start, current.end) == (request.start, request.end) else None)
    ranges: dict[str, ReadingWindow] = {}
    expected = (set(candidates.supplied) | set(candidates.peak)) - {assigned_month}
    for month in expected:
        registered = documented.get(month)
        if registered is not None and registered.end <= request.start:
            ranges[month] = ReadingWindow(registered.start, registered.end, registered)
    unpublished_months = expected - documented.keys()
    if unpublished_months:
        ranges.update(await prior_reading_windows(uow, evidence, unpublished_months))
    ranges[assigned_month] = current_window
    rows: dict[datetime, PhysicalBlock] = {}
    upper = min(max(window.end for window in ranges.values()), evidence.cutoff_at)
    lower = min(window.start for window in ranges.values())
    source_id = evidence.supply.general_source_id
    if lower < upper:
        history = await consumption.read_demand_history(supply.building_id, lower, upper, evidence.cutoff_at, uow)
        for row in history.rows:
            block = copy_block(row)
            if block.source_id == source_id:
                rows[block.start] = block
    kinds: tuple[tuple[DemandKind, tuple[str, ...]], ...] = (('supplied', candidates.supplied), ('peak', candidates.peak))
    maxima = tuple(demand_v2.maximum(month, kind, window.start, window.end, evidence.profile, rows,
        window.evidence, source_id, evidence.cutoff_at)
        for kind, months in kinds for month in months if (window := ranges.get(month)) is not None)
    return await use_retained_maxima(uow, evidence, maxima)


async def prior_reading_windows(uow: UnitOfWork, evidence: InputEvidence, months: set[str]) -> dict[str, ReadingWindow]:
    """Reuse unambiguous, closed v2 reading cycles for the same meter when no registry entry exists."""
    month = InputSnapshot.data['billing_month_ref'].astext
    query = (select(month, BillingCycle.start_at, BillingCycle.end_at)
        .join(InputSnapshot, InputSnapshot.cycle_id == BillingCycle.id)
        .join(Calculation, Calculation.snapshot_id == InputSnapshot.id)
        .where(BillingCycle.supply_id == evidence.supply_id, BillingCycle.end_at <= evidence.request.start,
            InputSnapshot.schema_version == 2, InputSnapshot.cutoff_at <= evidence.cutoff_at,
            InputSnapshot.created_at <= evidence.cutoff_at, month.in_(months),
            InputSnapshot.data['supply']['general_source_id'].astext == str(evidence.supply.general_source_id),
            Calculation.execution_state == 'completado', Calculation.temporal_state == 'cerrado').distinct())
    matched: dict[str, list[ReadingWindow]] = {}
    for reference, start, end in (await uow.session.execute(query)):
        matched.setdefault(reference, []).append(ReadingWindow(start, end, None))
    return {reference: values[0] for reference, values in matched.items() if len(values) == 1}


async def use_retained_maxima(uow: UnitOfWork, evidence: InputEvidence, maxima: tuple[DemandMaximum, ...]) -> tuple[DemandMaximum, ...]:
    """Reuse a complete measured proof from the same source, reading window and profile revision."""
    pending = {(row.month, row.kind): row for row in maxima if row.reason == 'insufficient_demand_history'}
    if not pending:
        return maxima
    query = (select(InputSnapshot.id, InputSnapshot.data['demand_maxima'])
        .join(BillingCycle, BillingCycle.id == InputSnapshot.cycle_id)
        .join(Calculation, Calculation.snapshot_id == InputSnapshot.id).where(BillingCycle.supply_id == evidence.supply_id,
            InputSnapshot.schema_version == 2, InputSnapshot.profile_version_id == evidence.profile_id,
            InputSnapshot.cutoff_at <= evidence.cutoff_at, InputSnapshot.created_at <= evidence.cutoff_at,
            InputSnapshot.data['supply']['general_source_id'].astext == str(evidence.supply.general_source_id),
            Calculation.execution_state == 'completado')
        .order_by(InputSnapshot.cutoff_at.desc(), InputSnapshot.id))
    retained: dict[tuple[str, DemandKind], DemandMaximum] = {}
    for snapshot_id, values in (await uow.session.execute(query)):
        for previous in values:
            row = DemandMaximum.model_validate(previous)
            key = (row.month, row.kind)
            current = pending.get(key)
            if (current is not None and key not in retained and row.maximum_kw is not None and row.record_id is not None
                    and row.start == current.start and row.end == current.end and row.period_id == current.period_id
                    and row.calendar_versions == current.calendar_versions):
                retained[key] = row.model_copy(update={'archived_snapshot_id': row.archived_snapshot_id or snapshot_id})
        if len(retained) == len(pending):
            break
    return tuple(retained.get((row.month, row.kind), row) for row in maxima)


async def read_snapshot(service, building_id, start, end, cutoff_at, principal, *, unit_of_work=None):
    """Read closed effective cycles for005 in a supplied or owned REPEATABLE READ UoW; never create resources."""
    from sqlalchemy import select, text
    from ecs_ec.core.unit_of_work import UnitOfWork
    from ecs_ec.consumption.models import Period, instant
    from ecs_ec.costs.models import BillingCycle
    from ecs_ec.costs.history import cycle_view, aggregates
    from ecs_ec.costs.schemas import CostsSnapshot
    from ecs_ec.costs.repository import CostsProblem
    service.authorize(principal)
    if building_id != service.building_id:
        raise CostsProblem('building_not_found', 404)
    period, cutoff = Period(start=start, end=end), instant(cutoff_at)
    if unit_of_work is None:
        async with UnitOfWork(service.database.sessions) as uow:
            await uow.session.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'))
            return await read_snapshot(service, building_id, period.start, period.end, cutoff, principal, unit_of_work=uow)
    if await unit_of_work.session.scalar(text('SHOW transaction_isolation')) not in {'repeatable read', 'serializable'}:
        raise CostsProblem('snapshot_isolation_required', 503)
    supply = await unit_of_work.session.scalar(select(Supply).where(Supply.building_id == building_id))
    rows = (await unit_of_work.session.scalars(select(BillingCycle).where(BillingCycle.supply_id == supply.id,
        BillingCycle.end_at >= period.start, BillingCycle.end_at < period.end, BillingCycle.end_at <= cutoff,
        BillingCycle.created_at <= cutoff).order_by(BillingCycle.end_at, BillingCycle.id))).all() if supply else []
    cycles = []
    for row in rows:
        value = await cycle_view(service, unit_of_work, row, cutoff)
        limited = (value.calculation.snapshot.request.boundary_limited if value.calculation else
            value.bill.boundary_limited if value.bill else row.data.get('boundary_limited', False))
        if not limited:
            cycles.append(value)
    available, comparable = aggregates(cycles)
    reasons = []
    if not cycles:
        reasons.append('no_closed_cycles')
    if not any(cycle.bill for cycle in cycles):
        reasons.append('no_bills')
    if not comparable:
        reasons.append('no_comparable_pairs')
    return CostsSnapshot(building_id=building_id, supply_id=supply.id if supply else None,
        start=period.start, end=period.end, timezone=service.timezone, cutoff_at=cutoff, cycles=tuple(cycles),
        available_totals=available, comparison_totals=comparable,
        complete_cycle_count=sum(c.calculation is not None and c.calculation.sufficiency == 'completo' for c in cycles),
        partial_cycle_count=sum(c.calculation is not None and c.calculation.sufficiency == 'parcial' for c in cycles),
        uncalculable_cycle_count=sum(c.calculation is None or c.calculation.sufficiency == 'no_calculable' for c in cycles),
        failed_cycle_count=sum(c.calculation is not None and c.calculation.execution_state == 'fallido' for c in cycles), reason_codes=reasons)
