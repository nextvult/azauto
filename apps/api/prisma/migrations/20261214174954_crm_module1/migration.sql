-- 1-modul (Mijozlar va lidlar). Trigram qidiruv uchun pg_trgm (1.13.2).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('UNSORTED', 'OPEN', 'WON', 'LOST', 'SPAM');

-- CreateEnum
CREATE TYPE "StageRole" AS ENUM ('NEW', 'VEHICLE', 'INTERESTED', 'PRICE_GIVEN', 'FOLLOW_UP');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('USER', 'AI', 'SYSTEM');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('TELEGRAM', 'TELEGRAM_BUSINESS', 'INSTAGRAM', 'MESSENGER', 'WHATSAPP', 'SMS', 'PHONE', 'FORM', 'TEST');

-- CreateEnum
CREATE TYPE "LeadSourceType" AS ENUM ('CHANNEL', 'FORM', 'LEAD_ADS', 'MOBILE_APP');

-- CreateEnum
CREATE TYPE "FormSubmissionKind" AS ENUM ('FORM', 'LEAD_ADS');

-- CreateEnum
CREATE TYPE "CustomFieldType" AS ENUM ('TEXT', 'NUMBER', 'DATE', 'SELECT', 'PHONE', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "DistributionMode" AS ENUM ('ROUND_ROBIN', 'FIRST_REPLY');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateEnum
CREATE TYPE "ComplaintResolution" AS ENUM ('REPLACED', 'REFUNDED', 'EXPLAINED', 'OTHER');

-- CreateEnum
CREATE TYPE "ProductRequestStatus" AS ENUM ('PENDING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "ProductRequestResolution" AS ENUM ('TOLD_CLIENT', 'CLIENT_BOUGHT', 'NOT_NEEDED', 'OTHER', 'FOUND');

-- CreateTable
CREATE TABLE "PipelineStage" (
    "id" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "position" INTEGER NOT NULL,
    "nameUz" TEXT NOT NULL,
    "nameRu" TEXT,
    "color" TEXT NOT NULL DEFAULT '#888888',
    "role" "StageRole",
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PipelineStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "segment" "Segment" NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" UUID,
    "region" TEXT,
    "sourceCode" TEXT,
    "leadSourceId" UUID,
    "locale" "Locale" NOT NULL DEFAULT 'uz',
    "contactHours" JSONB NOT NULL DEFAULT '{"start":"09:00","end":"19:00"}',
    "telegramUsername" TEXT,
    "avatarUrl" TEXT,
    "customFields" JSONB NOT NULL DEFAULT '{}',
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "isHiddenNumberBucket" BOOLEAN NOT NULL DEFAULT false,
    "pausedUntil" TIMESTAMPTZ,
    "waitingForProduct" BOOLEAN NOT NULL DEFAULT false,
    "purchasesCount" INTEGER NOT NULL DEFAULT 0,
    "purchasesSumUzs" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "lastInboundAt" TIMESTAMPTZ,
    "lastOutboundAt" TIMESTAMPTZ,
    "lastMessageAt" TIMESTAMPTZ,
    "lastInboundPreview" VARCHAR(120),
    "lastInboundChannel" "Channel",
    "firstContactUserId" UUID,
    "mergedIntoId" UUID,
    "searchText" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientPhone" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "raw" TEXT NOT NULL,
    "e164" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ClientPhone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientIdentity" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "channel" "Channel" NOT NULL,
    "accountId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "username" TEXT,
    "displayName" TEXT,
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientVehicle" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "vehicleModelId" UUID,
    "year" INTEGER,
    "vehicleTypeCode" TEXT,
    "mileageKm" INTEGER,
    "vin" TEXT,
    "plateNumber" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientAddress" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientAddress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientWholesaleProfile" (
    "clientId" UUID NOT NULL,
    "shopName" TEXT,
    "priceType" TEXT,
    "market" TEXT,
    "forVehicles" TEXT,
    "monthlyVolume" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ClientWholesaleProfile_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "ClientStar" (
    "userId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientStar_pkey" PRIMARY KEY ("userId","clientId")
);

-- CreateTable
CREATE TABLE "VehicleModel" (
    "id" UUID NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "imageUrl" TEXT,
    "externalId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "searchText" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "VehicleModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomFieldDefinition" (
    "id" UUID NOT NULL,
    "segment" "Segment",
    "name" TEXT NOT NULL,
    "type" "CustomFieldType" NOT NULL,
    "options" JSONB NOT NULL DEFAULT '[]',
    "position" INTEGER NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CustomFieldDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadSource" (
    "id" UUID NOT NULL,
    "type" "LeadSourceType" NOT NULL,
    "channel" "Channel",
    "segment" "Segment" NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "targetStage" TEXT NOT NULL DEFAULT 'DEFAULT',
    "defaultOwnerId" UUID,
    "form" JSONB,
    "submissionsCount" INTEGER NOT NULL DEFAULT 0,
    "lastSubmissionAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "deletedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LeadSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormSubmission" (
    "id" UUID NOT NULL,
    "leadSourceId" UUID NOT NULL,
    "kind" "FormSubmissionKind" NOT NULL DEFAULT 'FORM',
    "externalId" TEXT,
    "payload" JSONB NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "clientId" UUID,
    "dealId" UUID,
    "submittedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DistributionConfig" (
    "segment" "Segment" NOT NULL,
    "mode" "DistributionMode" NOT NULL DEFAULT 'FIRST_REPLY',
    "members" JSONB NOT NULL DEFAULT '[]',
    "lastAssignedUserId" UUID,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DistributionConfig_pkey" PRIMARY KEY ("segment")
);

-- CreateTable
CREATE TABLE "Complaint" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "orderId" UUID,
    "status" "ComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" "ComplaintResolution",
    "resolutionComment" TEXT,
    "createdById" UUID,
    "resolvedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductRequest" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "dealId" UUID,
    "vehicleId" UUID,
    "text" TEXT NOT NULL,
    "status" "ProductRequestStatus" NOT NULL DEFAULT 'PENDING',
    "resolution" "ProductRequestResolution",
    "resolutionComment" TEXT,
    "createdById" UUID,
    "resolvedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ,

    CONSTRAINT "ProductRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientEvent" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "dealId" UUID,
    "actorType" "ActorType" NOT NULL,
    "actorId" UUID,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deal" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "status" "DealStatus" NOT NULL,
    "stageId" UUID,
    "vehicleId" UUID,
    "amount" DECIMAL(14,2),
    "wonAmount" DECIMAL(14,2),
    "needsReply" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "lostReasonCode" TEXT,
    "lostComment" TEXT,
    "spamReason" TEXT,
    "closedAt" TIMESTAMPTZ,
    "stageChangedAt" TIMESTAMPTZ,
    "stageChangedManuallyAt" TIMESTAMPTZ,
    "primaryTaskId" UUID,
    "primaryTaskDueAt" TIMESTAMPTZ,
    "lastActivityAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PipelineStage_segment_isDeleted_position_idx" ON "PipelineStage"("segment", "isDeleted", "position");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineStage_segment_role_key" ON "PipelineStage"("segment", "role") WHERE ("role" IS NOT NULL AND NOT "isDeleted");

-- CreateIndex
CREATE UNIQUE INDEX "Client_number_key" ON "Client"("number");

-- CreateIndex
CREATE INDEX "Client_segment_ownerId_idx" ON "Client"("segment", "ownerId");

-- CreateIndex
CREATE INDEX "Client_segment_lastMessageAt_idx" ON "Client"("segment", "lastMessageAt" DESC);

-- CreateIndex
CREATE INDEX "Client_searchText_idx" ON "Client" USING GIN ("searchText" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Client_customFields_idx" ON "Client" USING GIN ("customFields" jsonb_path_ops);

-- CreateIndex
CREATE INDEX "Client_deletedAt_idx" ON "Client"("deletedAt");

-- CreateIndex
CREATE INDEX "ClientPhone_key_idx" ON "ClientPhone"("key");

-- CreateIndex
CREATE INDEX "ClientPhone_clientId_position_idx" ON "ClientPhone"("clientId", "position");

-- CreateIndex
CREATE INDEX "ClientPhone_key_trgm_idx" ON "ClientPhone" USING GIN ("key" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "ClientPhone_segment_key_active_key" ON "ClientPhone"("segment", "key") WHERE ("isActive");

-- CreateIndex
CREATE INDEX "ClientIdentity_clientId_idx" ON "ClientIdentity"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientIdentity_channel_accountId_externalId_key" ON "ClientIdentity"("channel", "accountId", "externalId");

-- CreateIndex
CREATE INDEX "ClientVehicle_clientId_createdAt_idx" ON "ClientVehicle"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientVehicle_vin_idx" ON "ClientVehicle"("vin");

-- CreateIndex
CREATE INDEX "ClientAddress_clientId_createdAt_idx" ON "ClientAddress"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientStar_clientId_idx" ON "ClientStar"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleModel_key_key" ON "VehicleModel"("key");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleModel_externalId_key" ON "VehicleModel"("externalId");

-- CreateIndex
CREATE INDEX "VehicleModel_searchText_idx" ON "VehicleModel" USING GIN ("searchText" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_isDeleted_position_idx" ON "CustomFieldDefinition"("isDeleted", "position");

-- CreateIndex
CREATE UNIQUE INDEX "LeadSource_slug_key" ON "LeadSource"("slug");

-- CreateIndex
CREATE INDEX "LeadSource_segment_deletedAt_idx" ON "LeadSource"("segment", "deletedAt");

-- CreateIndex
CREATE INDEX "FormSubmission_leadSourceId_createdAt_idx" ON "FormSubmission"("leadSourceId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "FormSubmission_clientId_idx" ON "FormSubmission"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "FormSubmission_leadSourceId_externalId_key" ON "FormSubmission"("leadSourceId", "externalId");

-- CreateIndex
CREATE INDEX "Complaint_clientId_status_idx" ON "Complaint"("clientId", "status");

-- CreateIndex
CREATE INDEX "ProductRequest_clientId_status_idx" ON "ProductRequest"("clientId", "status");

-- CreateIndex
CREATE INDEX "ClientEvent_clientId_createdAt_idx" ON "ClientEvent"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ClientEvent_createdAt_idx" ON "ClientEvent"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Deal_number_key" ON "Deal"("number");

-- CreateIndex
CREATE INDEX "Deal_segment_status_stageId_lastActivityAt_idx" ON "Deal"("segment", "status", "stageId", "lastActivityAt" DESC);

-- CreateIndex
CREATE INDEX "Deal_clientId_createdAt_idx" ON "Deal"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Deal_segment_status_no_task_idx" ON "Deal"("segment", "status") WHERE ("primaryTaskId" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "Deal_clientId_active_key" ON "Deal"("clientId") WHERE ("status" IN ('UNSORTED', 'OPEN', 'SPAM'));

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_leadSourceId_fkey" FOREIGN KEY ("leadSourceId") REFERENCES "LeadSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPhone" ADD CONSTRAINT "ClientPhone_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientIdentity" ADD CONSTRAINT "ClientIdentity_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientVehicle" ADD CONSTRAINT "ClientVehicle_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientAddress" ADD CONSTRAINT "ClientAddress_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientWholesaleProfile" ADD CONSTRAINT "ClientWholesaleProfile_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientStar" ADD CONSTRAINT "ClientStar_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_leadSourceId_fkey" FOREIGN KEY ("leadSourceId") REFERENCES "LeadSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRequest" ADD CONSTRAINT "ProductRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEvent" ADD CONSTRAINT "ClientEvent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "PipelineStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
