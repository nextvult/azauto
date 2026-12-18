-- 9-modul (Integratsiyalar): tz/11 9.27. ChannelAccount.integrationId ga FK qo'yilmaydi (A.1.3).
-- CreateEnum
CREATE TYPE "IntegrationKind" AS ENUM ('TELEGRAM_BOT', 'TELEGRAM_API_APP', 'TELEGRAM_ACCOUNT', 'META_APP', 'INSTAGRAM_ACCOUNT', 'FACEBOOK_PAGE', 'WHATSAPP', 'META_CAPI', 'SMS_ESKIZ', 'PBX', 'STT_AISHA', 'AI_CLAUDE', 'PAYME', 'CLICK', 'ONEC', 'FCM', 'DIGITALOCEAN');

-- CreateEnum
CREATE TYPE "IntegrationStatus" AS ENUM ('CONNECTING', 'CONNECTED', 'ERROR', 'LOGGED_OUT', 'DISABLED');

-- CreateEnum
CREATE TYPE "InboxStatus" AS ENUM ('PENDING', 'DONE', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "CallSource" AS ENUM ('PBX', 'SIM_APP');

-- CreateEnum
CREATE TYPE "CallDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "CallOutcome" AS ENUM ('ANSWERED', 'MISSED', 'REJECTED', 'NO_ANSWER');

-- CreateEnum
CREATE TYPE "RecordingStatus" AS ENUM ('NONE', 'EXPECTED', 'READY', 'MISSING');

-- CreateEnum
CREATE TYPE "TranscriptSubject" AS ENUM ('CALL', 'MESSAGE');

-- CreateEnum
CREATE TYPE "SttJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'NO_SPEECH', 'FAILED');

-- CreateEnum
CREATE TYPE "SmsStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "Integration" (
    "id" UUID NOT NULL,
    "kind" "IntegrationKind" NOT NULL,
    "name" TEXT NOT NULL,
    "externalId" TEXT,
    "parentId" UUID,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'CONNECTING',
    "config" JSONB NOT NULL DEFAULT '{}',
    "secretsEnc" TEXT,
    "secretsMeta" JSONB NOT NULL DEFAULT '{}',
    "testMode" BOOLEAN NOT NULL DEFAULT false,
    "lastEventAt" TIMESTAMPTZ,
    "lastInboundAt" TIMESTAMPTZ,
    "lastErrorAt" TIMESTAMPTZ,
    "lastErrorCode" TEXT,
    "lastErrorText" TEXT,
    "connectedAt" TIMESTAMPTZ,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "deletedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookInbox" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "integrationId" UUID,
    "accountId" UUID,
    "dedupeKey" TEXT NOT NULL,
    "groupKey" TEXT,
    "payload" JSONB NOT NULL,
    "status" "InboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ,

    CONSTRAINT "WebhookInbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdentityChannelState" (
    "identityId" UUID NOT NULL,
    "dmOpenedAt" TIMESTAMPTZ,
    "lastCommentId" TEXT,
    "lastCommentAt" TIMESTAMPTZ,
    "commentReplyDoneId" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "IdentityChannelState_pkey" PRIMARY KEY ("identityId")
);

-- CreateTable
CREATE TABLE "TelegramBusinessConnection" (
    "connectionId" TEXT NOT NULL,
    "integrationId" UUID NOT NULL,
    "tgUserId" TEXT NOT NULL,
    "username" TEXT,
    "displayName" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL,
    "canReply" BOOLEAN NOT NULL,
    "connectedAt" TIMESTAMPTZ NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TelegramBusinessConnection_pkey" PRIMARY KEY ("connectionId")
);

-- CreateTable
CREATE TABLE "TelegramHandoff" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "clientId" UUID NOT NULL,
    "accountRef" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramHandoff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelegramStaffLink" (
    "userId" UUID NOT NULL,
    "chatId" TEXT NOT NULL,
    "tgUserId" TEXT NOT NULL,
    "username" TEXT,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "linkedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramStaffLink_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "InstagramEchoStat" (
    "integrationId" UUID NOT NULL,
    "textHash" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "lastAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "InstagramEchoStat_pkey" PRIMARY KEY ("integrationId","textHash")
);

