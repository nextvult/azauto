
-- CreateEnum
CREATE TYPE "ShopAccountKind" AS ENUM ('RETAIL', 'WHOLESALE');

-- CreateEnum
CREATE TYPE "ShopOrderStatus" AS ENUM ('NEW', 'CONFIRMED', 'READY', 'SHIPPED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ShopAccount" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "kind" "ShopAccountKind" NOT NULL,
    "login" TEXT,
    "passwordHash" TEXT,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "address" TEXT,
    "lastLoginAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopSession" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "previousTokenHash" TEXT,
    "rotatedAt" TIMESTAMPTZ,
    "userAgent" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "revokedAt" TIMESTAMPTZ,

    CONSTRAINT "ShopSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopCart" (
    "accountId" UUID NOT NULL,
    "items" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ShopCart_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "ShopBanner" (
    "id" UUID NOT NULL,
    "imageFileId" UUID NOT NULL,
    "title" TEXT,
    "query" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopBanner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOrder" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "accountId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "orderId" UUID NOT NULL,
    "status" "ShopOrderStatus" NOT NULL DEFAULT 'NEW',
    "isTest" BOOLEAN NOT NULL,
    "items" JSONB NOT NULL,
    "totalUzs" DECIMAL(14,2) NOT NULL,
    "totalUsd" DECIMAL(14,2),
    "rate" DECIMAL(14,4),
    "deliveryMethod" TEXT NOT NULL,
    "address" TEXT,
    "comment" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "leadIngestedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ShopOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopAccount_clientId_key" ON "ShopAccount"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopSession_refreshTokenHash_key" ON "ShopSession"("refreshTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "ShopSession_previousTokenHash_key" ON "ShopSession"("previousTokenHash");

-- CreateIndex
CREATE INDEX "ShopSession_accountId_revokedAt_idx" ON "ShopSession"("accountId", "revokedAt");

-- CreateIndex
CREATE INDEX "ShopSession_expiresAt_idx" ON "ShopSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOrder_number_key" ON "ShopOrder"("number");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOrder_orderId_key" ON "ShopOrder"("orderId");

-- CreateIndex
CREATE INDEX "ShopOrder_segment_status_createdAt_idx" ON "ShopOrder"("segment", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ShopOrder_accountId_createdAt_idx" ON "ShopOrder"("accountId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ShopOrder_clientId_idx" ON "ShopOrder"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOrder_accountId_idempotencyKey_key" ON "ShopOrder"("accountId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "ShopSession" ADD CONSTRAINT "ShopSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCart" ADD CONSTRAINT "ShopCart_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Qo'lda (8.8): qisman noyob indeks va CHECK cheklovi.
-- Prisma ularni diff qilmaydi; kod xato qilsa ham pul manfiy yoki login ikki marta yozilmasin.
CREATE UNIQUE INDEX "ShopAccount_login_key" ON "ShopAccount" (login) WHERE login IS NOT NULL;
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_money_check"
  CHECK ("totalUzs" >= 0 AND ("totalUsd" IS NULL OR "totalUsd" >= 0));
