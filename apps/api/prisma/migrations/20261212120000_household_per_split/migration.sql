-- PER par déclarant : celui saisi jusqu'ici devient celui du gérant.
ALTER TABLE "Household" RENAME COLUMN "perDeduction" TO "perSelf";
ALTER TABLE "Household" ADD COLUMN "perPartner" INTEGER NOT NULL DEFAULT 0;
