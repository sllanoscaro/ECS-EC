"""Local-only, idempotent preparation using the owners' configuration APIs."""
import asyncio
import json
import os
from pathlib import Path
from uuid import UUID

import asyncssh
from sqlalchemy import select
import prepare_costs
from demo_profile import BINDING_ID, channels
from history import history_period, prepare_history
from ecs_ec.acquisition.schemas import BindingInput
from ecs_ec.acquisition.config import AcquisitionSettings, current_binding, install_binding
from ecs_ec.consumption.bootstrap import bootstrap
from ecs_ec.consumption.catalog_storage import BuildingRow, MeasurementSourceRow, read_revisions
from ecs_ec.consumption.models import BuildingContext, ConfigurationInput
from ecs_ec.core.clock import SystemClock
from ecs_ec.core.database import Database
from ecs_ec.core.settings import Settings
from ecs_ec.core.unit_of_work import UnitOfWork


async def prepare_calculations(database, clock, settings, building_id):
    """Calculate the last closed month from the prepared history; an administrator's changes never block startup."""
    if not os.environ.get('IDENTITY_CSRF_KEY') or not prepare_costs.MARKER.exists():
        return
    try:
        await prepare_costs.prepare_financial_demo(database, clock, settings, building_id)
    except RuntimeError as error:
        print(json.dumps(dict(status='costs_not_prepared', reason=str(error))), flush=True)


async def main():
    """Provision only a local demo context, then preserve its SSH identity across starts."""
    settings = Settings()
    if settings.environment != 'local':
        raise RuntimeError('demo_requires_local_environment')
    database = Database(settings.database_url.get_secret_value())
    clock = SystemClock()
    building_id = UUID(os.environ['IDENTITY_BUILDING_ID'])
    descriptors = channels()
    try:
        async with UnitOfWork(database.sessions) as uow:
            existing = await uow.session.scalar(select(BuildingRow))
            if existing is None:
                await bootstrap(uow, building=BuildingContext(id=building_id,
                    name='Edificio de demostración sintético', timezone=settings.building_timezone,
                    created_at=clock.now()), configuration=ConfigurationInput(expected_revision=0,
                    effective_from=history_period(clock.now(), settings.building_timezone).general_start,
                    timezone=settings.building_timezone, categories=[dict(category_id=c['category_id'], has_meter=True,
                        source_id=c['source_id'], source_label=f"Demo {c['category_id']}") for c in descriptors]),
                    clock=clock, actor_ref='process:consumption_bootstrap')
                await uow.commit()
            elif existing.id != building_id or existing.name != 'Edificio de demostración sintético' or existing.timezone != settings.building_timezone:
                raise RuntimeError('demo_refuses_existing_installation')
        async with UnitOfWork(database.sessions) as uow:
            total = descriptors[0]
            if await uow.session.get(MeasurementSourceRow, UUID(total['source_id'])) is None:
                uow.session.add(MeasurementSourceRow(id=UUID(total['source_id']), building_id=building_id,
                    label='Demo CAT-01', created_at=clock.now()))
            first = (await read_revisions(uow, building_id))[0]
            await uow.commit()
        # Costs needs CAT-01 measured during the whole prepared period. Installations created with a
        # calculated total keep their choice and must use the explicit preparation or reset.
        prepare_costs.MARKER = Path('/demo/costs-demo-v1.json')
        if first.entry('CAT-01').has_meter and not prepare_costs.MARKER.exists():
            prepare_costs.MARKER.write_text(json.dumps(dict(configuration_revision=first.revision,
                effective_from=first.effective_from.isoformat())))
            prepare_costs.MARKER.chmod(0o600)
        binding = dict(id=BINDING_ID, revision=1, building_id=str(building_id), username='demo',
            directory='/', timezone=settings.building_timezone, publisher_serial='SYNTHETIC-PAS600',
            publisher_remote_id='synthetic-pas600', channels=descriptors)
        previous = await current_binding(database, 'demo')
        if previous is None:
            await install_binding(database, clock, AcquisitionSettings(), 'process:pas600-demo', binding)
        elif previous.model_dump(mode='json') != BindingInput.model_validate(binding).model_dump(mode='json'):
            raise RuntimeError('demo_binding_changed')
        await prepare_history(database, clock, building_id, settings.building_timezone)
        await prepare_calculations(database, clock, settings, building_id)
        root = Path('/demo')
        for folder in ('server', 'client', 'bytes', 'state', 'runs'):
            (root/folder).mkdir(mode=0o700, exist_ok=True)
        for filename in ('server/host_key', 'client/key'):
            path = root/filename
            if not path.exists():
                asyncssh.generate_private_key('ssh-ed25519').write_private_key(path)
                path.chmod(0o600)
        host = asyncssh.read_private_key(root/'server/host_key')
        client = asyncssh.read_private_key(root/'client/key')
        auth = root/'server/auth.json'
        auth.write_text(json.dumps({'demo': {'public_keys': [client.export_public_key().decode()]}}))
        auth.chmod(0o600)
        (root/'client/known_hosts').write_bytes(b'[app]:2222 '+host.export_public_key())
        (root/'client/transport.json').write_text(json.dumps(dict(destination_alias='local-demo',
            host='app', port=2222, directory='/', username='demo',
            known_hosts_file='/demo/client/known_hosts', auth={'private_key_file':'/demo/client/key'},
            publication_gap_seconds=900, local_calendar=True, max_attempts=3)))
        for path in [root, *root.rglob('*')]:
            os.chown(path, 10001, 10001)
        print('Demostración local preparada.', flush=True)
    finally:
        await database.close()


if __name__ == '__main__':
    asyncio.run(main())
