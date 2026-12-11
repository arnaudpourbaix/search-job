-- Montants des allocations familiales : seul le taux plein est gardé (les montants
-- modulés en sont la moitié et le quart, calculés par l'application).
UPDATE "FinanceParameter"
SET "value" = jsonb_build_object(
  'twoChildren', "value"->'twoChildren'->0,
  'threeChildren', "value"->'threeChildren'->0,
  'perExtraChild', "value"->'perExtraChild'->0
)
WHERE "key" = 'CAF_AMOUNTS' AND jsonb_typeof("value"->'twoChildren') = 'array';
