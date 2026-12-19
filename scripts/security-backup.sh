#!/usr/bin/env bash
# Run on a private backup host, never inside a Vercel function or a pull request.
set -euo pipefail
umask 077

: "${RESTIC_REPOSITORY:?Set a dedicated encrypted restic repository}"
: "${RESTIC_PASSWORD_FILE:?Set an external restic password file}"
: "${POLITEST_DATABASE:?Specify the source database explicitly}"

if [[ ! "$POLITEST_DATABASE" =~ ^politest([_-][a-z0-9_-]+)?$ ]]; then
  echo "Invalid Politest database name." >&2
  exit 1
fi

source_name="$POLITEST_DATABASE"
archive="$source_name.archive"
case "${1:-}" in
  backup)
    : "${POLITEST_DUMP_CONFIG:?Set the private mongodump config file}"
    restic backup --tag "$source_name" --stdin-filename "$archive" --stdin-from-command -- \
      mongodump --config="$POLITEST_DUMP_CONFIG" --db="$source_name" --archive \
        --excludeCollection=sessions --excludeCollection=challenges --excludeCollection=ratelimits
    restic check
    ;;
  drill)
    : "${POLITEST_DRILL_PORT:?Specify the port of an isolated local MongoDB instance}"
    if [[ ! "$POLITEST_DRILL_PORT" =~ ^[1-9][0-9]{3,4}$ ]]; then
      echo "Invalid drill port." >&2
      exit 1
    fi
    destination="politest_restore_$(date -u +%Y%m%d_%H%M%S)_$$"
    restic dump --tag "$source_name" latest "/$archive" |
      mongorestore --host=127.0.0.1 --port="$POLITEST_DRILL_PORT" --archive --stopOnError \
        --nsInclude="$source_name.*" --nsFrom="$source_name.*" --nsTo="$destination.*"
    echo "Restored to isolated database $destination"
    ;;
  *)
    echo "Use backup or drill." >&2
    exit 1
    ;;
esac
