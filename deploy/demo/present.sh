#!/usr/bin/env bash
# Start or stop only the isolated presentation project, preserving its volumes and private credentials.
set -euo pipefail
cd "$(dirname "$0")/../.."
state="${XDG_STATE_HOME:-$HOME/.local/state}/ecs-ec/presentation"
umask 077
export OBS_RESOURCE_ROOT="$state/observability/test" OBS_UID="$(id -u)"
export OBS_DASHBOARD_DIRECTORY="$state/dashboards" DEMO_SECRETS="$state/accounts"
compose=(docker compose --env-file "$state/compose.env" -p ecs-ec-presentation -f compose.yaml -f compose.override.yaml -f deploy/demo/presentation.compose.yaml --profile observability --profile mail)
mkdir -p "$state" "$DEMO_SECRETS"
exec 9>"$state/prepare.lock"
flock 9
case "${1:-up}" in
  down) exec "${compose[@]}" down ;;
  up) ;;
  *) echo 'Uso: deploy/demo/present.sh [up|down]' >&2; exit 2 ;;
esac
uv run --locked python deploy/demo/presentation_host.py "$state"
"${compose[@]}" up -d --build --wait
uv run --locked python deploy/demo/presentation_check.py "$state"
