-- 18.12.2026, loyiha egasi qarori: Payme va Click onlayn to'lov integratsiyalari olib tashlandi.
-- 20261218160000_integrations_module9 o'zgartirilmaydi (dev bazalarda qo'llangan); bu migratsiya
-- uning Payme/Click qismini bekor qiladi.

-- Ochiq qolgan Payme/Click hisoblari endi to'lanmaydi: bekor qilinadi (to'langanlari tarix sifatida qoladi).
UPDATE "Invoice"
SET "status" = 'CANCELLED', "cancelReason" = 'PROVIDER_CANCELLED', "cancelledAt" = now(), "version" = "version" + 1
WHERE "provider" IN ('PAYME', 'CLICK') AND "status" IN ('NEW', 'PENDING');

-- Payme/Click so'rovlarining tekshiruv yozuvlari va ulanishlari.
DELETE FROM "WebhookInbox" WHERE "provider" IN ('payme', 'click');
DELETE FROM "Integration" WHERE "kind"::text IN ('PAYME', 'CLICK');

-- AlterEnum
CREATE TYPE "IntegrationKind_new" AS ENUM ('TELEGRAM_BOT', 'TELEGRAM_API_APP', 'TELEGRAM_ACCOUNT', 'META_APP', 'INSTAGRAM_ACCOUNT', 'FACEBOOK_PAGE', 'WHATSAPP', 'META_CAPI', 'SMS_ESKIZ', 'PBX', 'STT_AISHA', 'AI_CLAUDE', 'ONEC', 'FCM', 'DIGITALOCEAN');
ALTER TABLE "Integration" ALTER COLUMN "kind" TYPE "IntegrationKind_new" USING ("kind"::text::"IntegrationKind_new");
ALTER TYPE "IntegrationKind" RENAME TO "IntegrationKind_old";
ALTER TYPE "IntegrationKind_new" RENAME TO "IntegrationKind";
DROP TYPE "public"."IntegrationKind_old";

-- DropTable
DROP TABLE "ClickTransaction";

-- DropTable
DROP TABLE "PaymeTransaction";
