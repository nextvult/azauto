-- 6-modul (Avtomatika): tz/08-modul-6-avtomatika.md, 6.13.

-- CreateEnum
CREATE TYPE "RuleRunTrigger" AS ENUM ('SCHEDULE', 'MANUAL', 'RECONCILE');

-- CreateEnum
CREATE TYPE "RuleRunStatus" AS ENUM ('OK', 'PARTIAL', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "FiringStatus" AS ENUM ('DONE', 'SKIPPED', 'FAILED', 'DRY_RUN', 'BUFFERED');

-- CreateEnum
CREATE TYPE "FiringAction" AS ENUM ('TASK', 'STAGE', 'CLOSE', 'MESSAGE', 'SMS', 'NOTIFY', 'REPORT', 'EXTRACT');

-- CreateEnum
CREATE TYPE "FollowUpChainStatus" AS ENUM ('ACTIVE', 'WAITING', 'STOPPED', 'DONE');

-- CreateEnum
CREATE TYPE "MsgDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "MsgAuthor" AS ENUM ('CLIENT', 'USER', 'AI', 'AUTO', 'PLATFORM', 'SYSTEM');

-- CreateEnum
CREATE TYPE "InboundKind" AS ENUM ('MESSAGE', 'COMMENT', 'FORM');

-- CreateTable
CREATE TABLE "AutomationRule" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "enabledAt" TIMESTAMPTZ,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "lastRunAt" TIMESTAMPTZ,
    "lastRunStatus" "RuleRunStatus",
    "lastSuccessAt" TIMESTAMPTZ,
    "lastAffected" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMPTZ,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "suspendedUntil" TIMESTAMPTZ,
    "suspendReason" TEXT,
    "failingNotifiedAt" TIMESTAMPTZ,
    "dependencyFailures" INTEGER NOT NULL DEFAULT 0,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "RuleRun" (
    "id" UUID NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "trigger" "RuleRunTrigger" NOT NULL,
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMPTZ NOT NULL,
    "finishedAt" TIMESTAMPTZ,
    "status" "RuleRunStatus",
    "scanned" INTEGER NOT NULL DEFAULT 0,
    "affected" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "skipReasons" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    "actorId" UUID,

    CONSTRAINT "RuleRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RuleFiring" (
    "id" UUID NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "status" "FiringStatus" NOT NULL,
    "action" "FiringAction",
    "reason" TEXT,
    "clientId" UUID,
    "dealId" UUID,
    "taskId" UUID,
    "messageId" UUID,
    "recipientIds" UUID[],
    "step" INTEGER,
    "data" JSONB NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "runId" UUID,
    "firedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "RuleFiring_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationClientState" (
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "lastMessageAt" TIMESTAMPTZ,
    "lastMessageId" UUID,
    "lastMessageDirection" "MsgDirection",
    "lastMessageAuthor" "MsgAuthor",
    "lastMessageFailed" BOOLEAN NOT NULL DEFAULT false,
    "lastOutboundAt" TIMESTAMPTZ,
    "lastOutboundMessageId" UUID,
    "lastManualOutboundAt" TIMESTAMPTZ,
    "lastManualOutboundMessageId" UUID,
    "lastManualOutboundUserId" UUID,
    "lastInboundAt" TIMESTAMPTZ,
    "lastInboundMessageId" UUID,
    "lastInboundChannel" "Channel",
    "lastInboundAccountId" TEXT,
    "lastInboundKind" "InboundKind",
    "lastInboundCyrillic" BOOLEAN NOT NULL DEFAULT false,
    "lastInboundPreview" TEXT,
    "metaInboundAt" JSONB NOT NULL DEFAULT '{}',
    "awaitingSince" TIMESTAMPTZ,
    "awaitingMessageId" UUID,
    "lastCallTalkAt" TIMESTAMPTZ,
    "lastCallAttemptAt" TIMESTAMPTZ,
    "lastStaffContactAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AutomationClientState_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "FollowUpChain" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "status" "FollowUpChainStatus" NOT NULL,
    "enteredAt" TIMESTAMPTZ NOT NULL,
    "anchorAt" TIMESTAMPTZ NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 0,
    "nextStepAt" TIMESTAMPTZ NOT NULL,
    "waitUntil" TIMESTAMPTZ,
    "currentTaskId" UUID,
    "stopReason" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "FollowUpChain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutoMessageRule" (
    "id" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "stageId" UUID,
    "dealStatus" "DealStatus",
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "delayHours" INTEGER NOT NULL DEFAULT 12,
    "maxPerDeal" INTEGER NOT NULL DEFAULT 1,
    "sendFrom" TEXT NOT NULL DEFAULT '09:00',
    "sendTo" TEXT NOT NULL DEFAULT '19:00',
    "textUz" TEXT NOT NULL DEFAULT '',
    "textRu" TEXT NOT NULL DEFAULT '',
    "attachmentFileId" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AutoMessageRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RuleRun_ruleKey_startedAt_idx" ON "RuleRun"("ruleKey", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "RuleRun_startedAt_idx" ON "RuleRun"("startedAt");

-- CreateIndex
CREATE INDEX "RuleFiring_ruleKey_clientId_firedAt_idx" ON "RuleFiring"("ruleKey", "clientId", "firedAt" DESC);

-- CreateIndex
CREATE INDEX "RuleFiring_ruleKey_dealId_firedAt_idx" ON "RuleFiring"("ruleKey", "dealId", "firedAt" DESC);

-- CreateIndex
CREATE INDEX "RuleFiring_ruleKey_status_firedAt_idx" ON "RuleFiring"("ruleKey", "status", "firedAt");

-- CreateIndex
CREATE INDEX "RuleFiring_clientId_firedAt_idx" ON "RuleFiring"("clientId", "firedAt" DESC);

-- CreateIndex
CREATE INDEX "RuleFiring_firedAt_idx" ON "RuleFiring"("firedAt");

-- CreateIndex
CREATE INDEX "RuleFiring_messageId_idx" ON "RuleFiring"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "RuleFiring_ruleKey_dedupeKey_key" ON "RuleFiring"("ruleKey", "dedupeKey");

-- CreateIndex
CREATE INDEX "AutomationClientState_segment_awaitingSince_idx" ON "AutomationClientState"("segment", "awaitingSince");

-- CreateIndex
CREATE INDEX "AutomationClientState_segment_lastManualOutboundAt_idx" ON "AutomationClientState"("segment", "lastManualOutboundAt");

-- CreateIndex
CREATE INDEX "AutomationClientState_segment_lastMessageDirection_lastMess_idx" ON "AutomationClientState"("segment", "lastMessageDirection", "lastMessageAt");

-- CreateIndex
CREATE INDEX "FollowUpChain_status_nextStepAt_idx" ON "FollowUpChain"("status", "nextStepAt");

-- CreateIndex
CREATE INDEX "FollowUpChain_clientId_idx" ON "FollowUpChain"("clientId");

-- CreateIndex
CREATE INDEX "FollowUpChain_dealId_idx" ON "FollowUpChain"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "FollowUpChain_active_deal_key" ON "FollowUpChain"("dealId") WHERE (status = ANY (ARRAY['ACTIVE'::"FollowUpChainStatus", 'WAITING'::"FollowUpChainStatus"]));

-- CreateIndex
CREATE INDEX "AutoMessageRule_segment_idx" ON "AutoMessageRule"("segment");

-- CreateIndex
CREATE UNIQUE INDEX "AutoMessageRule_segment_stage_key" ON "AutoMessageRule"("segment", "stageId") WHERE ("stageId" IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "AutoMessageRule_segment_status_key" ON "AutoMessageRule"("segment", "dealStatus") WHERE ("dealStatus" IS NOT NULL);


-- Qo'lda: baza darajasidagi himoya (6.3.6). Prisma CHECK'ni diff qilmaydi.
ALTER TABLE "AutoMessageRule"
  ADD CONSTRAINT "AutoMessageRule_target_check" CHECK (("stageId" IS NULL) <> ("dealStatus" IS NULL)),
  ADD CONSTRAINT "AutoMessageRule_status_check" CHECK ("dealStatus" IS NULL OR "dealStatus" IN ('WON', 'LOST')),
  ADD CONSTRAINT "AutoMessageRule_limits_check" CHECK ("delayHours" BETWEEN 0 AND 720 AND "maxPerDeal" BETWEEN 1 AND 100);
