"""Explicit synthetic history for a deployed test server that has no meters connected yet.

Unlike the local demo this never runs at startup, publishes nothing over SFTP and works with
ENVIRONMENT=production. It only accepts an installation without consumption, or one this script
prepared before; a repeat run fills the days elapsed since. Back up the database first: restoring
that file is how the synthetic readings are removed.
"""
import argparse
import asyncio
import os
from uuid import UUID

from sqlalchemy import select

from demo_profile import channels
from history import history_period, prepare_history
from ecs_ec.consumption.bootstrap import bootstrap
from ecs_ec.consumption.catalog_storage import BuildingRow, MeasurementSourceRow
from ecs_ec.consumption.models import BuildingContext, ConfigurationInput
from ecs_ec.core.clock import SystemClock
from ecs_ec.core.database import Database
from ecs_ec.core.settings import Settings
from ecs_ec.core.unit_of_work import UnitOfWork

NAME = 'Edificio de demostración sintético'


async def load():
    """Provision the synthetic building when absent, refuse any other one, and complete its history."""
    settings, clock = Settings(), SystemClock()
    building_id, timezone = UUID(os.environ['IDENTITY_BUILDING_ID']), settings.building_timezone
    descriptors = channels()
    database = Database(settings.database_url.get_secret_value())
    try:
        async with UnitOfWork(database.sessions) as uow:
            existing = await uow.session.scalar(select(BuildingRow))
            if existing is None:
                await bootstrap(uow, building=BuildingContext(id=building_id, name=NAME, timezone=timezone,
                    created_at=clock.now()), configuration=ConfigurationInput(expected_revision=0,
                    effective_from=history_period(clock.now(), timezone).start, timezone=timezone,
                    categories=[dict(category_id=c['category_id'], has_meter=True, source_id=c['source_id'],
                        source_label=f"Demo {c['category_id']}") for c in descriptors]),
                    clock=clock, actor_ref='process:consumption_bootstrap')
                await uow.commit()
            elif (existing.id, existing.name, existing.timezone) != (building_id, NAME, timezone):
                raise SystemExit('Este servidor tiene un edificio que no es sintético: no se cargó nada.')
            else:
                sources = set(await uow.session.scalars(select(MeasurementSourceRow.id)))
                if not sources <= {UUID(c['source_id']) for c in descriptors}:
                    raise SystemExit('Hay medidores que no son sintéticos: no se cargó nada.')
        await prepare_history(database, clock, building_id, timezone)
    finally:
        await database.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--synthetic', action='store_true', required=True,
        help='Confirma que se cargarán lecturas simuladas, no mediciones reales.')
    parser.parse_args()
    asyncio.run(load())
