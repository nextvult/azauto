-- 8-modul (do'kon) tekshiruvi: do'kon buyurtmasidan lid aynan bir marta yaratilishi uchun.
-- leadIngestedAt ingestLead bilan bitta tranzaksiyada yoziladi.
ALTER TABLE "ShopOrder" ADD COLUMN "leadIngestedAt" TIMESTAMPTZ;
