"""Prepare stable, private local presentation credentials, TLS and Grafana dashboards."""

import os
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts/observability"))
from manage_programmer import update
from prepare_local import prepare, process_material
from render_dashboard import render


def password(path: Path) -> str:
    """Create a random private login once and reuse it across restarts."""
    if not path.exists():
        path.write_text(secrets.token_urlsafe(24) + "\n")
    return path.read_text().strip()


def main(state: Path) -> None:
    """Provision an isolated loopback Compose environment and the separate technical viewer."""
    os.umask(0o077)
    for account in ("admin", "operator"):
        password(state / "accounts" / account)
    env = state / "compose.env"
    if not env.exists():
        settings = dict(POSTGRES_USER="presentation", POSTGRES_DB="ecs_presentation_demo",
            POSTGRES_PASSWORD=secrets.token_urlsafe(32), ENVIRONMENT="local", BUILDING_TIMEZONE="America/Santiago",
            IDENTITY_ENABLED="true", IDENTITY_DEVELOPMENT_HTTP="true", IDENTITY_CSRF_KEY=secrets.token_urlsafe(32),
            IDENTITY_LOGIN_BUCKET_KEY=secrets.token_urlsafe(32), IDENTITY_BUILDING_ID="be35a63d-5c49-4c08-b591-e5b2977b6508",
            APP_PORT="8770", PUBLIC_URL="http://localhost:8770", DB_PORT="5470", PAS600_PORT="2270",
            OBS_ENABLED="true", OBS_ENVIRONMENT="test", OBS_REQUIRE_QUOTAS="false", OBS_RETENTION="24h",
            OBS_RETENTION_HOURS="24", OBS_PORT="3470", OBS_PUBLIC_URL="https://localhost:3470/grafana/",
            OBS_STORE_SUBNET="172.30.70.0/24", OBS_STORE_DYNAMIC_RANGE="172.30.70.128/25",
            OBS_GATEWAY_IP="172.30.70.2", MAILPIT_UI_PORT="8070", MAILPIT_SMTP_PORT="1070",
            NOTIFICATION_ENABLED="true", MAIL_TRANSPORT="local_prueba", SMTP_HOST="mailpit")
        temporary = env.with_suffix(".tmp")
        temporary.write_text("".join(f"{key}={value}\n" for key, value in settings.items()))
        temporary.replace(env)
    directory = prepare("test", state / "observability")
    process_material(directory)
    technical = password(state / "technical-password")
    if not (directory / "credentials/registry.json").exists():
        update(directory.parent, "test", "prog-presentacion", "grant", technical.encode())
    render("test", "007-v1", 1.0, state / "dashboards")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
