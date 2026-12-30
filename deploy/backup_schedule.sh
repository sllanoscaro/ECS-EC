#!/bin/sh
# Daily PostgreSQL backup loop for compose.production.yaml; reuses backup.sh unchanged.
# Inputs: libpq variables, TZ, BACKUP_TIME (HH:MM) and BACKUP_KEEP (files kept; 0 keeps all).
# Output: /backups/ecs-ec-YYYY-MM-DD.dump. The file itself records that the day is done, so a
# restart neither repeats nor skips it: a server that was off at BACKUP_TIME catches up later.
set -eu
umask 077
: "${BACKUP_TIME:=02:30}" "${BACKUP_KEEP:=14}"
case "$BACKUP_TIME" in
    [01][0-9]:[0-5][0-9]|2[0-3]:[0-5][0-9]) ;;
    *) echo 'BACKUP_TIME must be HH:MM' >&2; exit 2 ;;
esac
case "$BACKUP_KEEP" in
    0) ;;
    0*|*[!0-9]*) echo 'BACKUP_KEEP must be a whole number' >&2; exit 2 ;;
esac
start="${BACKUP_TIME%:*}${BACKUP_TIME#*:}"

pause() {
    # Wait in the background so a container stop is attended immediately.
    sleep "$1" &
    wait $!
}

backups() {
    # List only files with this script's exact name, newest first.
    find /backups -maxdepth 1 -type f -name 'ecs-ec-[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].dump' | sort -r
}

trap 'exit 0' HUP INT TERM
while :; do
    target="/backups/ecs-ec-$(date +%F).dump"
    # The first backup of an installation does not wait for BACKUP_TIME.
    if [ ! -e "$target" ] && { [ "$(date +%H%M)" -ge "$start" ] || [ -z "$(backups)" ]; }; then
        if /bin/sh /deploy/backup.sh "$target"; then
            # Old files are removed only after a new valid backup exists.
            if [ "$BACKUP_KEEP" -gt 0 ]; then
                backups | tail -n "+$((BACKUP_KEEP + 1))" | while IFS= read -r old; do rm -- "$old"; done
            fi
        else
            echo 'Backup failed; retrying in 15 minutes' >&2
            pause 900
        fi
    fi
    pause 60
done
