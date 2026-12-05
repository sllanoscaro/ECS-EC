"""Replay missing synthetic readings after downtime in the presentation's original installation."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import func, select

from ecs_ec.consumption.catalog_storage import InstallationRow
from ecs_ec.consumption.models import CategoryReceptionState, IncorporatedRecord
from ecs_ec.consumption.validation import RawMeasurement
from ecs_ec.core.clock import Clock
from ecs_ec.core.database import Database
from presentation_history import BUILDING, SOURCES, ZONE, admit_readings, daily_readings, quarter_readings


async def missing_readings(database: Database, day: datetime, until: datetime) -> list[RawMeasurement]:
    """Keep existing evidence, including withdrawn detail, and stop at administrative reconfiguration."""
    result: list[RawMeasurement] = []
    async with database.sessions() as session:
        changed = await session.scalar(select(func.min(InstallationRow.effective_from)).where(
            InstallationRow.building_id == BUILDING, InstallationRow.revision > 1))
        stop = min(until, changed) if changed else until
        while day < stop:
            boundary = day + timedelta(days=1)
            end = min(boundary.astimezone(UTC), stop.astimezone(UTC))
            existing = (await session.execute(select(IncorporatedRecord.category_id, IncorporatedRecord.start,
                IncorporatedRecord.end).where(IncorporatedRecord.building_id == BUILDING,
                IncorporatedRecord.start >= day, IncorporatedRecord.start < end))).all()
            duration = end - day.astimezone(UTC)
            covered = sum((b - a for _, a, b in existing), timedelta())
            if covered < duration * len(SOURCES):
                ref = f"presentation/replay/{day.date()}"
                daily_categories = {category for category, a, b in existing if a == day and b == end
                                    and end == boundary.astimezone(UTC)}
                if daily_categories or (not existing and boundary <= until - timedelta(days=1) and boundary <= stop):
                    result.extend(row for row in daily_readings(day, boundary, ref)
                                  if row.category_id not in daily_categories)
                else:
                    # A partial day uses the same quarter-hour sequence as the live PAS600.
                    recorded = {(category, start, finish) for category, start, finish in existing}
                    result.extend(row for row in quarter_readings(boundary, ref)
                                  if row.end <= end and (row.category_id, row.start, row.end) not in recorded)
            day = boundary
    return result


async def recover_closed_days(database: Database, first: datetime, today: datetime, clock: Clock) -> None:
    """Admit a missing historical batch and the current closed prefix through the measurement owner."""
    missing = await missing_readings(database, first, today)
    if not missing:
        return
    while True:
        now = clock.now()
        cutoff = now.replace(minute=now.minute // 15 * 15, second=0, microsecond=0)
        pending = missing + await missing_readings(database, today, cutoff)
        if not pending:
            return
        async with database.sessions() as session:
            admissible = await session.scalar(select(func.max(CategoryReceptionState.next_admissible_at)).where(
                CategoryReceptionState.building_id == BUILDING))
        if admissible and admissible > now:
            print(f"Recuperación de consumo programada para {admissible.astimezone(ZONE).isoformat()}.", flush=True)
            await asyncio.sleep((admissible - now).total_seconds())
            continue
        # One normal PAS600 day's worth of endings fits the owner's audit payload per category.
        endings = sorted({row.end for row in pending})
        last = endings[min(96, len(endings)) - 1]
        batch = [row for row in pending if row.end <= last]
        # Historical admission uses the demo calendar and never predates the last accepted update.
        admitted_at = max(admissible, last) if admissible else last
        attempt = uuid4()
        await admit_readings(database, batch, f"presentation/replay/{attempt}", admitted_at, attempt)
        print(f"Recuperación de consumo completada: {len(batch)} lecturas.", flush=True)
        missing = [row for row in missing if row.end > last]
