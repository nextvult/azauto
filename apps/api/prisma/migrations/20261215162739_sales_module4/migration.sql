-- 4-modul (Sotuv): tovar, qoldiq, kurs, buyurtma, to'lov, hisob, chek, taklif, prays, qo'shib sotish (4.22).
-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('UZS', 'USD');

-- CreateEnum
CREATE TYPE "ProductSource" AS ENUM ('MANUAL', 'CSV', 'ONE_C');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('SALE', 'RESERVE', 'RELEASE', 'ADJUSTMENT', 'IMPORT', 'SYNC');

-- CreateEnum
CREATE TYPE "RateSource" AS ENUM ('ONE_C', 'MANUAL');

-- CreateEnum
CREATE TYPE "OrderKind" AS ENUM ('STANDARD', 'MANUAL', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('NEW', 'CONFIRMED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WholesaleStage" AS ENUM ('LIST_RECEIVED', 'PICKING', 'READY', 'SHIPPED', 'PAID');

-- CreateEnum
CREATE TYPE "PaymentSource" AS ENUM ('MANUAL', 'ONLINE', 'SETTLEMENT');

-- CreateEnum
CREATE TYPE "PaymentLineStatus" AS ENUM ('PLANNED', 'ACCEPTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('NEW', 'PENDING', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReceiptStatus" AS ENUM ('NEW', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "ReceiptMatch" AS ENUM ('MATCHED', 'MISMATCH', 'NO_ORDER');

-- CreateEnum
CREATE TYPE "MatchedBy" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "PriceListFormat" AS ENUM ('PDF', 'XLSX', 'CSV');

-- CreateEnum
CREATE TYPE "PriceListKind" AS ENUM ('GENERATED', 'UPLOADED');

-- CreateTable
CREATE TABLE "Brand" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductCategory" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefaultRetail" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultWholesale" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "catalogNumber" TEXT,
    "name" TEXT NOT NULL,
    "fullName" TEXT,
    "brandId" UUID,
    "categoryId" UUID,
    "quality" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'dona',
    "manufacturer" TEXT,
    "model" TEXT,
    "color" TEXT,
    "characteristics" TEXT,
    "description" TEXT,
    "imageUrl" TEXT,
    "retailPrice" DECIMAL(14,2),
    "retailSalePrice" DECIMAL(14,2),
    "wholesalePriceUsd" DECIMAL(14,2),
    "costPrice" DECIMAL(14,2),
    "costCurrency" "Currency" NOT NULL DEFAULT 'UZS',
    "stockTotal" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reservedTotal" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "source" "ProductSource" NOT NULL DEFAULT 'MANUAL',
    "externalId" TEXT,
    "searchText" TEXT NOT NULL DEFAULT '',
    "codeKey" TEXT NOT NULL DEFAULT '',
    "catalogNormalized" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "deletedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductPrice" (
    "productId" UUID NOT NULL,
    "priceTypeCode" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" "Currency" NOT NULL,

    CONSTRAINT "ProductPrice_pkey" PRIMARY KEY ("productId","priceTypeCode")
);

-- CreateTable
CREATE TABLE "ProductStock" (
    "productId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ProductStock_pkey" PRIMARY KEY ("productId","warehouseId")
);

-- CreateTable
CREATE TABLE "ProductFit" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "vehicleModelId" UUID,
    "rawName" TEXT NOT NULL,

    CONSTRAINT "ProductFit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "quantityDelta" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reservedDelta" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "orderId" UUID,
    "actorId" UUID,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" UUID NOT NULL,
    "rate" DECIMAL(14,4) NOT NULL,
    "source" "RateSource" NOT NULL,
    "effectiveAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "segment" "Segment" NOT NULL,
    "kind" "OrderKind" NOT NULL DEFAULT 'STANDARD',
    "status" "OrderStatus" NOT NULL DEFAULT 'NEW',
    "wholesaleStage" "WholesaleStage",
    "wholesaleStageChangedAt" TIMESTAMPTZ,
    "clientId" UUID NOT NULL,
    "clientHidden" BOOLEAN NOT NULL DEFAULT false,
    "dealId" UUID,
    "vehicleId" UUID,
    "sellerId" UUID,
    "createdById" UUID,
    "warehouseId" UUID,
    "rate" DECIMAL(14,4) NOT NULL,
    "rateSource" TEXT NOT NULL,
    "totalUzs" DECIMAL(14,2) NOT NULL,
    "paidUzs" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "acceptedUzs" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "itemsQuantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "itemsSummary" TEXT NOT NULL DEFAULT '',
    "note" TEXT,
    "quoteId" UUID,
    "idempotencyKey" TEXT,
    "requestHash" TEXT,
    "externalKey" TEXT,
    "externalNumber" TEXT,
    "externalSource" TEXT,
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "postSaleTaskId" UUID,
    "confirmedAt" TIMESTAMPTZ,
    "deliveredAt" TIMESTAMPTZ,
    "deliveredById" UUID,
    "cancelledAt" TIMESTAMPTZ,
    "cancelledById" UUID,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "productId" UUID NOT NULL,
    "productCode" TEXT NOT NULL,
    "catalogNumber" TEXT,
    "name" TEXT NOT NULL,
    "brandId" UUID,
    "brandName" TEXT,
    "categoryId" UUID,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPriceUzs" DECIMAL(14,2) NOT NULL,
    "listPriceUzs" DECIMAL(14,2) NOT NULL,
    "priceSource" TEXT NOT NULL,
    "priceOriginal" DECIMAL(14,2) NOT NULL,
    "priceCurrency" "Currency" NOT NULL,
    "lineTotalUzs" DECIMAL(14,2) NOT NULL,
    "unitCostUzs" DECIMAL(14,2),

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderPayment" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "methodName" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "amountUzs" DECIMAL(14,2) NOT NULL,
    "firmCode" TEXT,
    "source" "PaymentSource" NOT NULL,
    "status" "PaymentLineStatus" NOT NULL,
    "invoiceId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMPTZ,
    "voidedAt" TIMESTAMPTZ,

    CONSTRAINT "OrderPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quote" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "createdById" UUID NOT NULL,
    "rate" DECIMAL(14,4) NOT NULL,
    "totalUzs" DECIMAL(14,2) NOT NULL,
    "lastOrderId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteItem" (
    "id" UUID NOT NULL,
    "quoteId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "productId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "brandName" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPriceUzs" DECIMAL(14,2) NOT NULL,
    "lineTotalUzs" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "QuoteItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "groupId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "amountUzs" DECIMAL(14,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'NEW',
    "paymentUrl" TEXT NOT NULL,
    "providerTxId" TEXT,
    "cancelReason" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pendingAt" TIMESTAMPTZ,
    "paidAt" TIMESTAMPTZ,
    "cancelledAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReceipt" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "messageId" UUID,
    "fileId" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" "Currency" NOT NULL,
    "paidAt" TIMESTAMPTZ,
    "payerName" TEXT,
    "payeeName" TEXT,
    "cardLast4" TEXT,
    "service" TEXT,
    "isSuccessful" BOOLEAN NOT NULL,
    "raw" JSONB NOT NULL,
    "orderId" UUID,
    "matchStatus" "ReceiptMatch" NOT NULL,
    "matchedBy" "MatchedBy",
    "status" "ReceiptStatus" NOT NULL DEFAULT 'NEW',
    "confirmedById" UUID,
    "confirmedAt" TIMESTAMPTZ,
    "searchText" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceListFile" (
    "id" UUID NOT NULL,
    "kind" "PriceListKind" NOT NULL,
    "segment" "Segment" NOT NULL,
    "clientId" UUID,
    "format" "PriceListFormat" NOT NULL,
    "params" JSONB,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "itemCount" INTEGER,
    "fileId" UUID,
    "error" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ,

    CONSTRAINT "PriceListFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientExternalBalance" (
    "clientId" UUID NOT NULL,
    "balanceUzs" DECIMAL(14,2) NOT NULL,
    "balanceUsd" DECIMAL(14,2),
    "syncedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ClientExternalBalance_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "CrossSellRule" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "segment" "Segment" NOT NULL,
    "offerCategoryId" UUID NOT NULL,
    "packQuantity" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "maxOffers" INTEGER NOT NULL DEFAULT 2,
    "cooldownDays" INTEGER NOT NULL DEFAULT 30,
    "requireVehicleFit" BOOLEAN NOT NULL DEFAULT true,
    "requireInStock" BOOLEAN NOT NULL DEFAULT true,
    "messageTemplate" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CrossSellRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrossSellOffer" (
    "id" UUID NOT NULL,
    "ruleId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrossSellOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Brand_name_key" ON "Brand"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_name_key" ON "ProductCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_code_key" ON "Warehouse"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_default_retail_key" ON "Warehouse"("isDefaultRetail") WHERE ("isDefaultRetail");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_default_wholesale_key" ON "Warehouse"("isDefaultWholesale") WHERE ("isDefaultWholesale");

-- CreateIndex
CREATE INDEX "Product_brandId_idx" ON "Product"("brandId");

-- CreateIndex
CREATE INDEX "Product_categoryId_idx" ON "Product"("categoryId");

-- CreateIndex
CREATE INDEX "Product_quality_idx" ON "Product"("quality");

-- CreateIndex
CREATE INDEX "Product_searchText_idx" ON "Product" USING GIN ("searchText" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Product_codeKey_idx" ON "Product" USING GIN ("codeKey" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Product_catalogNormalized_idx" ON "Product"("catalogNormalized" text_pattern_ops);

-- CreateIndex
CREATE INDEX "Product_visible_name_idx" ON "Product"("name", "id") WHERE ((NOT "isHidden") AND ("deletedAt" IS NULL));

-- CreateIndex
CREATE UNIQUE INDEX "Product_source_externalId_key" ON "Product"("source", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_code_active_key" ON "Product"("code") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "ProductStock_warehouseId_idx" ON "ProductStock"("warehouseId");

-- CreateIndex
CREATE INDEX "ProductFit_vehicleModelId_productId_idx" ON "ProductFit"("vehicleModelId", "productId");

-- CreateIndex
CREATE INDEX "ProductFit_productId_idx" ON "ProductFit"("productId");

-- CreateIndex
CREATE INDEX "StockMovement_productId_createdAt_idx" ON "StockMovement"("productId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "StockMovement_orderId_idx" ON "StockMovement"("orderId");

-- CreateIndex
CREATE INDEX "ExchangeRate_effectiveAt_idx" ON "ExchangeRate"("effectiveAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Order_externalKey_key" ON "Order"("externalKey");

-- CreateIndex
CREATE INDEX "Order_segment_clientHidden_status_createdAt_idx" ON "Order"("segment", "clientHidden", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_segment_sellerId_createdAt_idx" ON "Order"("segment", "sellerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_clientId_createdAt_idx" ON "Order"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_segment_wholesaleStage_wholesaleStageChangedAt_idx" ON "Order"("segment", "wholesaleStage", "wholesaleStageChangedAt" DESC);

-- CreateIndex
CREATE INDEX "Order_sellerId_status_createdAt_idx" ON "Order"("sellerId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_createdById_idempotencyKey_key" ON "Order"("createdById", "idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");

-- CreateIndex
CREATE INDEX "OrderItem_categoryId_idx" ON "OrderItem"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderPayment_invoiceId_key" ON "OrderPayment"("invoiceId");

-- CreateIndex
CREATE INDEX "OrderPayment_orderId_status_idx" ON "OrderPayment"("orderId", "status");

-- CreateIndex
CREATE INDEX "OrderPayment_method_acceptedAt_idx" ON "OrderPayment"("method", "acceptedAt");

-- CreateIndex
CREATE INDEX "Quote_clientId_createdAt_idx" ON "Quote"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "QuoteItem_quoteId_idx" ON "QuoteItem"("quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_number_key" ON "Invoice"("number");

-- CreateIndex
CREATE INDEX "Invoice_orderId_idx" ON "Invoice"("orderId");

-- CreateIndex
CREATE INDEX "Invoice_groupId_idx" ON "Invoice"("groupId");

-- CreateIndex
CREATE INDEX "Invoice_status_paidAt_idx" ON "Invoice"("status", "paidAt" DESC);

-- CreateIndex
CREATE INDEX "Invoice_clientId_idx" ON "Invoice"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_provider_providerTxId_key" ON "Invoice"("provider", "providerTxId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_messageId_key" ON "PaymentReceipt"("messageId");

-- CreateIndex
CREATE INDEX "PaymentReceipt_segment_createdAt_idx" ON "PaymentReceipt"("segment", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PaymentReceipt_segment_amount_idx" ON "PaymentReceipt"("segment", "amount");

-- CreateIndex
CREATE INDEX "PaymentReceipt_clientId_status_idx" ON "PaymentReceipt"("clientId", "status");

-- CreateIndex
CREATE INDEX "PaymentReceipt_searchText_idx" ON "PaymentReceipt" USING GIN ("searchText" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_order_auto_key" ON "PaymentReceipt"("orderId") WHERE ("matchedBy" = 'AUTO'::"MatchedBy");

-- CreateIndex
CREATE INDEX "PriceListFile_clientId_createdAt_idx" ON "PriceListFile"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PriceListFile_kind_segment_isCurrent_idx" ON "PriceListFile"("kind", "segment", "isCurrent");

-- CreateIndex
CREATE INDEX "CrossSellOffer_clientId_ruleId_createdAt_idx" ON "CrossSellOffer"("clientId", "ruleId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ProductCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPrice" ADD CONSTRAINT "ProductPrice_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductStock" ADD CONSTRAINT "ProductStock_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductStock" ADD CONSTRAINT "ProductStock_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductFit" ADD CONSTRAINT "ProductFit_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "ClientVehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteItem" ADD CONSTRAINT "QuoteItem_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Qo'lda: baza darajasidagi himoya (4.5.2.2, 4.7.2, 4.7.3). Prisma CHECK va trigger'ni diff
-- qilmaydi, shuning uchun keyingi migratsiyalar ularni o'chirmaydi.
-- ---------------------------------------------------------------------------

-- Qoldiq manfiy bo'lmaydi, bron qoldiqdan oshmaydi.
ALTER TABLE "ProductStock" ADD CONSTRAINT "ProductStock_quantity_check"
  CHECK (quantity >= 0 AND reserved >= 0 AND reserved <= quantity);
ALTER TABLE "Product" ADD CONSTRAINT "Product_totals_check"
  CHECK ("stockTotal" >= 0 AND "reservedTotal" >= 0 AND "reservedTotal" <= "stockTotal");
ALTER TABLE "Product" ADD CONSTRAINT "Product_prices_check"
  CHECK (("retailPrice" IS NULL OR "retailPrice" >= 0)
    AND ("retailSalePrice" IS NULL OR "retailSalePrice" >= 0)
    AND ("wholesalePriceUsd" IS NULL OR "wholesalePriceUsd" >= 0)
    AND ("costPrice" IS NULL OR "costPrice" >= 0));
ALTER TABLE "ProductPrice" ADD CONSTRAINT "ProductPrice_amount_check" CHECK (amount >= 0);
ALTER TABLE "ExchangeRate" ADD CONSTRAINT "ExchangeRate_rate_check"
  CHECK (rate >= 1 AND rate <= 1000000);

-- To'lov qatori summasi musbat.
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_amount_check"
  CHECK (amount > 0 AND "amountUzs" > 0);
-- Buyurtma summalari: manfiy emas; qabul qilingan ⊆ kiritilgan.
ALTER TABLE "Order" ADD CONSTRAINT "Order_money_check"
  CHECK ("totalUzs" >= 0 AND "paidUzs" >= 0 AND "acceptedUzs" >= 0
    AND "acceptedUzs" <= "paidUzs" AND "itemsQuantity" >= 0 AND rate > 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_money_check"
  CHECK (quantity > 0 AND "unitPriceUzs" >= 0 AND "lineTotalUzs" >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_amount_check" CHECK ("amountUzs" > 0);
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_total_check" CHECK ("totalUzs" >= 0 AND rate > 0);

-- Ortiqcha to'lov (4.7.3): ortiqcha faqat online to'lovdan paydo bo'lishi mumkin. Qo'lda va
-- hisob-kitob qatorlari (bekor qilinmaganlari) buyurtma summasidan oshmaydi. Servis buyurtma
-- qatorini `FOR UPDATE` bilan qulflab tekshiradi; bu trigger — oxirgi himoya chizig'i.
CREATE FUNCTION "OrderPayment_not_exceeds_total"() RETURNS trigger AS $$
DECLARE
  manual_sum numeric;
  total numeric;
BEGIN
  IF NEW.source = 'ONLINE' OR NEW.status = 'VOIDED' THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(SUM("amountUzs"), 0) INTO manual_sum FROM "OrderPayment"
    WHERE "orderId" = NEW."orderId" AND source <> 'ONLINE' AND status <> 'VOIDED';
  SELECT "totalUzs" INTO total FROM "Order" WHERE id = NEW."orderId";
  IF manual_sum > total THEN
    RAISE EXCEPTION 'ORDER_PAYMENT_EXCEEDS_TOTAL: % > %', manual_sum, total
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "OrderPayment_not_exceeds_total"
  AFTER INSERT OR UPDATE OF amount, "amountUzs", status, source ON "OrderPayment"
  FOR EACH ROW EXECUTE FUNCTION "OrderPayment_not_exceeds_total"();
