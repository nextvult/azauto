# azauto — yangi mijoz serveriga o'rnatish (Docker, Ubuntu 24.04 LTS, bitta VPS)

Har mijozga **alohida server va alohida baza** (single-tenant). TZ A.8: production = Docker image, `.env` mijozga xos.
Quyidagi tartib bir marta bajariladi, keyingi yangilashlar `deploy/deploy.sh` bilan. Namunadagi `crm.MIJOZ.uz` o'rniga mijoz domenini yozing.

| Fayl                                   | Nima                                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| `Dockerfile`                           | bitta image: API, worker, tg-worker (`app`) va nginx + web dist (`web`); `HEALTHCHECK`  |
| `docker-compose.yml`                   | postgres 17, redis, api, worker, tg-worker (profil), web (nginx); volume'lar, limitlar  |
| `env.production.example`               | `deploy/.env` namunasi (sirlar yo'q, izohlar bor)                                       |
| `nginx/azauto.conf.template`, `nginx/snippets/` | bitta domen: web + API + Socket.IO + webhook'lar (image ichiga kiradi)         |
| `postgres/init.sql`                    | bo'sh bazada `pg_trgm` ni yoqadi                                                        |
| `deploy.sh`                            | yangilash (zaxira, pull, build, migratsiya, up, health)                                 |
| `../.dockerignore`                     | build kontekstidan sir va keraksiz narsalarni chiqaradi                                 |

Konteynerlar: `postgres`, `redis` (tashqariga ochilmaydi), `api` (ichki 3000), `worker` (navbatlar, PDF, zaxira), `tg-worker`
(faqat `COMPOSE_PROFILES=telegram`), `web` (nginx, 80/443). Volume'lar: `pgdata`, `redisdata`, `files` (`FILES_DIR`), `backups` (`BACKUP_LOCAL_DIR`).

## 0. Server talablari

- Ubuntu 24.04 LTS, **kamida 2 vCPU, 4 GB RAM** (api 1 GB, worker 1,5 GB gacha Chromium bilan, postgres, redis, nginx), SSD 40 GB+.
- Domen A/AAAA yozuvi shu serverga qaragan bo'lsin (certbot uchun).
- Tashqariga faqat 22, 80, 443. Docker nashr etilgan portlarni `ufw` dan **chetlab o'tadi**, shuning uchun compose'da faqat `web` 80/443 ni nashr etadi; postgres, redis va api nashr etilmaydi (README ni o'zgartirganda shuni saqlang).
- SSH: kalit bilan kirish, `PermitRootLogin no`.

## 1. Docker, foydalanuvchi, papkalar

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install git openssl certbot docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable

# Deploy foydalanuvchisi (docker guruhida; root emas). Docker guruhi root bilan teng: kalitni himoyalang.
sudo useradd --create-home --shell /bin/bash --groups docker azauto
sudo install -d -o azauto -g azauto -m 755 /srv/azauto
sudo install -d -o root -g root -m 755 /var/www/certbot
```

`docker compose version` v2 chiqishi kerak. Keyin `sudo -iu azauto` bilan ishlang.

## 2. Kod

Private repo uchun serverga **faqat o'qish** huquqli deploy key:

```bash
sudo -iu azauto
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N '' -C "azauto@$(hostname)"
cat ~/.ssh/id_ed25519.pub      # repo Settings -> Deploy keys ga (read-only) qo'shing
git clone git@github.com:<TASHKILOT>/azauto.git /srv/azauto/app
cd /srv/azauto/app && git checkout main
```

## 3. `.env`

```bash
cd /srv/azauto/app/deploy
cp env.production.example .env && chmod 600 .env
nano .env
```

Fayl `env.production.example` da to'liq izohlangan. Majburiylari:

| Kalit                                          | Qanday to'ldiriladi                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `DOMAIN`                                       | `crm.MIJOZ.uz`                                                                                          |
| `POSTGRES_PASSWORD`                            | `openssl rand -hex 24`. Birinchi `up` dan keyin o'zgartirib bo'lmaydi (pgdata ichida)                   |
| `JWT_ACCESS_SECRET`                            | `openssl rand -base64 48 \| tr '+/' '-_' \| tr -d '=\n'` (>= 32 bayt)                                   |
| `FILE_URL_SECRET`                              | xuddi shunday, **boshqa** qiymat                                                                        |
| `ENCRYPTION_KEY`                               | `openssl rand -base64 32`. **Seyfda nusxa saqlang**: yo'qolsa bazadagi shifrlangan sirlar ochilmaydi    |
| `COOKIE_SECURE=true`                           | HTTPS uchun                                                                                             |
| `VITE_APP_NAME`, `VITE_APP_LOGO`, `VITE_PWA_ICONS_DIR`, `VITE_PUSH_ENABLED` | PWA nomi/ikonkasi **build vaqtida** qotadi (o'zgarsa `docker compose build web`) |
| `BACKUP_ENABLED=true`                          | production'da doim; tashqi joy uchun `BACKUP_ENCRYPTION_PASSPHRASE` va `BACKUP_S3_*`                    |
| `VAPID_*` (ixtiyoriy)                          | uchalasi birga yoki hech biri. Yo'q bo'lsa Web Push o'chiq                                              |

Quyidagilarni compose o'zi qo'yadi (`.env` da kerak emas): `NODE_ENV`, `PORT`, `DATABASE_URL`, `REDIS_URL`, `FILES_DIR`,
`BACKUP_LOCAL_DIR`, `PDF_CHROMIUM_PATH`, `BACKUP_PG_BIN_DIR`, `TRUST_PROXY=1` (nginx — bitta hop), `WEB_ORIGIN` va `PUBLIC_BASE_URL` (`https://DOMAIN`).
Production'da `TRUST_PROXY=true` kod tomonidan rad etiladi, shuning uchun `1` qo'yilgan.

Qoidalar: qiymat atrofida qo'shtirnoq yo'q, qatordan keyin izoh yo'q, `$` yo'q (compose interpolatsiya qiladi). Tekshiruv:

```bash
grep -n '<' .env            # hech narsa chiqmasin
docker compose config -q    # xato bo'lmasin
```

Mijoz logotipi va ikonkalari `apps/web/public/` da (repo ichida): kod nusxalash bo'limiga qarang.

## 4. HTTPS sertifikati (certbot, host'da)

nginx konteyneri sertifikatsiz ishga tushmaydi, shuning uchun avval sertifikat olinadi (80-port bo'sh bo'lishi kerak):

```bash
sudo certbot certonly --standalone -d crm.MIJOZ.uz --agree-tos -m admin@MIJOZ.uz --no-eff-email
```

Sertifikatlar `/etc/letsencrypt` da; `web` konteyneri uni read-only ulaydi. Yangilash 8-bo'limda (webroot'ga o'tkaziladi).

## 5. Birinchi ishga tushirish

```bash
cd /srv/azauto/app/deploy
docker compose build                                   # app va web image'lari (bir necha daqiqa)
docker compose up -d --wait postgres redis             # baza va navbat
docker compose run --rm --no-deps api ./node_modules/.bin/prisma migrate deploy
docker compose run --rm --no-deps api node --import tsx src/cli/create-admin.ts --login admin --name "Administrator"
docker compose up -d --wait                            # api, worker, web
```

`create-admin` parolni terminalda yashirin so'raydi (2 marta), shuning uchun `-T` yo'q. Telegram (MTProto) kerak bo'lsa
`.env` ga `COMPOSE_PROFILES=telegram` qo'shib `docker compose up -d` ni qayta bajaring.

VAPID (Web Push) kerak bo'lsa: `docker compose run --rm --no-deps api node --import tsx src/cli/vapid-generate.ts`, chiqishni `.env` ga
ko'chiring, `VITE_PUSH_ENABLED=true`, so'ng `docker compose build web && docker compose up -d`. Kalitlarni keyin almashtirmang
(eski push obunalar ishlamay qoladi).

## 6. Tekshirish

```bash
docker compose ps                                       # hammasi running/healthy
curl -fsS https://crm.MIJOZ.uz/api/v1/health            # {"status":"ok","db":"ok","redis":"ok"}
curl -sI https://crm.MIJOZ.uz/ | head -n 15             # 200, Cache-Control: no-cache, X-Frame-Options: DENY
curl -sI https://crm.MIJOZ.uz/sw.js | grep -i cache-control      # no-cache
curl -sI https://crm.MIJOZ.uz/f/test | grep -i content-security  # frame-ancestors *
```

Brauzerda: sayt ochiladi, admin bilan kirish ishlaydi, F5 da SPA yo'llari ochiladi, chatda real vaqt (Socket.IO) ishlaydi.
CRM'da Tizim holati: worker, zaxira va tashqi servislar «ok». PDF (prays-list) yuklab ko'ring: Chromium image ichida (Debian `chromium`).
Zaxirani qo'lda sinang: `docker compose exec worker node --import tsx src/cli/backup.ts run`.

Mijoz IP'si loglarda to'g'ri chiqishi kerak: `docker compose logs web | tail`. IPv6 orqali kelganda Docker'ning userland-proxy'si IP'ni
yashirishi mumkin; kerak bo'lsa `/etc/docker/daemon.json` ga `{"ipv6": true, "ip6tables": true}` qo'shing yoki IPv6 yozuvini (AAAA) olib tashlang.

## 7. nginx konfigi

`nginx/azauto.conf.template` image ichida `/etc/nginx/templates/` ga tushadi, `${DOMAIN}` env'dan to'ldiriladi. Asosiy qarorlar:

- **Bitta domen**: `/` — web `dist` (SPA fallback), `/api/` va `/socket.io/` — `api:3000`. Shuning uchun refresh cookie (`SameSite=Strict`, `Path=/api/v1/auth`) ishlaydi.
- Kesh: `index.html` va `sw.js` — `no-cache`; `/assets/*` — 1 yil `immutable` (yo'q fayl uchun 404, SPA emas); `*.map` — 404; `/f/*` — `form.html` (ochiq forma, iframe ruxsat).
- Real IP: `X-Forwarded-For` ni nginx `$remote_addr` bilan **almashtiradi**; `TRUST_PROXY=1` bilan mos.
- Yuklash hajmi: `/api/` 110 MB (`files.maxUploadBytes` <= 100 MB), `/api/v1/data/imports` va APK yuklash 520 MB, `/api/hooks/` 100 MB (telefoniya yozuvi <= 80 MB, JSON webhook <= 5 MB), qolgani 2 MB. Katta yo'llarda `proxy_request_buffering off`.
- `/api/hooks/*` uchun access log o'chiq (yo'lda maxfiy qism bo'lishi mumkin), qolganlari query'siz yoziladi (`?t=` tushmasin). Loglar `docker compose logs web`.
- Sarlavhalar: statik joylarda `azauto-security.conf` + `azauto-app-frame.conf` (clickjacking); API javoblarida helmet qo'yadi, nginx takrorlamaydi.
- API konteyneri qayta yaratilganda nginx eski IP'ni ushlab qolishi mumkin; `deploy.sh` har safar `nginx -s reload` qiladi. Qo'lda: `docker compose exec web nginx -s reload`.

## 8. Sertifikatni avtomatik yangilash

Birinchi sertifikat `standalone` bilan olindi (80-port band bo'lsa yangilanish ishlamaydi). Endi `webroot` usuliga o'tkazamiz
(nginx `/.well-known/acme-challenge/` ni `/var/www/certbot` dan beradi) va yangilangach nginx qayta yuklanadi:

```bash
sudo certbot certonly --webroot -w /var/www/certbot -d crm.MIJOZ.uz --force-renewal \
  --deploy-hook "docker compose -f /srv/azauto/app/deploy/docker-compose.yml exec -T web nginx -s reload"
sudo certbot renew --dry-run
```

`certbot.timer` (apt o'rnatadi) kuniga ikki marta tekshiradi. Dry-run muvaffaqiyatli bo'lishi shart.

## 9. Yangilash

```bash
sudo -iu azauto
/srv/azauto/app/deploy/deploy.sh            # main; mijoz branch'i bo'lsa: deploy.sh mijoz-nomi
```

Tartib: (1) `PRE_DEPLOY` zaxira (ishlayotgan worker ichida), (2) `git pull --ff-only`, (3) `docker compose build --pull`,
(4) postgres + redis, (5) `prisma migrate deploy` (bir martalik konteyner), (6) `up -d --wait` va `nginx -s reload`, (7) `/api/v1/health`.
Xato bo'lsa skript to'xtaydi; 6-qadamgacha eski konteynerlar tegilmaydi. Birinchi deploy'da zaxira yo'q: skript o'zi o'tkazib yuboradi, yoki `SKIP_BACKUP=1`.

Migratsiya (5) va yangi konteynerlar (6) orasida qisqa vaqt eski kod yangi sxema bilan ishlaydi, shuning uchun migratsiyalar orqaga mos
(faqat qo'shish) bo'lishi kerak. Sxemani buzadigan o'zgarishdan oldin `docker compose stop api worker` bilan to'xtatib bajaring.

**Orqaga qaytarish:** `git checkout <PREV>` (deploy.sh oxirida chiqqan commit), `docker compose build && docker compose up -d`. Migratsiya
orqaga qaytmaydi: sxema o'zgargan bo'lsa bazani deploy oldidagi (`PRE_DEPLOY`) zaxiradan tiklang (10-bo'lim).

## 10. Zaxira va tiklash

Zaxira worker ichida avtomatik (`BACKUP_INTERVAL_MINUTES`, standart 60): mahalliy nusxalar `backups` volume'ida (`BACKUP_LOCAL_KEEP` ta),
tashqi S3'ga shifrlangan (`BACKUP_ENCRYPTION_PASSPHRASE`, `BACKUP_REMOTE_KEEP_DAYS`). Mahalliy zaxira server o'lsa birga yo'qoladi:
kamida bitta tashqi joy sozlang, parolni seyfda saqlang.

```bash
cd /srv/azauto/app/deploy
B="docker compose exec worker node --import tsx src/cli/backup.ts"
$B list                  # mahalliy va tashqi nusxalar
$B run                   # qo'lda zaxira
$B verify                # oxirgi dumpni vaqtinchalik bazaga tiklab tekshiradi (oyda 1 marta!)
```

Tiklash faqat serverda (TZ 7.8.6). Mavjud baza o'chirilmaydi, `..._old_<vaqt>` nomi bilan qoladi:

```bash
docker compose stop api worker tg-worker web
R="docker compose run --rm --no-deps worker node --import tsx src/cli/backup.ts"
$R restore <ref> --dry-run                                  # avval sinov
$R restore <ref>
docker compose run --rm --no-deps api ./node_modules/.bin/prisma migrate deploy    # kod yangiroq bo'lsa
docker compose up -d --wait
docker compose exec worker node --import tsx src/cli/analytics-rebuild.ts
```

Fayllar (rasm, hujjat): `$R restore-files --to /data/files-restore` (mavjudni ustiga yozmaydi). `ENCRYPTION_KEY` zaxirada yo'q (`.env` da):
yangi serverga tiklaganda **eski kalitni** o'sha qiymatda qo'ying. Volume'ni serverdan tashqariga olish:
`docker run --rm -v azauto_backups:/b -v "$PWD":/o alpine tar czf /o/backups.tgz -C /b .`

## 11. Loglar va kuzatuv

```bash
docker compose logs -f api            # JSON (pino) loglar
docker compose logs --tail 200 worker
docker compose logs -f web            # nginx access/error
docker compose ps
docker stats --no-stream
```

- Loglar `json-file` (har xizmat 5 x 20 MB), disk to'lmaydi.
- Xotira (`mem_limit`): api 1 GB, worker 1,5 GB (heap `WORKER_MAX_OLD_SPACE_MB`=384 MB + Chromium + pg_dump), tg-worker 512 MB. Heap'ni oshirsangiz `docker-compose.yml` dagi worker `mem_limit` ni ham oshiring (heap + ~1 GB). Chegaradan oshgan konteyner o'zi qayta ishga tushadi (`restart: unless-stopped`).
- `https://crm.MIJOZ.uz/api/v1/health` ni tashqi kuzatuvga ulang (503 — baza yoki Redis ishlamayapti).
- Server qayta yuklansa konteynerlar o'zi ko'tariladi (`docker` xizmati yoqilgan, `restart: unless-stopped`).
- Xavfsizlik yangilanishlari: `sudo apt -y install unattended-upgrades`. Image'lar `deploy.sh` da `--pull` bilan yangilanadi.

## 12. Yangi mijoz uchun nusxalash

Kompaniyaga xos narsa (nom, brendlar, bosqichlar, stavkalar) kodda yo'q, hammasi CRM Sozlamalarida. Yangi mijoz = yangi server:

1. Yangi VPS (0-qadam), domen, 1-6 qadamlar. **Hamma sirni qaytadan yarating** (`JWT_ACCESS_SECRET`, `FILE_URL_SECRET`, `ENCRYPTION_KEY`, VAPID, `POSTGRES_PASSWORD`, zaxira paroli). Mijozlar o'rtasida sir bo'lishilmaydi.
2. Mijozga xos faqat `deploy/.env` (`VITE_APP_NAME` va h.k.) hamda logotip va ikonkalar (`apps/web/public/`). Ikonka/logotip o'zgarishi repo ichida bo'lgani uchun `deploy.sh` (`git status` toza bo'lishi shart) bilan to'qnashmasligi uchun mijoz branch'ida (`mijoz-nomi`) commit qilinadi; `main` dan vaqti-vaqti bilan `merge`, yangilash: `deploy.sh mijoz-nomi`.
3. `prisma migrate deploy` yangi bo'sh bazani tayyorlaydi, `create-admin` birinchi admin. Qolgani (kompaniya nomi, bosqichlar, filiallar, integratsiyalar) Sozlamalarda.
4. Tashqi integratsiyalar (Telegram, Instagram, SMS, telefoniya, to'lov) eng oxirida; `INTEGRATIONS_MODE=off` bilan boshlab, sinagach `live`.
5. 6-bo'lim tekshiruvi, `backup run` va `backup verify` birinchi kuni bajariladi.

## Eslatmalar (kod bilan solishtirilgan)

- Majburiy env (kod): `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `ENCRYPTION_KEY`, `FILES_DIR`, `FILE_URL_SECRET`. VAPID endi ixtiyoriy (uchalasi birga yoki hech biri; qisman berilsa API ishga tushmaydi).
- Production'da kod rad etadi: `TRUST_PROXY=true`; `JWT_SHOP_SECRET` = `JWT_ACCESS_SECRET`; `STORAGE_DRIVER=s3` da `S3_*` to'liq emas; `BACKUP_S3_ENDPOINT` HTTPS bo'lmasa (localhost'dan boshqa).
- Chromium: Debian `chromium` (`PDF_CHROMIUM_PATH=/usr/bin/chromium`), `apps/api/src/lib/pdf.ts` uni `--no-sandbox` bilan ishga tushiradi (konteyner non-root). Playwright brauzer yuklamaydi.
- `pg_dump`/`pg_restore`: image'da `postgresql-client-17` (PGDG), `BACKUP_PG_BIN_DIR=/usr/lib/postgresql/17/bin`.
- API/worker TypeScript'ni `tsx` bilan to'g'ridan-to'g'ri ishga tushiradi (`package.json: start`), shuning uchun image'da devDependencies qoladi.
