-- Finances : missions, calendrier, paramètres annuels, foyer ; alertes sans piste.
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'FINANCE_PARAMETER_MISSING';
ALTER TYPE "NotificationType" ADD VALUE 'CAF_CEILING_NEAR';
ALTER TYPE "NotificationType" ADD VALUE 'CAF_CEILING_EXCEEDED';

-- DropIndex
DROP INDEX "Notification_readAt_idx";

-- AlterTable
-- Les alertes existantes appartiennent à l'utilisateur de leur piste.
ALTER TABLE "Notification" ADD COLUMN     "userId" INTEGER,
ALTER COLUMN "opportunityId" DROP NOT NULL;
UPDATE "Notification" n SET "userId" = o."userId" FROM "Opportunity" o WHERE o."id" = n."opportunityId";
ALTER TABLE "Notification" ALTER COLUMN "userId" SET NOT NULL;

-- CreateTable
CREATE TABLE "Mission" (
    "id" SERIAL NOT NULL,
    "tjm" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "role" TEXT,
    "clientSigner" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkDay" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "presence" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "WorkDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceParameter" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "FinanceParameter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Household" (
    "id" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "couple" BOOLEAN NOT NULL DEFAULT true,
    "taxParts" DOUBLE PRECISION NOT NULL,
    "cafChildren" INTEGER NOT NULL DEFAULT 0,
    "partnerIncome" INTEGER NOT NULL DEFAULT 0,
    "perDeduction" INTEGER NOT NULL DEFAULT 0,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Mission_userId_startDate_idx" ON "Mission"("userId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "WorkDay_userId_date_key" ON "WorkDay"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceParameter_userId_key_year_key" ON "FinanceParameter"("userId", "key", "year");

-- CreateIndex
CREATE UNIQUE INDEX "Household_userId_year_key" ON "Household"("userId", "year");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkDay" ADD CONSTRAINT "WorkDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceParameter" ADD CONSTRAINT "FinanceParameter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Household" ADD CONSTRAINT "Household_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
