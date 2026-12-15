-- 3-modul (Vazifalar va bildirishnomalar): tz/05-modul-3-vazifalar.md 3.26, shartnoma S.8.
-- Qisman indekslar sxemada (`partialIndexes`): aloqa vazifasi (3.7.3), avto-slot (3.12.2),
-- asosiy vazifa (3.11.2), push (3.17.6), eskalatsiya (3.12.6), jarima (3.15.2), «× n» (3.16.4).

-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('FOLLOW_UP', 'REPLY', 'CHECK_AND_REPLY', 'COMPLAINT', 'POST_PURCHASE', 'PRODUCT_ARRIVED', 'FIND_PRODUCT');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskOrigin" AS ENUM ('MANUAL', 'AUTO');

-- CreateEnum
CREATE TYPE "TaskResult" AS ENUM ('TALKED', 'WROTE_WAITING', 'CALLED_NO_ANSWER', 'RESOLVED', 'WILL_CONTACT_LATER');

-- CreateEnum
CREATE TYPE "TaskCloseReason" AS ENUM ('STAFF_CONTACTED', 'CALL_TALKED', 'DEAL_CLOSED', 'CLIENT_TRASHED', 'CLIENT_INACTIVE', 'DUPLICATE', 'REPLACED', 'CHAIN_NEXT_STEP', 'CHAIN_STOPPED');

-- CreateEnum
CREATE TYPE "PushType" AS ENUM ('WEBPUSH', 'FCM');

-- CreateTable
CREATE TABLE "Task" (
    "id" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "clientId" UUID NOT NULL,
    "dealId" UUID,
    "ownerId" UUID NOT NULL,
    "type" "TaskType" NOT NULL,
    "text" TEXT,
    "autoLines" JSONB NOT NULL DEFAULT '[]',
    "preparedMessage" TEXT,
    "dueAt" TIMESTAMPTZ NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "origin" "TaskOrigin" NOT NULL,
    "autoKind" TEXT,
    "createdByType" "ActorType" NOT NULL,
    "createdById" UUID,
    "isAutoSlot" BOOLEAN NOT NULL DEFAULT false,
    "closeOnlyByCall" BOOLEAN NOT NULL DEFAULT false,
    "isRecontact" BOOLEAN NOT NULL DEFAULT false,
    "penaltyEligible" BOOLEAN NOT NULL DEFAULT false,
    "sourceMessageId" UUID,
    "result" "TaskResult",
    "resultComment" TEXT,
    "completedAt" TIMESTAMPTZ,
    "cancelledAt" TIMESTAMPTZ,
    "closedByType" "ActorType",
    "closedById" UUID,
    "closeReason" "TaskCloseReason",
    "dueChangedByUserAt" TIMESTAMPTZ,
    "duePushSentAt" TIMESTAMPTZ,
    "escalatedAt" TIMESTAMPTZ,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskDedupKey" (
    "clientId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "taskId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskDedupKey_pkey" PRIMARY KEY ("clientId","kind","key")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "segment" "Segment",
    "clientId" UUID,
    "dealId" UUID,
    "taskId" UUID,
    "data" JSONB NOT NULL DEFAULT '{}',
    "count" INTEGER NOT NULL DEFAULT 1,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID,
    "type" "PushType" NOT NULL DEFAULT 'WEBPUSH',
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT,
    "auth" TEXT,
    "userAgent" TEXT,
    "failCount" INTEGER NOT NULL DEFAULT 0,
    "lastSuccessAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Task_ownerId_status_dueAt_idx" ON "Task"("ownerId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "Task_segment_status_dueAt_idx" ON "Task"("segment", "status", "dueAt");

-- CreateIndex
CREATE INDEX "Task_ownerId_status_completedAt_idx" ON "Task"("ownerId", "status", "completedAt" DESC);

-- CreateIndex
CREATE INDEX "Task_segment_status_completedAt_idx" ON "Task"("segment", "status", "completedAt" DESC);

-- CreateIndex
CREATE INDEX "Task_clientId_status_idx" ON "Task"("clientId", "status");

-- CreateIndex
CREATE INDEX "Task_primary_idx" ON "Task"("dealId", "dueAt", "id") WHERE ((status = 'OPEN'::"TaskStatus") AND (type = ANY (ARRAY['FOLLOW_UP'::"TaskType", 'REPLY'::"TaskType", 'CHECK_AND_REPLY'::"TaskType"])));

-- CreateIndex
CREATE INDEX "Task_due_push_idx" ON "Task"("dueAt") WHERE ((status = 'OPEN'::"TaskStatus") AND ("duePushSentAt" IS NULL));

-- CreateIndex
CREATE INDEX "Task_escalation_idx" ON "Task"("dueAt") WHERE ((status = 'OPEN'::"TaskStatus") AND (origin = 'AUTO'::"TaskOrigin") AND ("escalatedAt" IS NULL));

-- CreateIndex
CREATE INDEX "Task_penalty_idx" ON "Task"("ownerId", "dueAt") WHERE ("penaltyEligible");

-- CreateIndex
CREATE UNIQUE INDEX "Task_contact_open_key" ON "Task"("dealId") WHERE ((status = 'OPEN'::"TaskStatus") AND (type = ANY (ARRAY['FOLLOW_UP'::"TaskType", 'REPLY'::"TaskType"])));

-- CreateIndex
CREATE UNIQUE INDEX "Task_auto_slot_open_key" ON "Task"("clientId") WHERE ((status = 'OPEN'::"TaskStatus") AND "isAutoSlot");

-- CreateIndex
CREATE INDEX "Notification_userId_lastAt_idx" ON "Notification"("userId", "lastAt" DESC);

-- CreateIndex
CREATE INDEX "Notification_type_lastAt_idx" ON "Notification"("type", "lastAt");

-- CreateIndex
CREATE INDEX "Notification_clientId_idx" ON "Notification"("clientId");

-- CreateIndex
CREATE INDEX "Notification_unread_idx" ON "Notification"("userId") WHERE (NOT "isRead");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_unread_merge_key" ON "Notification"("userId", "type", "clientId") WHERE ((NOT "isRead") AND ("clientId" IS NOT NULL));

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE INDEX "PushSubscription_sessionId_idx" ON "PushSubscription"("sessionId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