-- CreateTable
CREATE TABLE "SmsDispatch" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "refId" TEXT,
    "dayKey" TEXT,
    "messageId" UUID,
    "clientId" UUID,
    "phone" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "parts" INTEGER NOT NULL DEFAULT 1,
    "eskizId" TEXT,
    "status" "SmsStatus" NOT NULL,
    "skipReason" TEXT,
    "errorCode" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SmsDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Call" (
    "id" UUID NOT NULL,
    "source" "CallSource" NOT NULL,
    "externalId" TEXT NOT NULL,
    "direction" "CallDirection" NOT NULL,
    "result" "CallOutcome" NOT NULL,
    "phoneRaw" TEXT NOT NULL,
    "phoneE164" TEXT,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "clientId" UUID,
    "segment" "Segment" NOT NULL,
    "userId" UUID,
    "extension" TEXT,
    "deviceId" UUID,
    "line" TEXT,
    "isWholesaleLine" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMPTZ NOT NULL,
    "answeredAt" TIMESTAMPTZ,
    "endedAt" TIMESTAMPTZ NOT NULL,
    "talkSec" INTEGER NOT NULL DEFAULT 0,
    "recordingFileId" UUID,
    "recordingStatus" "RecordingStatus" NOT NULL DEFAULT 'NONE',
    "transcriptId" UUID,
    "messageId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Call_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhoneDevice" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "line" TEXT NOT NULL,
    "segment" "Segment" NOT NULL,
    "model" TEXT,
    "appVersion" TEXT,
    "tokenHash" TEXT NOT NULL,
    "pairedById" UUID NOT NULL,
    "pairedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,

    CONSTRAINT "PhoneDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhonePairingCode" (
    "id" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "line" TEXT NOT NULL,
    "segment" "Segment" NOT NULL,
    "createdById" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,

    CONSTRAINT "PhonePairingCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transcript" (
    "id" UUID NOT NULL,
    "subjectType" "TranscriptSubject" NOT NULL,
    "subjectId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "userId" UUID,
    "messageId" UUID,
    "mode" TEXT NOT NULL,
    "status" "SttJobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "text" TEXT,
    "segments" JSONB,
    "summary" JSONB,
    "audioSec" INTEGER NOT NULL DEFAULT 0,
    "billedSec" INTEGER NOT NULL DEFAULT 0,
    "credits" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "Transcript_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "id" UUID NOT NULL,
    "task" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "userId" UUID,
    "clientId" UUID,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "errorCode" TEXT,
    "batchId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptScan" (
    "messageId" UUID NOT NULL,
    "isReceipt" BOOLEAN NOT NULL,
    "data" JSONB,
    "usageId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceiptScan_pkey" PRIMARY KEY ("messageId")
);

-- CreateTable
CREATE TABLE "CallEvaluation" (
    "callId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "clientId" UUID,
    "score" INTEGER NOT NULL,
    "tone" INTEGER NOT NULL,
    "clarity" INTEGER NOT NULL,
    "talkShareStaff" INTEGER NOT NULL,
    "talkShareClient" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "strengths" JSONB NOT NULL,
    "improvements" JSONB NOT NULL,
    "summary" TEXT NOT NULL,
    "usageId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallEvaluation_pkey" PRIMARY KEY ("callId")
);

-- CreateTable
CREATE TABLE "CoachDailyReport" (
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "metrics" JSONB NOT NULL,
    "grade" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "advice" TEXT,
    "sentAt" TIMESTAMPTZ,

    CONSTRAINT "CoachDailyReport_pkey" PRIMARY KEY ("userId","date")
);

-- CreateTable
CREATE TABLE "MetaLeadForm" (
    "formId" TEXT NOT NULL,
    "integrationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "leadSourceId" UUID NOT NULL,
    "fieldMap" JSONB NOT NULL,
    "lastLeadTime" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MetaLeadForm_pkey" PRIMARY KEY ("formId")
);

-- CreateTable
CREATE TABLE "MetaLead" (
    "id" UUID NOT NULL,
    "leadgenId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "adId" TEXT,
    "adName" TEXT,
    "campaignName" TEXT,
    "platform" TEXT,
    "createdTime" TIMESTAMPTZ NOT NULL,
    "fields" JSONB NOT NULL,
    "clientId" UUID,
    "dealId" UUID,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaPermissionCheck" (
    "id" UUID NOT NULL,
    "permission" TEXT NOT NULL,
    "objectId" TEXT,
    "ok" BOOLEAN NOT NULL,
    "httpStatus" INTEGER,
    "errorCode" TEXT,
    "checkedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaPermissionCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapiEvent" (
    "dealId" UUID NOT NULL,
    "eventName" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "sentAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CapiEvent_pkey" PRIMARY KEY ("dealId","eventName")
);

-- CreateTable
CREATE TABLE "PaymeTransaction" (
    "id" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "paymeId" TEXT NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amountTiyin" BIGINT NOT NULL,
    "state" INTEGER NOT NULL,
    "createTime" BIGINT NOT NULL,
    "paymeTime" BIGINT NOT NULL,
    "performTime" BIGINT,
    "cancelTime" BIGINT,
    "reason" INTEGER,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymeTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClickTransaction" (
    "id" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "clickTransId" TEXT NOT NULL,
    "prepareId" SERIAL NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL,
    "preparedAt" TIMESTAMPTZ NOT NULL,
    "completedAt" TIMESTAMPTZ,
    "cancelledAt" TIMESTAMPTZ,

    CONSTRAINT "ClickTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OneCSyncRun" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "counts" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ,

    CONSTRAINT "OneCSyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SandboxOutbox" (
    "id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "integrationId" UUID,
    "messageId" UUID,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SandboxOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Integration_kind_status_idx" ON "Integration"("kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Integration_kind_external_active_key" ON "Integration"("kind", "externalId") WHERE ("deletedAt" IS NULL AND "externalId" IS NOT NULL);

-- CreateIndex
CREATE INDEX "WebhookInbox_status_receivedAt_idx" ON "WebhookInbox"("status", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookInbox_provider_dedupeKey_key" ON "WebhookInbox"("provider", "dedupeKey");

-- CreateIndex
CREATE INDEX "TelegramBusinessConnection_integrationId_idx" ON "TelegramBusinessConnection"("integrationId");

-- CreateIndex
CREATE INDEX "TelegramHandoff_accountRef_expiresAt_idx" ON "TelegramHandoff"("accountRef", "expiresAt");

-- CreateIndex
CREATE INDEX "TelegramHandoff_code_idx" ON "TelegramHandoff"("code");

-- CreateIndex
CREATE INDEX "TelegramHandoff_clientId_idx" ON "TelegramHandoff"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramStaffLink_chatId_key" ON "TelegramStaffLink"("chatId");

-- CreateIndex
CREATE INDEX "SmsDispatch_kind_createdAt_idx" ON "SmsDispatch"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "SmsDispatch_eskizId_idx" ON "SmsDispatch"("eskizId");

-- CreateIndex
CREATE INDEX "SmsDispatch_messageId_idx" ON "SmsDispatch"("messageId");

-- CreateIndex
CREATE INDEX "SmsDispatch_clientId_idx" ON "SmsDispatch"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "SmsDispatch_kind_ref_key" ON "SmsDispatch"("kind", "refId") WHERE (kind = ANY (ARRAY['FORM_LEAD'::text, 'ORDER_DELIVERED'::text, 'PAD_REMINDER'::text]) AND status <> 'SKIPPED'::"SmsStatus");

-- CreateIndex
CREATE UNIQUE INDEX "SmsDispatch_kind_client_day_key" ON "SmsDispatch"("kind", "clientId", "dayKey") WHERE (kind = 'TG_NOT_FOUND_LINK'::text AND status <> 'SKIPPED'::"SmsStatus");

-- CreateIndex
CREATE INDEX "Call_clientId_startedAt_idx" ON "Call"("clientId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "Call_userId_startedAt_idx" ON "Call"("userId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "Call_startedAt_idx" ON "Call"("startedAt");

-- CreateIndex
CREATE INDEX "Call_in_result_started_idx" ON "Call"("result", "startedAt") WHERE (direction = 'IN'::"CallDirection");

-- CreateIndex
CREATE UNIQUE INDEX "Call_source_externalId_key" ON "Call"("source", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "PhoneDevice_tokenHash_key" ON "PhoneDevice"("tokenHash");

-- CreateIndex
CREATE INDEX "PhoneDevice_userId_revokedAt_idx" ON "PhoneDevice"("userId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PhonePairingCode_codeHash_key" ON "PhonePairingCode"("codeHash");

-- CreateIndex
CREATE INDEX "Transcript_status_createdAt_idx" ON "Transcript"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Transcript_userId_createdAt_idx" ON "Transcript"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Transcript_clientId_idx" ON "Transcript"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Transcript_subjectType_subjectId_key" ON "Transcript"("subjectType", "subjectId");

-- CreateIndex
CREATE INDEX "AiUsage_createdAt_idx" ON "AiUsage"("createdAt");

-- CreateIndex
CREATE INDEX "AiUsage_task_createdAt_idx" ON "AiUsage"("task", "createdAt");

-- CreateIndex
CREATE INDEX "CallEvaluation_userId_createdAt_idx" ON "CallEvaluation"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "CoachDailyReport_date_idx" ON "CoachDailyReport"("date");

-- CreateIndex
CREATE UNIQUE INDEX "MetaLead_leadgenId_key" ON "MetaLead"("leadgenId");

-- CreateIndex
CREATE INDEX "MetaLead_clientId_idx" ON "MetaLead"("clientId");

-- CreateIndex
CREATE INDEX "MetaLead_createdTime_idx" ON "MetaLead"("createdTime");

-- CreateIndex
CREATE INDEX "MetaPermissionCheck_permission_checkedAt_idx" ON "MetaPermissionCheck"("permission", "checkedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PaymeTransaction_paymeId_key" ON "PaymeTransaction"("paymeId");

-- CreateIndex
CREATE INDEX "PaymeTransaction_invoiceId_state_idx" ON "PaymeTransaction"("invoiceId", "state");

-- CreateIndex
CREATE INDEX "PaymeTransaction_createTime_idx" ON "PaymeTransaction"("createTime");

-- CreateIndex
CREATE INDEX "PaymeTransaction_integrationId_paymeTime_idx" ON "PaymeTransaction"("integrationId", "paymeTime");

-- CreateIndex
CREATE UNIQUE INDEX "PaymeTransaction_invoice_active_key" ON "PaymeTransaction"("invoiceId") WHERE (state = 1);

-- CreateIndex
CREATE UNIQUE INDEX "ClickTransaction_clickTransId_key" ON "ClickTransaction"("clickTransId");

-- CreateIndex
CREATE UNIQUE INDEX "ClickTransaction_prepareId_key" ON "ClickTransaction"("prepareId");

-- CreateIndex
CREATE INDEX "ClickTransaction_invoiceId_idx" ON "ClickTransaction"("invoiceId");

-- CreateIndex
CREATE INDEX "OneCSyncRun_kind_startedAt_idx" ON "OneCSyncRun"("kind", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "SandboxOutbox_createdAt_idx" ON "SandboxOutbox"("createdAt");

