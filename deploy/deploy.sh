#!/usr/bin/env bash
# azauto — yangilash skripti (Docker Compose). Mijoz serverida, `docker` guruhidagi foydalanuvchi nomidan:
#   /srv/azauto/app/deploy/deploy.sh [branch]
# Tartib: zaxira -> git pull -> docker compose build -> migratsiya (bir martalik konteyner) -> up -d -> health.
# Har qadam xato bersa skript to'xtaydi (set -euo pipefail); eski konteynerlar `up -d` gacha tegilmaydi.
#
# Muhit o'zgaruvchilari (ixtiyoriy):
#   SKIP_BACKUP=1   deploy oldidan zaxira olinmaydi (faqat birinchi deploy yoki zaxira yoqilmagan bo'lsa)
set -euo pipefail

BRANCH="${1:-main}"
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$DEPLOY_DIR/.." && pwd)"
cd "$DEPLOY_DIR"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'XATO: %s\n' "$*" >&2; exit 1; }
dc() { docker compose "$@"; }

[ "$(id -u)" != "0" ] || die "root bilan ishga tushirmang (docker guruhidagi oddiy foydalanuvchi)"
[ -f .env ] || die "deploy/.env yo'q (README, 3-qadam: cp env.production.example .env)"
! grep -q '^[A-Z_]*=<' .env || die "deploy/.env da to'ldirilmagan <...> qiymatlar bor"
command -v docker >/dev/null || die "docker topilmadi"
[ -d "$APP_DIR/.git" ] || die "$APP_DIR git repo emas"

PREV_COMMIT="$(git -C "$APP_DIR" rev-parse --short HEAD)"

# Shu xizmat hozir ishlayaptimi (birinchi deploy'da yo'q).
running() { [ -n "$(dc ps --status running -q "$1" 2>/dev/null)" ]; }

if [ "${SKIP_BACKUP:-0}" != "1" ] && running worker; then
  log "1/7 Deploy oldidan zaxira (PRE_DEPLOY)"
  # Hali eski image'da (yangi kod tortilmagan): zaxira eski sxemaga mos.
  dc exec -T worker node --import tsx src/cli/backup.ts run --kind=pre-deploy \
    || die "zaxira olinmadi. BACKUP_ENABLED ni tekshiring yoki SKIP_BACKUP=1 bilan qayta urining."
else
  log "1/7 Zaxira o'tkazib yuborildi (birinchi deploy yoki SKIP_BACKUP=1)"
fi

log "2/7 Kod yangilanmoqda ($BRANCH)"
if [ -n "$(git -C "$APP_DIR" status --porcelain --untracked-files=no)" ]; then
  die "repoda lokal o'zgarishlar bor (git status). Serverda kod qo'lda o'zgartirilmaydi."
fi
git -C "$APP_DIR" fetch --prune origin
git -C "$APP_DIR" checkout "$BRANCH"
git -C "$APP_DIR" pull --ff-only origin "$BRANCH"
NEW_COMMIT="$(git -C "$APP_DIR" rev-parse --short HEAD)"
echo "    $PREV_COMMIT -> $NEW_COMMIT"

log "3/7 Image'lar quriladi (docker compose build)"
dc build --pull

log "4/7 Postgres va Redis"
dc up -d --wait --wait-timeout 120 postgres redis

log "5/7 Bazani migratsiya qilish (prisma migrate deploy, bir martalik konteyner)"
dc run --rm --no-deps api ./node_modules/.bin/prisma migrate deploy

log "6/7 Xizmatlarni yangilash (up -d)"
dc up -d --remove-orphans --wait --wait-timeout 180
# api qayta yaratilganda IP o'zgarishi mumkin: nginx yangi manzilni oladi.
dc exec -T web nginx -s reload

log "7/7 Tekshiruv (/api/v1/health)"
dc exec -T api node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(async r=>{console.log(await r.text());process.exit(r.ok?0:1)}).catch(e=>{console.error(e);process.exit(1)})" \
  || { dc logs --tail 40 api >&2; die "health xato. Orqaga qaytarish: README 'Orqaga qaytarish' (oldingi commit: $PREV_COMMIT)."; }

docker image prune -f >/dev/null
log "Tayyor: $PREV_COMMIT -> $NEW_COMMIT"
