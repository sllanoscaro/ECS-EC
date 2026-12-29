"""Explicit local-only removal of Costs data; requires a preexisting complete PostgreSQL backup.

Consumption, accounts, reports, notifications and the functional audit are preserved.
"""
import argparse
import asyncio
import json
from pathlib import Path

from sqlalchemy import select, text

from ecs_ec.consumption.catalog_storage import BuildingRow
from ecs_ec.core.database import Database
from ecs_ec.core.settings import Settings
from ecs_ec.core.unit_of_work import UnitOfWork

TABLES = ('cost_supply', 'cost_profile_version', 'cost_profile_segment', 'cost_profile_charge', 'cost_billing_cycle',
    'cost_input_snapshot', 'cost_calculation', 'cost_calculation_component', 'cost_bill', 'cost_bill_revision',
    'cost_bill_line', 'cost_comparison', 'cost_comparison_line', 'cost_operation_idempotency')


async def reset(backup, include_manual=False):
    """Empty only the Costs tables of the synthetic building; data entered by a person needs explicit inclusion."""
    with backup.open('rb') as stream:
        if stream.read(5) != b'PGDMP':
            raise ValueError('complete_postgresql_backup_required')
    settings = Settings()
    if settings.environment != 'local':
        raise ValueError('local_only')
    database = Database(settings.database_url.get_secret_value())
    try:
        async with UnitOfWork(database.sessions) as uow:
            building = await uow.session.scalar(select(BuildingRow).with_for_update())
            if building is None or building.name != 'Edificio de demostración sintético':
                raise ValueError('synthetic_context_required')
            if not include_manual and await uow.session.scalar(text('SELECT count(*) FROM cost_operation_idempotency')):
                raise ValueError('refuses_manual_cost_operations')
            removed = {name: await uow.session.scalar(text(f'SELECT count(*) FROM {name}')) for name in TABLES}
            # Without CASCADE, PostgreSQL refuses if any table outside Costs starts to depend on these.
            await uow.session.execute(text('TRUNCATE ' + ', '.join(TABLES)))
            await uow.commit()
        print(json.dumps(dict(status='costs_reset', removed=removed)), flush=True)
    finally:
        await database.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backup-file', type=Path, required=True)
    parser.add_argument('--include-manual', action='store_true', help='Also remove data entered through the interface')
    args = parser.parse_args()
    asyncio.run(reset(args.backup_file, args.include_manual))
