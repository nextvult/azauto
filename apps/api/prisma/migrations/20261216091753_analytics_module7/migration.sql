-- 7-modul (Analitika, tizim holati, zaxira, import/eksport, chop etish). tz/09, 7.17.
-- Boshqa modul jadvallariga faqat indeks qo'shiladi (IF NOT EXISTS), ma'lumotga tegilmaydi.
-- CreateEnum
CREATE TYPE "MonitorStatus" AS ENUM ('OK', 'WARN', 'CRIT', 'OFF');

-- CreateEnum
CREATE TYPE "BackupKind" AS ENUM ('SCHEDULED', 'MANUAL', 'PRE_RESTORE', 'PRE_DEPLOY', 'VERIFY');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'OK', 'FAILED');

-- CreateEnum
CREATE TYPE "RemoteStatus" AS ENUM ('NOT_CONFIGURED', 'PENDING', 'OK', 'FAILED');

-- CreateEnum
CREATE TYPE "DataJobKind" AS ENUM ('IMPORT', 'EXPORT');

-- CreateEnum
CREATE TYPE "DataJobPhase" AS ENUM ('VALIDATE', 'APPLY', 'EXPORT');

-- CreateEnum
CREATE TYPE "DataJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'AWAITING_CONFIRM', 'DONE', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PrintJobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "AnDirty" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "segment" "Segment" NOT NULL,
    "day" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnDirty_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AnDealDay" (
    "segment" "Segment" NOT NULL,
    "day" DATE NOT NULL,
    "ownerKey" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "bucket" TEXT NOT NULL,
    "reasonKey" TEXT NOT NULL DEFAULT '',
    "deals" INTEGER NOT NULL,

    CONSTRAINT "AnDealDay_pkey" PRIMARY KEY ("segment","day","ownerKey","sourceKey","bucket","reasonKey")
);

-- CreateTable
CREATE TABLE "AnOrderDay" (
    "segment" "Segment" NOT NULL,
    "day" DATE NOT NULL,
    "sellerKey" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "orders" INTEGER NOT NULL,
    "totalUzs" DECIMAL(16,2) NOT NULL,
    "paidUzs" DECIMAL(16,2) NOT NULL,
    "shortfallUzs" DECIMAL(16,2) NOT NULL,

    CONSTRAINT "AnOrderDay_pkey" PRIMARY KEY ("segment","day","sellerKey","sourceKey")
);

-- CreateTable
CREATE TABLE "AnPaymentDay" (
    "segment" "Segment" NOT NULL,
    "day" DATE NOT NULL,
    "sellerKey" TEXT NOT NULL,
    "methodCode" TEXT NOT NULL,
    "firmName" TEXT NOT NULL DEFAULT '',
    "amountUzs" DECIMAL(16,2) NOT NULL,
    "payments" INTEGER NOT NULL,

    CONSTRAINT "AnPaymentDay_pkey" PRIMARY KEY ("segment","day","sellerKey","methodCode","firmName")
);

-- CreateTable
CREATE TABLE "AnFirstResponse" (
    "dealId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "createdDay" DATE NOT NULL,
    "inboundAt" TIMESTAMPTZ,
    "respondedAt" TIMESTAMPTZ,
    "responderId" UUID,
    "seconds" INTEGER,
    "checkedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnFirstResponse_pkey" PRIMARY KEY ("dealId")
);

-- CreateTable
CREATE TABLE "AnState" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AnState_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "MonitorState" (
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "group" TEXT NOT NULL,
    "status" "MonitorStatus" NOT NULL,
    "code" TEXT NOT NULL,
    "params" JSONB,
    "since" TIMESTAMPTZ NOT NULL,
    "checkedAt" TIMESTAMPTZ NOT NULL,
    "lastAlertAt" TIMESTAMPTZ,

    CONSTRAINT "MonitorState_pkey" PRIMARY KEY ("key","subject")
);

-- CreateTable
CREATE TABLE "BackupRun" (
    "id" UUID NOT NULL,
    "kind" "BackupKind" NOT NULL,
    "status" "BackupStatus" NOT NULL,
    "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ,
    "requestedById" UUID,
    "fileName" TEXT,
    "dbBytes" BIGINT,
    "sha256" TEXT,
    "encrypted" BOOLEAN NOT NULL DEFAULT false,
    "remoteStatus" "RemoteStatus" NOT NULL DEFAULT 'NOT_CONFIGURED',
    "remoteKey" TEXT,
    "filesUploaded" INTEGER NOT NULL DEFAULT 0,
    "filesSkipped" INTEGER NOT NULL DEFAULT 0,
    "filesErrors" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "BackupRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataJob" (
    "id" UUID NOT NULL,
    "kind" "DataJobKind" NOT NULL,
    "entity" TEXT NOT NULL,
    "segment" "Segment" NOT NULL,
    "phase" "DataJobPhase" NOT NULL,
    "status" "DataJobStatus" NOT NULL DEFAULT 'QUEUED',
    "options" JSONB,
    "sourceFile" TEXT,
    "resultFile" TEXT,
    "errorsFile" TEXT,
    "totalRows" INTEGER,
    "processed" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "warnings" JSONB,
    "error" TEXT,
    "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
    "requestedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ,
    "finishedAt" TIMESTAMPTZ,
    "expiresAt" TIMESTAMPTZ,

    CONSTRAINT "DataJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintJob" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "locale" "Locale" NOT NULL DEFAULT 'uz',
    "status" "PrintJobStatus" NOT NULL DEFAULT 'PENDING',
    "file" TEXT,
    "error" TEXT,
    "requestedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ,
    "expiresAt" TIMESTAMPTZ,

    CONSTRAINT "PrintJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CleanupRun" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "ranAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "CleanupRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnDirty_createdAt_idx" ON "AnDirty"("createdAt");

-- CreateIndex
CREATE INDEX "AnDealDay_segment_day_idx" ON "AnDealDay"("segment", "day");

-- CreateIndex
CREATE INDEX "AnOrderDay_segment_day_idx" ON "AnOrderDay"("segment", "day");

-- CreateIndex
CREATE INDEX "AnPaymentDay_segment_day_idx" ON "AnPaymentDay"("segment", "day");

-- CreateIndex
CREATE INDEX "AnFirstResponse_segment_createdDay_responderId_idx" ON "AnFirstResponse"("segment", "createdDay", "responderId");

-- CreateIndex
CREATE INDEX "BackupRun_startedAt_idx" ON "BackupRun"("startedAt" DESC);

-- CreateIndex
CREATE INDEX "BackupRun_status_kind_finishedAt_idx" ON "BackupRun"("status", "kind", "finishedAt" DESC);

-- CreateIndex
CREATE INDEX "DataJob_requestedById_createdAt_idx" ON "DataJob"("requestedById", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "DataJob_status_expiresAt_idx" ON "DataJob"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "PrintJob_requestedById_createdAt_idx" ON "PrintJob"("requestedById", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PrintJob_expiresAt_idx" ON "PrintJob"("expiresAt");

-- CreateIndex
CREATE INDEX "CleanupRun_key_ranAt_idx" ON "CleanupRun"("key", "ranAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Deal_segment_createdAt_idx" ON "Deal"("segment", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Order_segment_createdAt_idx" ON "Order"("segment", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Order_updatedAt_idx" ON "Order"("updatedAt");
