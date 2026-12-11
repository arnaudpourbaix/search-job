-- Allocations familiales : plafonds et montant réunis dans une seule valeur annuelle « CAF ».
-- Un montant sans plafonds de la même année ne peut pas être repris : il est supprimé.
UPDATE "FinanceParameter" p
SET "key" = 'CAF',
  "value" = p."value" || jsonb_build_object(
    'monthly',
    COALESCE(
      (SELECT a."value"->'monthly' FROM "FinanceParameter" a
       WHERE a."userId" = p."userId" AND a."key" = 'CAF_AMOUNTS' AND a."year" = p."year"),
      'null'::jsonb
    )
  )
WHERE p."key" = 'CAF_CEILINGS';

DELETE FROM "FinanceParameter" WHERE "key" = 'CAF_AMOUNTS';
