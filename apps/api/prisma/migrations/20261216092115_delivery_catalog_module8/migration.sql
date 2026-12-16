-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('ON_ROUTE', 'DELIVERED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CloseVia" AS ENUM ('BOT', 'CRM');

-- CreateEnum
CREATE TYPE "MasterWorkKind" AS ENUM ('LISTED', 'FREE');

-- CreateEnum
CREATE TYPE "MasterWorkStatus" AS ENUM ('APPROVED', 'PENDING');

-- CreateEnum
CREATE TYPE "CatalogCodeKind" AS ENUM ('STANDARD', 'BRAND', 'OE');

-- CreateEnum
CREATE TYPE "OeTargetKind" AS ENUM ('STANDARD', 'BRAND');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "ShopAccountKind" AS ENUM ('RETAIL', 'WHOLESALE');

-- CreateEnum
CREATE TYPE "ShopOrderStatus" AS ENUM ('NEW', 'CONFIRMED', 'READY', 'SHIPPED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "DeliveryZone" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "priceUzs" DECIMAL(14,2) NOT NULL,
    "position" INTEGER NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "DeliveryZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "orderId" UUID NOT NULL,
    "orderLabel" TEXT NOT NULL,
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "courierId" UUID NOT NULL,
    "zoneId" UUID NOT NULL,
    "zoneName" TEXT NOT NULL,
    "zonePriceUzs" DECIMAL(14,2) NOT NULL,
    "phone" TEXT NOT NULL,
    "addressText" TEXT,
    "lat" DECIMAL(9,6),
    "lng" DECIMAL(9,6),
    "note" TEXT,
    "itemsSnapshot" JSONB NOT NULL,
    "cashToCollectUzs" DECIMAL(14,2) NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'ON_ROUTE',
    "cashCollectedUzs" DECIMAL(14,2),
    "returnReasonCode" TEXT,
    "returnReasonText" TEXT,
    "feeUzs" DECIMAL(14,2),
    "returnPercentUsed" INTEGER,
    "notifyClient" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ,
    "closedById" UUID,
    "closedVia" "CloseVia",
    "cancelledAt" TIMESTAMPTZ,
    "cancelledById" UUID,
    "cancelReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierCashHandover" (
    "id" UUID NOT NULL,
    "courierId" UUID NOT NULL,
    "amountUzs" DECIMAL(14,2) NOT NULL,
    "receivedById" UUID NOT NULL,
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,

    CONSTRAINT "CourierCashHandover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MasterService" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "priceUzs" DECIMAL(14,2) NOT NULL,
    "position" INTEGER NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MasterService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MasterWork" (
    "id" UUID NOT NULL,
    "masterId" UUID NOT NULL,
    "kind" "MasterWorkKind" NOT NULL,
    "serviceId" UUID,
    "title" TEXT NOT NULL,
    "amountUzs" DECIMAL(14,2) NOT NULL,
    "workedAt" TIMESTAMPTZ NOT NULL,
    "status" "MasterWorkStatus" NOT NULL,
    "createdById" UUID NOT NULL,
    "createdVia" "CloseVia" NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMPTZ,
    "sourceKey" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,

    CONSTRAINT "MasterWork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogCodeType" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pattern" TEXT,
    "optionalPrefix" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CatalogCodeType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogVehicleName" (
    "original" TEXT NOT NULL,
    "latin" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "translatedAt" TIMESTAMPTZ,

    CONSTRAINT "CatalogVehicleName_pkey" PRIMARY KEY ("original")
);

-- CreateTable
CREATE TABLE "CatalogFactoryRow" (
    "id" UUID NOT NULL,
    "rowHash" TEXT NOT NULL,
    "vehicleOriginal" TEXT NOT NULL,
    "vehicleLatin" TEXT,
    "positionCode" TEXT,
    "searchText" TEXT NOT NULL DEFAULT '',
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "importJobId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CatalogFactoryRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogCard" (
    "id" UUID NOT NULL,
    "positionCode" TEXT,
    "note" TEXT,
    "vehicles" TEXT[],
    "basedOnFactoryRowId" UUID,
    "searchText" TEXT NOT NULL DEFAULT '',
    "createdById" UUID NOT NULL,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CatalogCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogCode" (
    "id" UUID NOT NULL,
    "factoryRowId" UUID,
    "cardId" UUID,
    "kind" "CatalogCodeKind" NOT NULL,
    "typeKey" TEXT,
    "brand" TEXT,
    "value" TEXT NOT NULL,
    "norm" TEXT NOT NULL,
    "digits" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CatalogCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogImage" (
    "id" UUID NOT NULL,
    "cardId" UUID,
    "factoryRowId" UUID,
    "fileId" UUID NOT NULL,
    "thumbFileId" UUID NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogOeLink" (
    "id" UUID NOT NULL,
    "oeValue" TEXT NOT NULL,
    "oeNorm" TEXT NOT NULL,
    "targetKind" "OeTargetKind" NOT NULL,
    "targetTypeKey" TEXT,
    "targetBrand" TEXT,
    "targetValue" TEXT NOT NULL,
    "targetNorm" TEXT NOT NULL,
    "vehicleNote" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogOeLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogImportJob" (
    "id" UUID NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'QUEUED',
    "mode" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL DEFAULT '',
    "total" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ,

    CONSTRAINT "CatalogImportJob_pkey" PRIMARY KEY ("id")
);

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
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ShopOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeliveryZone_isDeleted_position_idx" ON "DeliveryZone"("isDeleted", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_code_key" ON "Delivery"("code");

-- CreateIndex
CREATE INDEX "Delivery_courierId_status_closedAt_idx" ON "Delivery"("courierId", "status", "closedAt");

-- CreateIndex
CREATE INDEX "Delivery_segment_status_createdAt_idx" ON "Delivery"("segment", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Delivery_segment_status_closedAt_idx" ON "Delivery"("segment", "status", "closedAt" DESC);

-- CreateIndex
CREATE INDEX "Delivery_orderId_idx" ON "Delivery"("orderId");

-- CreateIndex
CREATE INDEX "Delivery_clientId_idx" ON "Delivery"("clientId");

-- CreateIndex
CREATE INDEX "CourierCashHandover_courierId_deletedAt_receivedAt_idx" ON "CourierCashHandover"("courierId", "deletedAt", "receivedAt" DESC);

-- CreateIndex
CREATE INDEX "MasterService_isDeleted_position_idx" ON "MasterService"("isDeleted", "position");

-- CreateIndex
CREATE INDEX "MasterWork_masterId_workedAt_idx" ON "MasterWork"("masterId", "workedAt" DESC);

-- CreateIndex
CREATE INDEX "MasterWork_status_workedAt_idx" ON "MasterWork"("status", "workedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MasterWork_masterId_sourceKey_key" ON "MasterWork"("masterId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogCodeType_key_key" ON "CatalogCodeType"("key");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogFactoryRow_rowHash_key" ON "CatalogFactoryRow"("rowHash");

-- CreateIndex
CREATE INDEX "CatalogFactoryRow_isDeleted_idx" ON "CatalogFactoryRow"("isDeleted");

-- CreateIndex
CREATE INDEX "CatalogFactoryRow_vehicleOriginal_idx" ON "CatalogFactoryRow"("vehicleOriginal");

-- CreateIndex
CREATE INDEX "CatalogCard_deletedAt_updatedAt_idx" ON "CatalogCard"("deletedAt", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "CatalogCard_basedOnFactoryRowId_idx" ON "CatalogCard"("basedOnFactoryRowId");

-- CreateIndex
CREATE INDEX "CatalogCode_norm_idx" ON "CatalogCode"("norm");

-- CreateIndex
CREATE INDEX "CatalogCode_typeKey_norm_idx" ON "CatalogCode"("typeKey", "norm");

-- CreateIndex
CREATE INDEX "CatalogCode_digits_idx" ON "CatalogCode"("digits");

-- CreateIndex
CREATE INDEX "CatalogCode_cardId_idx" ON "CatalogCode"("cardId");

-- CreateIndex
CREATE INDEX "CatalogCode_factoryRowId_idx" ON "CatalogCode"("factoryRowId");

-- CreateIndex
CREATE INDEX "CatalogImage_cardId_position_idx" ON "CatalogImage"("cardId", "position");

-- CreateIndex
CREATE INDEX "CatalogImage_factoryRowId_idx" ON "CatalogImage"("factoryRowId");

-- CreateIndex
CREATE INDEX "CatalogImage_createdAt_idx" ON "CatalogImage"("createdAt");

-- CreateIndex
CREATE INDEX "CatalogOeLink_oeNorm_idx" ON "CatalogOeLink"("oeNorm");

-- CreateIndex
CREATE INDEX "CatalogOeLink_targetNorm_idx" ON "CatalogOeLink"("targetNorm");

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
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "DeliveryZone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierCashHandover" ADD CONSTRAINT "CourierCashHandover_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasterWork" ADD CONSTRAINT "MasterWork_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasterWork" ADD CONSTRAINT "MasterWork_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "MasterService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogCard" ADD CONSTRAINT "CatalogCard_basedOnFactoryRowId_fkey" FOREIGN KEY ("basedOnFactoryRowId") REFERENCES "CatalogFactoryRow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogCode" ADD CONSTRAINT "CatalogCode_factoryRowId_fkey" FOREIGN KEY ("factoryRowId") REFERENCES "CatalogFactoryRow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogCode" ADD CONSTRAINT "CatalogCode_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "CatalogCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogImage" ADD CONSTRAINT "CatalogImage_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "CatalogCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogImage" ADD CONSTRAINT "CatalogImage_factoryRowId_fkey" FOREIGN KEY ("factoryRowId") REFERENCES "CatalogFactoryRow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopSession" ADD CONSTRAINT "ShopSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCart" ADD CONSTRAINT "ShopCart_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ShopAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Qo'lda (8.15, 8.9.13): qisman noyob indekslar, CHECK cheklovlari va trigram indekslar.
-- Prisma ularni diff qilmaydi; kod xato qilsa ham pul manfiy yoki ikki marta yozilmasin.

-- Bir buyurtmada bir vaqtda faqat bitta `ON_ROUTE` (8.4.1).
CREATE UNIQUE INDEX "Delivery_orderId_on_route_key" ON "Delivery" ("orderId") WHERE status = 'ON_ROUTE';
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_money_check"
  CHECK ("cashToCollectUzs" >= 0 AND "zonePriceUzs" >= 0
         AND ("cashCollectedUzs" IS NULL OR "cashCollectedUzs" >= 0)
         AND ("feeUzs" IS NULL OR "feeUzs" >= 0)
         AND ("returnPercentUsed" IS NULL OR "returnPercentUsed" BETWEEN 0 AND 100));
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_delivered_cash_check"
  CHECK (status <> 'DELIVERED' OR "cashCollectedUzs" IS NOT NULL);
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_closed_check"
  CHECK (status IN ('ON_ROUTE', 'CANCELLED') OR ("closedAt" IS NOT NULL AND "feeUzs" IS NOT NULL));
CREATE INDEX "Delivery_code_upper_idx" ON "Delivery" (upper(code));
ALTER TABLE "DeliveryZone" ADD CONSTRAINT "DeliveryZone_price_check" CHECK ("priceUzs" >= 0);
ALTER TABLE "CourierCashHandover" ADD CONSTRAINT "CourierCashHandover_amount_check" CHECK ("amountUzs" > 0);
ALTER TABLE "MasterService" ADD CONSTRAINT "MasterService_price_check" CHECK ("priceUzs" > 0);
ALTER TABLE "MasterWork" ADD CONSTRAINT "MasterWork_amount_check" CHECK ("amountUzs" > 0);

-- Kross-katalog (8.9.13).
CREATE UNIQUE INDEX "CatalogCodeType_primary_key" ON "CatalogCodeType" ("isPrimary") WHERE "isPrimary" AND "isActive";
CREATE INDEX "CatalogCode_norm_prefix_idx" ON "CatalogCode" (norm text_pattern_ops);
ALTER TABLE "CatalogCode" ADD CONSTRAINT "CatalogCode_owner_check"
  CHECK (("factoryRowId" IS NULL) <> ("cardId" IS NULL));
CREATE INDEX "CatalogFactoryRow_searchText_trgm_idx" ON "CatalogFactoryRow" USING GIN ("searchText" gin_trgm_ops);
CREATE INDEX "CatalogCard_searchText_trgm_idx" ON "CatalogCard" USING GIN ("searchText" gin_trgm_ops);
CREATE UNIQUE INDEX "CatalogCard_based_active_key" ON "CatalogCard" ("basedOnFactoryRowId") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "CatalogOeLink_pair_key" ON "CatalogOeLink"
  ("oeNorm", "targetKind", coalesce("targetTypeKey", ''), lower(coalesce("targetBrand", '')), "targetNorm");

-- Mobil do'kon.
CREATE UNIQUE INDEX "ShopAccount_login_key" ON "ShopAccount" (login) WHERE login IS NOT NULL;
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_money_check"
  CHECK ("totalUzs" >= 0 AND ("totalUsd" IS NULL OR "totalUsd" >= 0));
