-- Le type d'intermédiaire est porté par l'entreprise, plus par chaque piste.
ALTER TABLE "Company" ADD COLUMN "intermediaryType" TEXT;

-- Reprise : le type le plus utilisé sur ses pistes ; à égalité, le plus récent.
UPDATE "Company" c SET "intermediaryType" = t."intermediaryType"
FROM (
  SELECT DISTINCT ON ("intermediaryId") "intermediaryId", "intermediaryType"
  FROM "Opportunity"
  WHERE "intermediaryId" IS NOT NULL AND "intermediaryType" IS NOT NULL
  GROUP BY "intermediaryId", "intermediaryType"
  ORDER BY "intermediaryId", COUNT(*) DESC, MAX("updatedAt") DESC
) t
WHERE t."intermediaryId" = c."id";

ALTER TABLE "Opportunity" DROP COLUMN "intermediaryType";

-- Un contact peut n'avoir qu'un email ou un téléphone.
ALTER TABLE "Contact" ALTER COLUMN "name" DROP NOT NULL;
