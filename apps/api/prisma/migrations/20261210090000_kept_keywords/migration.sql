-- Exceptions aux mots exclus (« Chef de projet technique » malgré « Chef de projet »).
ALTER TABLE "User" ADD COLUMN "keptKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[];
