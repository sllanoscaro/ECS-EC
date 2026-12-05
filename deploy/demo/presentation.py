"""Provision functional presentation accounts, financial cycles, SMTP rules and the live PAS600 source."""

import asyncio
import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.engine import make_url

from ecs_ec.consumption.queries import Consumption
from ecs_ec.consumption.store import MeasurementStore
from ecs_ec.core.clock import SystemClock
from ecs_ec.core.database import Database
from ecs_ec.core.settings import Settings
from ecs_ec.costs.schemas import DemandPeriodInput
from ecs_ec.costs.services import Costs
from ecs_ec.identity.models import Account
from ecs_ec.identity.schemas import AccountCreate, Principal
from ecs_ec.identity.security import preauth_context
from ecs_ec.identity.services import Identity
from ecs_ec.identity.sessions import logout
from ecs_ec.notifications.schemas import validate
from ecs_ec.notifications.services import Notifications
from ecs_ec.notifications.settings import NotificationSettings

from prepare_costs import bill_for, tariff
from presentation_history import BUILDING, NAME, SOURCES, ZONE, building, history, month_start
from presentation_recovery import recover_closed_days
from setup import prepare_transport

ADMIN = "admin@presentacion.example.test"
OPERATOR = "sllanoscaro@gmail.com"
ROOT = Path("/demo")


async def login(identity: Identity, email: str, password: str) -> Principal:
    """Open an ordinary local session for the seed and return its authorized principal."""
    cookie, _ = await preauth_context(identity, None)
    _, principal = await identity.login(email, password, cookie, "127.0.0.1")
    return principal


async def account(identity: Identity, email: str, filename: str, admin: Principal | None) -> Principal:
    """Create and renew each demo credential through identity, resuming interrupted first setup."""
    password = (Path("/run/presentation") / filename).read_text().strip()
    temporary = password + "-inicial"
    async with identity.database.sessions() as session:
        existing = await session.scalar(select(Account).where(Account.email_key == email))
    if existing is None:
        if admin is None:
            await identity.bootstrap(email, temporary)
        else:
            await identity.create_account(admin, AccountCreate(email=email, initial_password=temporary,
                role="operador", status="active"))
    if existing is None or existing.must_change_password:
        principal = await login(identity, email, temporary)
        await identity.change_password(principal, temporary, password)
    return await login(identity, email, password)


async def costs(service: Costs, admin: Principal, anchor: datetime) -> None:
    """Publish one tariff, documentary maxima, two closed calculations and their matched bills."""
    source = SOURCES["CAT-01"]
    supply, _ = await service.put_supply(admin, dict(general_board_ref="Medidor general del campus",
        category_id="CAT-01", general_source_id=source, distributor="Distribuidora de demostración",
        location=NAME, connection_conditions="BT4.3 simulada", document_refs=["synthetic:presentation"],
        measurement_point_differences=[]), "presentation-supply", if_none_match="*")
    identifier = UUID(supply["id"])
    await service.create_profile(admin, tariff(identifier, ZONE.key, month_start(anchor, -26).isoformat()),
                                 "presentation-tariff")
    for offset in range(-14, 0):
        start, end = month_start(anchor, offset), month_start(anchor, offset + 1)
        month = start.strftime("%Y-%m")
        peak = 4 <= start.month <= 9
        await service.save_demand_period(admin, DemandPeriodInput(supply_id=identifier, source_id=source, month=month,
            start=start, end=end, document_reference=f"Máximos simulados {month}", supplied_kw=str((280 if end == anchor else 210) + start.month),
            peak_kw=str((265 if end == anchor else 150) + start.month) if peak else None, peak_calendar_versions=("demo-peak-v1",) if peak else ()),
            f"presentation-demand-{month}")
        if offset < -2:
            continue
        result, _ = await service.calculate(admin, dict(start=start, end=end, supply_id=identifier, timezone=ZONE.key,
            boundary_criterion="Mes calendario simulado"), f"presentation-calculation-{month}")
        if result["complete_total"] is None:
            raise ValueError(f"Ciclo incompleto {month}: {result['reason_codes']}")
        bill, _ = await service.save_bill(admin, bill_for(result, ZONE.key, end), f"presentation-bill-{month}")
        await service.create_comparison(admin, dict(calculation_id=result["id"], bill_revision_id=bill["bill_revision_id"]),
                                        f"presentation-comparison-{month}")


async def rules(service: Notifications, admin: Principal, recipient: UUID) -> None:
    """Prepare an active daily reception digest and a manually activatable one-minute SMTP demonstration."""
    anchor = ROOT / "presentation-schedule"
    if not anchor.exists():
        anchor.write_text((datetime.now(UTC) - timedelta(days=1) + timedelta(seconds=25)).isoformat())
    for name, value, unit in (("Resumen diario de recepción", 24, "horas"), ("Prueba SMTP de un minuto", 1, "minutos")):
        config = validate("RuleInput", dict(name=name, timezone=ZONE.key, recipient_ids=[str(recipient)],
            mode="periodica", content_types=["recepcion"], schedule=dict(kind="intervalo", starts_at=anchor.read_text(),
            interval_value=value, interval_unit=unit)))
        saved = await service.mutate(admin, "created", config, f"presentation-rule-{unit}")
        if unit == "horas" and saved["status"] == "desactivada":
            preview = await service.preview(admin, config)
            await service.mutate(admin, "activated", {"preview_token": preview["preview_token"]},
                "presentation-activate", identifier=UUID(saved["id"]), if_match=f'"{saved["revision"]}"')


async def main() -> None:
    """Refuse non-demo databases and preserve edits and credentials after the first completed provisioning."""
    settings = Settings()
    url = settings.database_url.get_secret_value()
    options = settings.identity_options()
    if (settings.environment, settings.demo_calendar, make_url(url).database, options.building_id, settings.building_timezone) != (
            "local", True, "ecs_presentation_demo", BUILDING, ZONE.key):
        raise ValueError("Se requiere la base y el edificio exclusivos de la presentación local.")
    clock, database = SystemClock(), Database(url)
    try:
        today = clock.now().astimezone(ZONE).replace(hour=0, minute=0, second=0, microsecond=0)
        start = await building(database, today)
        anchor = ROOT / "presentation-start"
        if not anchor.exists():
            anchor.write_text(today.date().isoformat())
        first = datetime.fromisoformat(anchor.read_text()).replace(tzinfo=ZONE)
        ready = ROOT / "presentation-ready"
        if not ready.exists():
            await history(database, start, first)
            identity = Identity(database, options, clock, ZONE.key)
            consumption = Consumption(database, clock, BUILDING, MeasurementStore())
            admin = await account(identity, ADMIN, "admin", None)
            operator = await account(identity, OPERATOR, "operator", admin)
            await logout(identity, operator)
            await costs(Costs(database, clock, identity, consumption), admin, first)
            await rules(Notifications(database, clock, identity, consumption, NotificationSettings()), admin, operator.account_id)
            await logout(identity, admin)
            (ROOT / "costs-demo-v1.json").write_text(json.dumps(dict(configuration_revision=1, effective_from=start.isoformat())))
            ready.touch(mode=0o600)
        await recover_closed_days(database, first, today, clock)
        await prepare_transport(database, clock, BUILDING, ZONE.key, int(os.environ["DEMO_UID"]))
        print("Historial, ciclos, cuentas y reglas preparados.", flush=True)
    finally:
        await database.close()


if __name__ == "__main__":
    asyncio.run(main())
