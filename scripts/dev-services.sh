#!/usr/bin/env bash
# Lokal ishlab chiqish xizmatlari: PostgreSQL 17 (parol: 1) va Redis.
# Ishlatish: scripts/dev-services.sh start | stop | status
# Ma'lumotlar: ~/.local/share/azauto (repodan tashqarida).
# NixOS (nix bor): paketlar nix store'dan olinadi, foydalanuvchi profili o'zgartirilmaydi.
# Boshqa tizim (nix yo'q): rootless podman konteynerlari (azauto-pg, azauto-redis),
# ma'lumotlar named volume'larda (azauto-pgdata, azauto-redisdata).
set -euo pipefail

D="${AZAUTO_DATA:-$HOME/.local/share/azauto}"

if ! command -v nix >/dev/null 2>&1; then
  PG_IMG="${PG_IMAGE:-docker.io/library/postgres:17}"
  RD_IMG="${REDIS_IMAGE:-docker.io/library/redis:7}"
  command -v podman >/dev/null 2>&1 || { echo "nix ham, podman ham topilmadi"; exit 1; }

  ensure() { # nom, rasm, buyruq (ixtiyoriy), ...run argumentlari
    local name="$1" img="$2" cmd="$3"; shift 3
    if podman container exists "$name"; then
      [ "$(podman inspect -f '{{.State.Running}}' "$name")" = true ] || podman start "$name" >/dev/null
    else
      # shellcheck disable=SC2086
      podman run -d --name "$name" "$@" "$img" $cmd >/dev/null
    fi
  }

  start() {
    mkdir -p "$D"
    ensure azauto-pg "$PG_IMG" "" -p 127.0.0.1:5432:5432 -e POSTGRES_PASSWORD=1 \
      -v azauto-pgdata:/var/lib/postgresql/data
    ensure azauto-redis "$RD_IMG" "redis-server --appendonly yes" -p 127.0.0.1:6379:6379 \
      -v azauto-redisdata:/data
    for _ in $(seq 1 60); do
      podman exec azauto-pg pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1 && break
      sleep 1
    done
    for db in azauto_dev azauto_test; do
      podman exec azauto-pg psql -U postgres -tAc "select 1 from pg_database where datname='$db'" | grep -q 1 || \
        podman exec azauto-pg createdb -U postgres "$db"
      podman exec azauto-pg psql -U postgres -d "$db" -qc 'CREATE EXTENSION IF NOT EXISTS pg_trgm'
    done
    status
  }
  stop() { podman stop azauto-pg azauto-redis 2>/dev/null || true; }
  status() {
    for c in azauto-pg azauto-redis; do
      echo "$c: $(podman inspect -f '{{.State.Status}}' "$c" 2>/dev/null || echo yo\'q)"
    done
    podman exec azauto-pg pg_isready -U postgres 2>&1 || true
    echo "redis: $(podman exec azauto-redis redis-cli ping 2>&1 || true)"
  }
  case "${1:-start}" in
    start) start ;; stop) stop ;; status) status ;;
    *) echo "start | stop | status"; exit 1 ;;
  esac
  exit 0
fi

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
    # -X: ~/.psqlrc o'qilmaydi. `| grep -q` ishlatilmaydi: psqlrc ko'p qatorli chiqish bersa,
    # grep erta yopilib psql SIGPIPE oladi va pipefail tufayli skript Redis'gacha yetmay to'xtaydi.
    [ "$(PGPASSWORD=1 "$PGB/psql" -X -h localhost -U postgres -tAc "select 1 from pg_database where datname='$db'")" = 1 ] || \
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
