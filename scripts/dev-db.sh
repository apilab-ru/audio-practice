#!/bin/sh
set -eu
umask 077

workspace=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
cluster_dir="$workspace/tmp/dev-db"
data_dir="$cluster_dir/data"
database=audio_practice
port=55433

case "${1:-}" in
  up)
    mkdir -p "$cluster_dir"
    if [ ! -f "$data_dir/PG_VERSION" ]; then
      initdb -D "$data_dir" --locale=C --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256
    fi

    if ! pg_ctl -D "$data_dir" status >/dev/null; then
      pg_ctl -D "$data_dir" -l "$cluster_dir/postgres.log" \
        -o "-c listen_addresses='' -c unix_socket_directories=/tmp -p $port" -w start
    fi

    db_exists=$(psql -X -qAt -v ON_ERROR_STOP=1 -h /tmp -p "$port" -U "$(id -un)" \
      -d postgres -c "SELECT 1 FROM pg_database WHERE datname = '$database'")
    if [ "$db_exists" != 1 ]; then
      createdb -h /tmp -p "$port" -U "$(id -un)" "$database"
    fi

    printf 'Development database %s is ready on the /tmp socket, port %s.\n' "$database" "$port"
    ;;
  down)
    if [ -f "$data_dir/PG_VERSION" ] && pg_ctl -D "$data_dir" status >/dev/null; then
      pg_ctl -D "$data_dir" -m fast -w stop
    else
      printf 'Development database is already stopped.\n'
    fi
    ;;
  *)
    printf 'Usage: %s up|down\n' "$0" >&2
    exit 2
    ;;
esac
