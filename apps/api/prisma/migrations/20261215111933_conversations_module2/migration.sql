-- CreateEnum
CREATE TYPE "MessageDirection" AS ENUM ('IN', 'OUT', 'INTERNAL');

-- CreateEnum
CREATE TYPE "MessageType" AS ENUM ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'FILE', 'STICKER', 'LOCATION', 'CONTACT', 'CALL', 'EVENT', 'NOTE', 'ADMIN_NOTE');

-- CreateEnum
CREATE TYPE "MessageAuthorType" AS ENUM ('USER', 'CLIENT', 'AI', 'AUTO', 'SYSTEM', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- CreateEnum
CREATE TYPE "ComposeMode" AS ENUM ('MESSAGE', 'NOTE', 'ADMIN_NOTE');

-- CreateEnum
CREATE TYPE "FileKind" AS ENUM ('IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'FILE', 'STICKER');

-- CreateEnum
CREATE TYPE "FileStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "FilePurpose" AS ENUM ('CHAT_UPLOAD', 'INBOUND_MEDIA', 'CALL_RECORDING', 'AUTO_MESSAGE', 'PRICE_LIST', 'CATALOG_IMAGE', 'SHOP_BANNER', 'APK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "FileVisibility" AS ENUM ('PRIVATE', 'PUBLIC');

-- CreateEnum
CREATE TYPE "InterventionKind" AS ENUM ('MESSAGE', 'CALL');

-- CreateEnum
CREATE TYPE "TranscriptStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "Conversation" (
    "clientId" UUID NOT NULL,
    "segment" "Segment" NOT NULL,
    "ownerId" UUID,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "activeDealId" UUID,
    "activeDealStatus" "DealStatus",
    "needsReply" BOOLEAN NOT NULL DEFAULT false,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "lastReadAt" TIMESTAMPTZ,
    "lastReadById" UUID,
    "channels" "Channel"[],
    "lastMessageId" UUID NOT NULL,
    "lastMessageAt" TIMESTAMPTZ NOT NULL,
    "lastMessageType" "MessageType" NOT NULL,
    "lastMessagePreview" TEXT NOT NULL DEFAULT '',
    "lastMessageDirection" "MessageDirection" NOT NULL,
    "lastMessageAuthorType" "MessageAuthorType" NOT NULL,
    "lastMessageChannel" "Channel",
    "lastMessageStatus" "MessageStatus",
    "lastInboundAt" TIMESTAMPTZ,
    "lastInboundPreview" TEXT,
    "lastInboundChannel" "Channel",
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "dealId" UUID,
    "segment" "Segment" NOT NULL,
    "direction" "MessageDirection" NOT NULL,
    "type" "MessageType" NOT NULL,
    "authorType" "MessageAuthorType" NOT NULL,
    "userId" UUID,
    "channel" "Channel",
    "channelAccountId" UUID,
    "identityId" UUID,
    "address" TEXT,
    "text" TEXT,
    "originalText" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "fileId" UUID,
    "replyToId" UUID,
    "forwardedFromId" UUID,
    "batchId" UUID,
    "mentions" UUID[],
    "status" "MessageStatus",
    "failReason" TEXT,
    "failDetail" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT,
    "templateId" UUID,
    "interventionId" UUID,
    "ownerIdAtReceive" UUID,
    "purpose" TEXT,
    "ownerIdAtSend" UUID,
    "starredAt" TIMESTAMPTZ,
    "starredById" UUID,
    "occurredAt" TIMESTAMPTZ NOT NULL,
    "sentAt" TIMESTAMPTZ,
    "deliveredAt" TIMESTAMPTZ,
    "readAt" TIMESTAMPTZ,
    "failedAt" TIMESTAMPTZ,
    "editedAt" TIMESTAMPTZ,
    "clientDeletedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageExternalRef" (
    "id" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "channelAccountId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "part" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageExternalRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageTranscript" (
    "messageId" UUID NOT NULL,
    "status" "TranscriptStatus" NOT NULL,
    "text" TEXT,
    "analysis" TEXT,
    "provider" TEXT,
    "error" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MessageTranscript_pkey" PRIMARY KEY ("messageId")
);

-- CreateTable
CREATE TABLE "File" (
    "id" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "previewKey" TEXT,
    "originalName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "kind" "FileKind" NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationSec" INTEGER,
    "status" "FileStatus" NOT NULL DEFAULT 'READY',
    "purpose" "FilePurpose" NOT NULL,
    "visibility" "FileVisibility" NOT NULL DEFAULT 'PRIVATE',
    "ownerType" TEXT,
    "ownerId" UUID,
    "clientId" UUID,
    "uploadedById" UUID,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,

    CONSTRAINT "File_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageDraft" (
    "userId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "mode" "ComposeMode" NOT NULL DEFAULT 'MESSAGE',
    "text" TEXT NOT NULL DEFAULT '',
    "replyToId" UUID,
    "fileIds" UUID[],
    "targetKey" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MessageDraft_pkey" PRIMARY KEY ("userId","clientId")
);

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "id" UUID NOT NULL,
    "segment" "Segment",
    "command" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "textUz" TEXT NOT NULL DEFAULT '',
    "textRu" TEXT NOT NULL DEFAULT '',
    "channels" "Channel"[],
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Intervention" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "kind" "InterventionKind" NOT NULL,
    "localDate" DATE NOT NULL,
    "reasonCode" TEXT,
    "comment" TEXT,
    "reasonGivenAt" TIMESTAMPTZ,
    "firstMessageId" UUID,
    "firstText" TEXT,
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "callId" TEXT,
    "callDurationSec" INTEGER,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Intervention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelAccount" (
    "id" UUID NOT NULL,
    "channel" "Channel" NOT NULL,
    "name" TEXT NOT NULL,
    "externalAccountId" TEXT,
    "leadSourceId" UUID,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "integrationId" UUID,
    "config" JSONB NOT NULL DEFAULT '{}',
    "lastEventAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "deletedAt" TIMESTAMPTZ,

    CONSTRAINT "ChannelAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Conversation_list_idx" ON "Conversation"("segment", "needsReply" DESC, "lastMessageAt" DESC, "clientId" DESC) WHERE (NOT "isDeleted");

-- CreateIndex
CREATE INDEX "Conversation_owner_list_idx" ON "Conversation"("segment", "ownerId", "needsReply" DESC, "lastMessageAt" DESC, "clientId" DESC) WHERE (NOT "isDeleted");

-- CreateIndex
CREATE INDEX "Conversation_needs_reply_idx" ON "Conversation"("segment", "ownerId") WHERE ("needsReply" AND (NOT "isDeleted"));

-- CreateIndex
CREATE INDEX "Conversation_unsorted_idx" ON "Conversation"("segment") WHERE ("activeDealStatus" = 'UNSORTED'::"DealStatus") AND ("ownerId" IS NULL) AND (NOT "isDeleted");

-- CreateIndex
CREATE INDEX "Conversation_unread_idx" ON "Conversation"("segment", "ownerId") WHERE ("unreadCount" > 0) AND (NOT "isDeleted");

-- CreateIndex
CREATE INDEX "Conversation_channels_idx" ON "Conversation" USING GIN ("channels");

-- CreateIndex
CREATE INDEX "Conversation_lastMessageDirection_lastMessageAt_idx" ON "Conversation"("lastMessageDirection", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_idempotencyKey_key" ON "Message"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Message_clientId_occurredAt_id_idx" ON "Message"("clientId", "occurredAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Message_identityId_direction_occurredAt_idx" ON "Message"("identityId", "direction", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "Message_dealId_idx" ON "Message"("dealId");

-- CreateIndex
CREATE INDEX "Message_batchId_idx" ON "Message"("batchId");

-- CreateIndex
CREATE INDEX "Message_userId_createdAt_idx" ON "Message"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Message_owner_at_receive_idx" ON "Message"("ownerIdAtReceive", "createdAt") WHERE (direction = 'IN'::"MessageDirection");

-- CreateIndex
CREATE INDEX "Message_createdAt_brin" ON "Message" USING BRIN ("createdAt");

-- CreateIndex
CREATE INDEX "Message_queued_idx" ON "Message"("status", "createdAt") WHERE (status = 'QUEUED'::"MessageStatus");

-- CreateIndex
CREATE INDEX "Message_starred_idx" ON "Message"("clientId", "starredAt") WHERE ("starredAt" IS NOT NULL);

-- CreateIndex
CREATE INDEX "MessageExternalRef_messageId_idx" ON "MessageExternalRef"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageExternalRef_channelAccountId_externalId_key" ON "MessageExternalRef"("channelAccountId", "externalId");

-- CreateIndex
CREATE INDEX "File_clientId_createdAt_idx" ON "File"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "File_status_createdAt_idx" ON "File"("status", "createdAt");

-- CreateIndex
CREATE INDEX "File_ownerType_ownerId_idx" ON "File"("ownerType", "ownerId");

-- CreateIndex
CREATE INDEX "MessageDraft_clientId_idx" ON "MessageDraft"("clientId");

-- CreateIndex
CREATE INDEX "MessageTemplate_segment_position_idx" ON "MessageTemplate"("segment", "position");

-- CreateIndex
CREATE INDEX "MessageTemplate_command_idx" ON "MessageTemplate"("command");

-- CreateIndex
CREATE INDEX "Intervention_createdAt_idx" ON "Intervention"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "Intervention_ownerId_createdAt_idx" ON "Intervention"("ownerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Intervention_userId_createdAt_idx" ON "Intervention"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Intervention_clientId_createdAt_idx" ON "Intervention"("clientId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Intervention_userId_clientId_ownerId_localDate_kind_key" ON "Intervention"("userId", "clientId", "ownerId", "localDate", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelAccount_integrationId_key" ON "ChannelAccount"("integrationId");

-- CreateIndex
CREATE INDEX "ChannelAccount_channel_isActive_idx" ON "ChannelAccount"("channel", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelAccount_channel_external_active_key" ON "ChannelAccount"("channel", "externalAccountId") WHERE ("deletedAt" IS NULL);

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageExternalRef" ADD CONSTRAINT "MessageExternalRef_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTranscript" ADD CONSTRAINT "MessageTranscript_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- =====================================================================
-- 2.4.4: `Conversation` qatorini `Client` va `Deal` bilan sinxronlash (S.1.2 istisnosi:
-- trigger 1-modul jadvallarini faqat o'qiydi va faqat 2-modul jadvaliga yozadi).
-- Qator birinchi IN/OUT xabarda paydo bo'ladi (2.4.3); u yo'q bo'lsa triggerlar hech narsa qilmaydi.
-- =====================================================================

-- Faol murojaat (noyob qisman indeks bo'yicha) → activeDealId, activeDealStatus, needsReply.
CREATE OR REPLACE FUNCTION conversation_refresh_deal(p_client uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_id uuid;
  v_status "DealStatus";
  v_needs boolean;
BEGIN
  SELECT d.id, d.status, d."needsReply" INTO v_id, v_status, v_needs
  FROM "Deal" d
  WHERE d."clientId" = p_client AND d.status IN ('UNSORTED', 'OPEN', 'SPAM')
  LIMIT 1;
  UPDATE "Conversation" c
  SET "activeDealId" = v_id,
      "activeDealStatus" = v_status,
      "needsReply" = COALESCE(v_needs, false),
      "updatedAt" = now()
  WHERE c."clientId" = p_client
    AND (c."activeDealId" IS DISTINCT FROM v_id
      OR c."activeDealStatus" IS DISTINCT FROM v_status
      OR c."needsReply" IS DISTINCT FROM COALESCE(v_needs, false));
END $$;

CREATE OR REPLACE FUNCTION conversation_deal_trigger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM conversation_refresh_deal(NEW."clientId");
  END IF;
  -- Birlashtirishda eski va yangi `clientId` ikkalasi yangilanadi.
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD."clientId" IS DISTINCT FROM NEW."clientId") THEN
    PERFORM conversation_refresh_deal(OLD."clientId");
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER conversation_deal_sync
AFTER INSERT OR UPDATE OF status, "needsReply", "clientId" OR DELETE ON "Deal"
FOR EACH ROW EXECUTE FUNCTION conversation_deal_trigger();

-- Mas'ul, segment va savat → ko'rish huquqi (2.5.1).
CREATE OR REPLACE FUNCTION conversation_client_trigger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Conversation"
  SET segment = NEW.segment,
      "ownerId" = NEW."ownerId",
      "isDeleted" = NEW."deletedAt" IS NOT NULL,
      "updatedAt" = now()
  WHERE "clientId" = NEW.id;
  RETURN NULL;
END $$;

CREATE TRIGGER conversation_client_sync
AFTER UPDATE OF "ownerId", segment, "deletedAt" ON "Client"
FOR EACH ROW
WHEN (OLD."ownerId" IS DISTINCT FROM NEW."ownerId"
   OR OLD.segment IS DISTINCT FROM NEW.segment
   OR (OLD."deletedAt" IS NULL) <> (NEW."deletedAt" IS NULL))
EXECUTE FUNCTION conversation_client_trigger();
