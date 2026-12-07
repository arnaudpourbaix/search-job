-- Mots-clés qui écartent d'office un repérage.
ALTER TABLE "User" ADD COLUMN "excludedKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[];
