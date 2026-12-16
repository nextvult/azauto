-- MASTER, COURIER rollari, pochta va katalog (8-modul) izlari loyihadan olib tashlandi.
-- Bu rolli xodimlar o'chirilmaydi (tarix saqlansin): faolsizlantirilib, roli OPERATOR'ga
-- o'tkaziladi (enum qiymatini o'chirish uchun ular boshqa rolga o'tishi shart).
UPDATE "User" SET "isActive" = false, "role" = 'OPERATOR' WHERE "role" IN ('MASTER', 'COURIER');

-- AlterEnum
BEGIN;
CREATE TYPE "Role_new" AS ENUM ('ADMIN', 'OPERATOR', 'WHOLESALE_MANAGER');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TYPE "Role" RENAME TO "Role_old";
ALTER TYPE "Role_new" RENAME TO "Role";
DROP TYPE "public"."Role_old";
COMMIT;

-- Katalog (8-modul) olib tashlandi: CATALOG_IMAGE fayl maqsadi SYSTEM'ga o'tkaziladi.
UPDATE "File" SET "purpose" = 'SYSTEM' WHERE "purpose" = 'CATALOG_IMAGE';

-- AlterEnum
BEGIN;
CREATE TYPE "FilePurpose_new" AS ENUM ('CHAT_UPLOAD', 'INBOUND_MEDIA', 'CALL_RECORDING', 'AUTO_MESSAGE', 'PRICE_LIST', 'SHOP_BANNER', 'APK', 'SYSTEM');
ALTER TABLE "File" ALTER COLUMN "purpose" TYPE "FilePurpose_new" USING ("purpose"::text::"FilePurpose_new");
ALTER TYPE "FilePurpose" RENAME TO "FilePurpose_old";
ALTER TYPE "FilePurpose_new" RENAME TO "FilePurpose";
DROP TYPE "public"."FilePurpose_old";
COMMIT;

-- Kross-katalog ustuni va indeksi olib tashlandi.
DROP INDEX "Product_catalogNormalized_idx";
ALTER TABLE "Product" DROP COLUMN "catalogNormalized";
