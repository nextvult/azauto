# syntax=docker/dockerfile:1.7
# azauto — bitta image: API, worker va tg-worker (buyruq bilan tanlanadi) + alohida `web` (nginx + dist).
# Build konteksti — REPO ILDIZI:
#   docker build -f deploy/Dockerfile --target app -t azauto-app .
#   docker build -f deploy/Dockerfile --target web -t azauto-web --build-arg VITE_APP_NAME="Mijoz" .
# Odatda `deploy/docker-compose.yml` o'zi quradi.

ARG NODE_IMAGE=node:24-bookworm-slim

# ---------------------------------------------------------------- deps
FROM ${NODE_IMAGE} AS deps
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable
WORKDIR /app
COPY . .
# `postinstall` (prisma generate) DATABASE_URL ni kutadi; build vaqtida bazaga ulanmaydi.
# devDependencies kerak (tsx — runtime'da, vite/tsc — build'da), shuning uchun NODE_ENV o'rnatilmaydi.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm install --frozen-lockfile \
 # Prisma schema-engine'ni image ichida oldindan yuklab olish (runtime'da internet kerak bo'lmasin).
 && cd apps/api && DATABASE_URL=postgresql://build:build@localhost:5432/build ./node_modules/.bin/prisma --version

# ---------------------------------------------------------------- web build
FROM deps AS web-build
# PWA nomi va ikonkasi build vaqtida qotadi (apps/web/.env.example).
ARG VITE_APP_NAME=CRM
ARG VITE_APP_LOGO=/brand/logo.png
ARG VITE_PWA_ICONS_DIR=icons
ARG VITE_PUSH_ENABLED=false
ARG VITE_REQUEST_TIMEOUT_MS=15000
ENV VITE_APP_NAME=${VITE_APP_NAME} \
    VITE_APP_LOGO=${VITE_APP_LOGO} \
    VITE_PWA_ICONS_DIR=${VITE_PWA_ICONS_DIR} \
    VITE_PUSH_ENABLED=${VITE_PUSH_ENABLED} \
    VITE_REQUEST_TIMEOUT_MS=${VITE_REQUEST_TIMEOUT_MS}
RUN pnpm --filter @azauto/web build

# ---------------------------------------------------------------- web (nginx: dist + proxy)
FROM nginx:1.28-alpine AS web
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
COPY deploy/nginx/snippets/ /etc/nginx/snippets/
# `${DOMAIN}` ni nginx rasmiy image'i envsubst bilan to'ldiradi (faqat aniqlangan o'zgaruvchilar).
COPY deploy/nginx/azauto.conf.template /etc/nginx/templates/azauto.conf.template
# Standart default.conf kerak emas.
RUN rm -f /etc/nginx/conf.d/default.conf

# ---------------------------------------------------------------- app (API / worker / tg-worker)
FROM ${NODE_IMAGE} AS app
ENV NODE_ENV=production \
    PORT=3000 \
    # PDF (4.13.3, 7.10.3): Debian Chromium; Playwright o'zi brauzer yuklamaydi.
    PDF_CHROMIUM_PATH=/usr/bin/chromium \
    # Zaxira: server asosiy versiyasi (PostgreSQL 17) bilan bir xil pg_dump/pg_restore.
    BACKUP_PG_BIN_DIR=/usr/lib/postgresql/17/bin
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client-17 chromium fonts-liberation fonts-noto-core \
 && apt-get purge -y --auto-remove curl gnupg \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=deps --chown=node:node /app /app
# Yoziladigan joylar (compose'da volume): fayllar va zaxira.
RUN mkdir -p /data/files /backups /home/node/.cache && chown -R node:node /data /backups /home/node
USER node
WORKDIR /app/apps/api
EXPOSE 3000
# GET /api/v1/health (0.9): faqat shu jarayonning DB va Redis'i. Worker'lar uchun compose o'chiradi.
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# Standart: API. Worker: `node scripts/worker.mjs`; tg-worker: `node --import tsx src/tg-worker.ts`.
CMD ["node", "--import", "tsx", "src/main.ts"]
