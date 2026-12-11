-- Allocations familiales : un seul montant mensuel au taux plein, celui du foyer.
-- Les montants par nombre d'enfants sont convertis avec les enfants du foyer le plus
-- récent (2 à défaut).
UPDATE "FinanceParameter" p
SET "value" = jsonb_build_object(
  'monthly',
  CASE
    WHEN c.children <= 2 THEN (p."value"->>'twoChildren')::float
    ELSE (p."value"->>'threeChildren')::float
      + (c.children - 3) * (p."value"->>'perExtraChild')::float
  END
)
FROM (
  SELECT u."id" AS "userId",
    COALESCE(
      (SELECT h."cafChildren" FROM "Household" h WHERE h."userId" = u."id" ORDER BY h."year" DESC LIMIT 1),
      2
    ) AS children
  FROM "User" u
) c
WHERE c."userId" = p."userId"
  AND p."key" = 'CAF_AMOUNTS'
  AND p."value" ? 'twoChildren';
