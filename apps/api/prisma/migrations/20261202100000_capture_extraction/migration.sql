-- Infos extraites des posts repérés (lieu, TJM, télétravail…) et échec éventuel de la
-- création automatique de la piste.
ALTER TABLE "CapturedPost" ADD COLUMN "extraction" JSONB;
ALTER TABLE "CapturedPost" ADD COLUMN "extractedBy" TEXT;
ALTER TABLE "CapturedPost" ADD COLUMN "promoteError" TEXT;
