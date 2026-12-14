#!/usr/bin/env bash
# Lokal ishlab chiqish xizmatlari: PostgreSQL 17 (parol: 1) va Redis.
# Ishlatish: scripts/dev-services.sh start | stop | status
# Ma'lumotlar: ~/.local/share/azauto (repodan tashqarida).
# NixOS: paketlar nix store'dan olinadi, foydalanuvchi profili o'zgartirilmaydi.
set -euo pipefail

D="${AZAUTO_DATA:-$HOME/.local/share/azauto}"
PGB="$(nix build nixpkgs#postgresql_17 --no-link --print-out-paths | grep -v -- '-\(man\|doc\|dev\|lib\)$' | tail -1)/bin"
RB="$(nix build nixpkgs#redis --no-link --print-out-paths | tail -1)/bin"

start() {
  mkdir -p "$D/pg-sock" "$D/redis"
  if [ ! -f "$D/pg/PG_VERSION" ]; then
    printf '1\n' > "$D/pwfile"
    "$PGB/initdb" -D "$D/pg" -U postgres --pwfile="$D/pwfile" -A scram-sha-256 -E UTF8 --locale=C.UTF-8 >/dev/null
    rm -f "$D/pwfile"
  fi
  "$PGB/pg_ctl" -D "$D/pg" status >/dev/null 2>&1 || \
    "$PGB/pg_ctl" -D "$D/pg" -o "-p 5432 -k $D/pg-sock -c listen_addresses=localhost" -l "$D/pg.log" -w start
  for db in azauto_dev azauto_test; do
    PGPASSWORD=1 "$PGB/psql" -h localhost -U postgres -tAc "select 1 from pg_database where datname='$db'" | grep -q 1 || \
      PGPASSWORD=1 "$PGB/createdb" -h localhost -U postgres "$db"
  done
  "$RB/redis-cli" ping >/dev/null 2>&1 || \
    "$RB/redis-server" --port 6379 --bind 127.0.0.1 --dir "$D/redis" --daemonize yes --logfile "$D/redis.log" --appendonly yes
  status
}

stop() {
  "$PGB/pg_ctl" -D "$D/pg" -m fast stop || true
  "$RB/redis-cli" shutdown || true
}

status() {
  "$PGB/pg_ctl" -D "$D/pg" status | head -1
  echo "redis: $("$RB/redis-cli" ping 2>&1)"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) echo "start | stop | status"; exit 1 ;;
esac
