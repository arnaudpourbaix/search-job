-- AlterTable
ALTER TABLE "CapturedPost" ADD COLUMN     "pageAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pageCheckedAt" TIMESTAMP(3),
ADD COLUMN     "pageStatus" TEXT;

-- Offres d'emploi LinkedIn déjà reçues par mail : leur page sera lue, une par minute.
UPDATE "CapturedPost"
SET "pageStatus" = 'pending'
WHERE "source" = 'LinkedIn' AND "externalId" LIKE 'job:%';
