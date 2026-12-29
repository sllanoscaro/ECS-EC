"""Register verified reading periods and maxima under the existing financial configuration permission."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import select

from ecs_ec.core.clock import Clock
from ecs_ec.core.retention import anniversary
from ecs_ec.core.unit_of_work import UnitOfWork
from ecs_ec.costs.calendar import cycle_months, majority_month
from ecs_ec.costs.models import DemandPeriod, Supply
from ecs_ec.costs.repository import CostsProblem
from ecs_ec.costs.schemas import DemandPeriodInput, SupplyInput


async def recorded_periods(uow: UnitOfWork, supply_id: UUID, cutoff_at: datetime) -> tuple[DemandPeriod, ...]:
    """Read the latest visible revision for every recorded month in one supply."""
    query = (select(DemandPeriod).where(DemandPeriod.supply_id == supply_id, DemandPeriod.created_at <= cutoff_at)
        .distinct(DemandPeriod.month).order_by(DemandPeriod.month, DemandPeriod.revision.desc()))
    return tuple(await uow.session.scalars(query))


async def append_period(uow: UnitOfWork, supply: Supply, command: DemandPeriodInput, actor_ref: str,
        clock: Clock, timezone: str) -> DemandPeriod:
    """Validate a closed period against the physical supply and append its audited revision under the building lock."""
    from ecs_ec.costs.adapters import Evidence

    now = clock.now()
    supply_data = SupplyInput.model_validate(supply.data)
    if supply.id != command.supply_id or supply_data.general_source_id != command.source_id:
        raise CostsProblem('demand_period_source_mismatch', 422)
    months = cycle_months(command.start, command.end, timezone)
    attributed = majority_month(months)
    if command.month not in {month for month, _ in months} or (attributed is not None and command.month != attributed):
        raise CostsProblem('demand_period_month_mismatch', 422)
    if command.end > now:
        raise CostsProblem('demand_period_not_closed', 422)
    periods = await recorded_periods(uow, supply.id, now)
    previous = next((row for row in periods if row.month == command.month), None)
    revision = previous.revision if previous is not None else 0
    if revision != command.expected_revision:
        raise CostsProblem('demand_period_revision_conflict', 409)
    for row in periods:
        if row.month != command.month:
            existing = DemandPeriodInput.model_validate(row.data)
            if existing.start < command.end and command.start < existing.end:
                raise CostsProblem('demand_period_overlaps', 409)
    row = DemandPeriod(id=uuid4(), supply_id=supply.id, month=command.month, revision=revision + 1,
        data=command.model_dump(mode='json'), created_at=now, actor_ref=actor_ref, retain_until=anniversary(now, timezone))
    uow.session.add(row)
    await uow.session.flush()
    await Evidence(clock, timezone).append(uow, building_id=supply.building_id, row=row, action='costs.demand_period.created')
    return row
