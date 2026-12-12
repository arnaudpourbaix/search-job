-- Année en entreprise individuelle (bénéfice déclaré) et réductions d'impôt.
ALTER TABLE "Household" ADD COLUMN "selfEmployedIncome" INTEGER;
ALTER TABLE "Household" ADD COLUMN "taxReductions" INTEGER NOT NULL DEFAULT 0;
