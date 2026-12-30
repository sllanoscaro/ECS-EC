#!/usr/bin/env bash
# Checks the server files with synthetic secrets in an exclusive, disposable Compose project.
# Usage: deploy/tests/production_smoke.sh   (requires the ecs-ec-platform:local image, bash, curl)
#   SMOKE_HTTPS=0          skip the proxy, for machines whose ports 80/443 are taken
#   SMOKE_DAEMON_RESTART=1 also restart Docker with sudo; only for a disposable CI machine
# The .localhost domain uses the proxy's private CA. It does not validate public DNS,
# a public certificate or access from another network: those belong to 009:T022 and 006:T086.
set -euo pipefail
cd "$(dirname "$0")/../.."
https=${SMOKE_HTTPS:-1}
domain=ecs-smoke.localhost
app_port=58017
work=$(mktemp -d)
mkdir "$work/backups"

{
    sed -e '/^SITE_DOMAIN=/d' -e '/^POSTGRES_PASSWORD=/d' -e '/^IDENTITY_.*_KEY=/d' \
        -e '/^BACKUP_DIRECTORY=/d' -e '/^COMPOSE_PROFILES=/d' deploy/production.env.example
    echo "SITE_DOMAIN=$domain"
    echo "BACKUP_DIRECTORY=${SMOKE_BACKUP_MOUNT:-$work/backups}"
    echo "APP_PORT=$app_port"
    echo "DB_PORT=55457"
    if [ "$https" = 1 ]; then echo 'COMPOSE_PROFILES=https'; fi
    for name in POSTGRES_PASSWORD IDENTITY_CSRF_KEY IDENTITY_LOGIN_BUCKET_KEY; do
        echo "$name=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
    done
} > "$work/env"

compose() {
    # Name every file: an ambient COMPOSE_FILE or .env must never select another installation.
    docker compose --env-file "$work/env" -p ecs-production-smoke \
        -f compose.yaml -f compose.production.yaml "$@"
}

finish() {
    # Show evidence on failure, then remove only this project's containers and volumes.
    code=$?
    if [ "$code" -ne 0 ]; then
        compose ps -a || true
        for service in migrate app proxy backup; do
            # GitHub shows ::error lines in the run summary; the secrets here are disposable.
            echo "::error title=$service::$(compose logs --no-log-prefix --tail 15 "$service" 2>&1 | sed 's/%/%25/g' | sed ':a;N;$!ba;s/\n/%0A/g')"
        done
    fi
    compose exec -T backup sh -c 'rm -f /backups/ecs-ec-*.dump' > /dev/null 2>&1 || true
    compose down --volumes > /dev/null 2>&1 || true
    rm -rf "$work" || true
    exit "$code"
}
trap finish EXIT

fail() { echo "::error title=production smoke::$1"; exit 1; }
pass() { echo "ok: $1"; }

retry() {
    # Repeat a command for up to three minutes.
    for _ in $(seq 60); do if "$@" > /dev/null 2>&1; then return 0; fi; sleep 3; done
    return 1
}

query() { compose exec -T db psql -X -v ON_ERROR_STOP=1 -U ecs -d "$1" -Atc "$2" | tr -d '\r'; }
direct() { curl -s -o /dev/null -w '%{http_code}' "$@" "http://127.0.0.1:$app_port/api/v1/auth/csrf"; }
ready() { curl -fs "http://127.0.0.1:$app_port/api/v1/health/ready"; }

compose up -d --no-build --wait --wait-timeout 300
if compose ps -a --services | grep -qE '^(simulator|demo-setup)$'; then fail 'the demo was loaded'; fi
pass 'server files start without the demo'

[ "$(direct -H "Host: $domain")" = 403 ] || fail 'plain HTTP reached identity'
[ "$(direct -H "Host: $domain" -H 'X-Forwarded-Proto: https')" = 403 ] || fail 'a forged header reached identity'
pass 'identity rejects requests that skip the proxy'

check_https() {
    # Require the private CA; never disable certificate verification.
    curl -fs --cacert "$work/ca.crt" --resolve "$domain:443:127.0.0.1" "https://$domain/api/v1/health/ready"
}
if [ "$https" = 1 ]; then
    retry compose cp proxy:/data/caddy/pki/authorities/local/root.crt "$work/ca.crt" || fail 'no proxy certificate'
    retry check_https || fail 'HTTPS is not available'
    location=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --resolve "$domain:80:127.0.0.1" "http://$domain/ingreso/")
    [ "$location" = "308 https://$domain/ingreso/" ] || fail "unexpected redirect: $location"
    headers=$(curl -fs -D - -o /dev/null --cacert "$work/ca.crt" --resolve "$domain:443:127.0.0.1" \
        -H 'X-Forwarded-Proto: http' "https://$domain/api/v1/auth/csrf")
    grep -qiE '^set-cookie: .*; *secure' <<< "$headers" || fail 'the session cookie is not Secure'
    pass 'HTTPS, redirect and Secure cookie'
fi

today=$(compose exec -T backup date +%F | tr -d '\r')
compose exec -T db createdb -U ecs ecs_smoke_restore
compose cp deploy/restore.sh backup:/tmp/restore.sh > /dev/null
compose exec -T -e SOURCE_DATABASE=ecs -e PGDATABASE=ecs_smoke_restore backup \
    sh /tmp/restore.sh "/backups/ecs-ec-$today.dump" > /dev/null
revision=$(query ecs 'SELECT version_num FROM alembic_version')
[ -n "$revision" ] && [ "$revision" = "$(query ecs_smoke_restore 'SELECT version_num FROM alembic_version')" ] \
    || fail 'the restored schema differs'
tables="SELECT count(*) FROM information_schema.tables WHERE table_schema='public'"
[ "$(query ecs "$tables")" = "$(query ecs_smoke_restore "$tables")" ] || fail 'the restored tables differ'
pass 'the scheduled backup exists and restores'

# Old files are rotated only with a new backup; foreign files in the directory stay.
compose exec -T backup sh -c 'for day in $(seq -w 1 20); do echo old > "/backups/ecs-ec-2020-01-$day.dump"; done
    echo keep > /backups/foreign.dump; rm "/backups/ecs-ec-'"$today"'.dump"'
compose exec -T -e BACKUP_TIME=00:00 backup timeout 30 sh /deploy/backup_schedule.sh > /dev/null 2>&1 || true
kept=$(compose exec -T backup sh -c 'ls /backups/ecs-ec-*.dump | wc -l; ls /backups/foreign.dump | wc -l' | tr -d ' \r' | paste -sd, -)
[ "$kept" = '14,1' ] || fail "unexpected backups kept: $kept"
compose exec -T backup rm /backups/foreign.dump
pass 'backup rotation keeps 14 files'

compose exec -T app /app/.venv/bin/python -c 'import os, signal; os.kill(1, signal.SIGTERM)' || true
compose exec -T db sh -c 'kill -INT 1' || true
sleep 3
retry ready || fail 'the services did not come back after stopping'
pass 'database and application restart by themselves'

if [ "${SMOKE_DAEMON_RESTART:-0}" = 1 ]; then
    sudo systemctl restart docker
    if [ "$https" = 1 ]; then retry check_https || fail 'HTTPS did not come back after restarting Docker'
    else retry ready || fail 'the application did not come back after restarting Docker'; fi
    [ "$(query ecs 'SELECT version_num FROM alembic_version')" = "$revision" ] || fail 'data was lost'
    pass 'everything returns after restarting Docker'
fi
