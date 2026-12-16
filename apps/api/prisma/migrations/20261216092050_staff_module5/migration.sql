-- CreateEnum
CREATE TYPE "AttendanceKind" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "AttendanceMethod" AS ENUM ('AUTO_NETWORK', 'AUTO_LEARNED', 'AUTO_GPS', 'AUTO_ANY', 'AUTO_CLOSE', 'MANUAL_NETWORK', 'MANUAL_GPS', 'BOT_GPS', 'ADMIN');

-- CreateEnum
CREATE TYPE "ActivityKind" AS ENUM ('REQUEST', 'GPS', 'MESSAGE', 'CALL', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "ZoneReason" AS ENUM ('CONFIGURED_NETWORK', 'LEARNED_NETWORK', 'GPS', 'NO_ZONE', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "DayOffSource" AS ENUM ('SELF', 'BOT', 'ADMIN');

-- CreateEnum
CREATE TYPE "LearnReason" AS ENUM ('TWO_COMPUTERS', 'GPS_CONFIRMED');

-- CreateTable
CREATE TABLE "WorkScheduleVersion" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "validFrom" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "dailyNormMinutes" INTEGER,
    "salaryUzs" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "weeklyDaysOff" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WorkScheduleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DayOff" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "source" "DayOffSource" NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMPTZ,
    "cancelledById" UUID,

    CONSTRAINT "DayOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceMark" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "at" TIMESTAMPTZ NOT NULL,
    "kind" "AttendanceKind" NOT NULL,
    "method" "AttendanceMethod" NOT NULL,
    "deviceType" "DeviceType",
    "ip" TEXT,
    "lat" DECIMAL(9,6),
    "lng" DECIMAL(9,6),
    "accuracyM" INTEGER,
    "distanceM" INTEGER,
    "locationId" TEXT,
    "locationName" TEXT,
    "comment" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,

    CONSTRAINT "AttendanceMark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityBucket" (
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "kind" "ActivityKind" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "deviceType" "DeviceType",
    "minutes" bit(1440) NOT NULL,
    "inZone" BOOLEAN,
    "zoneReason" "ZoneReason",
    "frozen" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityBucket_pkey" PRIMARY KEY ("userId","date","kind","sourceKey")
);

-- CreateTable
CREATE TABLE "LearnedOfficeNetwork" (
    "date" DATE NOT NULL,
    "ip" TEXT NOT NULL,
    "reason" "LearnReason" NOT NULL,
    "learnedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearnedOfficeNetwork_pkey" PRIMARY KEY ("date","ip")
);

-- CreateTable
CREATE TABLE "PayrollAdjustment" (
    "userId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "profitUsd" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PayrollAdjustment_pkey" PRIMARY KEY ("userId","month")
);

-- CreateTable
CREATE TABLE "PayrollFine" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "amountUsd" DECIMAL(14,2) NOT NULL,
    "reason" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,

    CONSTRAINT "PayrollFine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollClosure" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "totalUsd" DECIMAL(14,2) NOT NULL,
    "totalUzs" DECIMAL(14,2) NOT NULL,
    "rate" DECIMAL(14,4) NOT NULL,
    "rateSource" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "closedById" UUID NOT NULL,
    "closedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" TIMESTAMPTZ,
    "deletedAt" TIMESTAMPTZ,
    "deletedById" UUID,
    "deleteReason" TEXT,

    CONSTRAINT "PayrollClosure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkScheduleVersion_userId_validFrom_key" ON "WorkScheduleVersion"("userId", "validFrom");

-- CreateIndex
CREATE INDEX "DayOff_userId_date_idx" ON "DayOff"("userId", "date");

-- CreateIndex
CREATE INDEX "DayOff_date_idx" ON "DayOff"("date");

-- CreateIndex
CREATE UNIQUE INDEX "DayOff_active_key" ON "DayOff"("userId", "date") WHERE ("cancelledAt" IS NULL);

-- CreateIndex
CREATE INDEX "AttendanceMark_userId_date_at_idx" ON "AttendanceMark"("userId", "date", "at");

-- CreateIndex
CREATE INDEX "AttendanceMark_date_idx" ON "AttendanceMark"("date");

-- CreateIndex
CREATE INDEX "ActivityBucket_date_kind_idx" ON "ActivityBucket"("date", "kind");

-- CreateIndex
CREATE INDEX "PayrollFine_userId_month_idx" ON "PayrollFine"("userId", "month");

-- CreateIndex
CREATE INDEX "PayrollClosure_month_idx" ON "PayrollClosure"("month");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollClosure_userId_month_version_key" ON "PayrollClosure"("userId", "month", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollClosure_active_key" ON "PayrollClosure"("userId", "month") WHERE (("supersededAt" IS NULL) AND ("deletedAt" IS NULL));

-- 5.3.3: modul o'rnatilganda mavjud kuzatiladigan xodimlar uchun birinchi jadval versiyasi
-- (yaratilgan kun, standart qiymatlar). Aks holda ularning hamma kunlari «ishda emas» bo'lardi.
INSERT INTO "WorkScheduleVersion" ("id", "userId", "validFrom", "active", "startTime", "endTime")
SELECT gen_random_uuid(), u.id, (u."createdAt" AT TIME ZONE tz.name)::date, true, '09:00', '19:00'
FROM "User" u,
  (SELECT COALESCE((SELECT s.value #>> '{}' FROM "Setting" s
                    WHERE s.key = 'company.timezone' AND s.scope = 'GLOBAL'), 'Asia/Tashkent') AS name) tz
WHERE u.role IN ('OPERATOR', 'WHOLESALE_MANAGER', 'MASTER', 'COURIER');

-- Faolsizlantirilgan yoki o'chirilgan xodimlar: bugundan «ishda emas».
INSERT INTO "WorkScheduleVersion" ("id", "userId", "validFrom", "active", "startTime", "endTime")
SELECT gen_random_uuid(), u.id, (now() AT TIME ZONE tz.name)::date, false, '09:00', '19:00'
FROM "User" u,
  (SELECT COALESCE((SELECT s.value #>> '{}' FROM "Setting" s
                    WHERE s.key = 'company.timezone' AND s.scope = 'GLOBAL'), 'Asia/Tashkent') AS name) tz
WHERE u.role IN ('OPERATOR', 'WHOLESALE_MANAGER', 'MASTER', 'COURIER')
  AND (NOT u."isActive" OR u."deletedAt" IS NOT NULL)
ON CONFLICT ("userId", "validFrom") DO UPDATE SET "active" = false;
