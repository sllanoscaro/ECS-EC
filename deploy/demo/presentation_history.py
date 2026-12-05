"""Rolling consumption for the isolated presentation, admitted through the measurement owner."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo

from sqlalchemy import select

from demo_profile import channels
from runner import scenario
from pas600_simulator.generator import generate_samples
from ecs_ec.consumption.bootstrap import bootstrap
from ecs_ec.consumption.catalog_storage import BuildingRow
from ecs_ec.consumption.models import BuildingContext, CategoryUpdate, ConfigurationInput, ReceptionAttempt
from ecs_ec.consumption.reception import Reception
from ecs_ec.consumption.validation import RawMeasurement
from ecs_ec.core.clock import FrozenClock
from ecs_ec.core.database import Database
from ecs_ec.core.unit_of_work import UnitOfWork
from ecs_ec.costs.calendar import shift_month

ZONE = ZoneInfo("America/Santiago")
BUILDING = UUID("be35a63d-5c49-4c08-b591-e5b2977b6508")
NAME = "Edificio de demostración · Campus"
ACTOR = "process:presentation_demo"
SOURCES = {row["category_id"]: UUID(row["source_id"]) for row in channels()}


def month_start(today: datetime, offset: int) -> datetime:
    """Return local midnight on the first of the requested relative month."""
    return datetime(*shift_month(today.year, today.month, offset), 1, tzinfo=ZONE)


async def building(database: Database, today: datetime) -> datetime:
    """Install all seven synthetic meters before the first reading, or verify the same building."""
    async with UnitOfWork(database.sessions) as uow:
        row = await uow.session.scalar(select(BuildingRow))
        if row is not None:
            if (row.id, row.name, row.timezone) != (BUILDING, NAME, ZONE.key):
                raise ValueError("La base de presentación ya contiene otro edificio.")
            return row.created_at.astimezone(ZONE)
        start = month_start(today, -12)
        await bootstrap(uow, building=BuildingContext(id=BUILDING, name=NAME, timezone=ZONE.key, created_at=start),
            configuration=ConfigurationInput(expected_revision=0, effective_from=start, timezone=ZONE.key,
                categories=[dict(category_id=key, source_id=value, source_label=f"Demo {key}", has_meter=True)
                            for key, value in SOURCES.items()]), clock=FrozenClock(start), actor_ref=ACTOR)
        await uow.commit()
        return start


def daily_readings(day: datetime, end: datetime, reference: str) -> list[RawMeasurement]:
    """Generate independent daily meter totals with weekly variation and actual DST-day lengths."""
    hours = (end.astimezone(UTC) - day.astimezone(UTC)) // timedelta(hours=1)
    factor = Decimal(85 + (day.toordinal() * 7) % 31) / 100
    loads = (90, 28, 17, 13, 10, 8, 6)
    return [RawMeasurement(building_id=BUILDING, category_id=key, source_id=source,
        start=day, end=end, value=str(load * hours * factor), unit="kWh",
        source_evidence_ref=reference, correlation_ref=reference)
        for (key, source), load in zip(SOURCES.items(), loads, strict=True)]


def quarter_readings(end: datetime, reference: str) -> list[RawMeasurement]:
    """Reproduce the live PAS600 day, including its last quarter at the following midnight."""
    settings = dict(categories=[dict(row, has_meter=True) for row in channels()], costs_demo=True)
    end = end.astimezone(UTC).astimezone(ZONE)
    data = scenario(end.astimezone(UTC) - timedelta(minutes=1), ZONE.key, settings)
    data = data.model_copy(update={"end": end})
    return [RawMeasurement(building_id=BUILDING, category_id=row.category_id, source_id=SOURCES[row.category_id],
        start=row.start, end=row.end, value=str(row.energy), unit="kWh", source_evidence_ref=reference,
        correlation_ref=reference) for row in generate_samples(data)]


async def admit_readings(database: Database, samples: list[RawMeasurement], reference: str,
                         admitted_at: datetime, attempt_id: UUID) -> None:
    """Admit one synthetic batch with the same validation and audit trail as historical seed data."""
    receiver = Reception(database, FrozenClock(admitted_at), authorized_processes={ACTOR: {BUILDING}},
                         calendar_processes=(ACTOR,))
    result = await receiver.accept(attempt_id, BUILDING, reference, ACTOR,
        [row.model_dump() for row in samples], reference)
    failures = {row.reason_code for row in result.results if row.status not in {"accepted", "duplicate"}}
    if len(result.results) != len(samples) or failures:
        raise ValueError(f"Incorporación incompleta para {reference}: {failures}")


async def history(database: Database, start: datetime, first_live_day: datetime) -> None:
    """Resume the initial reference history, retaining genuine live acquisition after the first launch."""
    async with database.sessions() as session:
        rejected = await session.scalar(select(CategoryUpdate.id).join(ReceptionAttempt).where(
            ReceptionAttempt.process_ref == ACTOR, CategoryUpdate.rejected_count > 0).limit(1))
        if rejected is not None:
            raise ValueError(f"Lote histórico rechazado; revise la actualización {rejected}.")
        completed = set(await session.scalars(select(ReceptionAttempt.publication_ref).where(
            ReceptionAttempt.process_ref == ACTOR, ReceptionAttempt.status == "completed")))
    day = start
    while day.date() < first_live_day.date():
        end = day + timedelta(days=1)
        ref = f"presentation/{day.date()}"
        if ref not in completed:
            samples = (quarter_readings(end, ref) if day >= first_live_day - timedelta(days=1)
                       else daily_readings(day, end, ref))
            await admit_readings(database, samples, ref, end, uuid5(BUILDING, ref))
        day = end
