-- Écart automatique des repérages sans télétravail.
ALTER TABLE "User" ADD COLUMN "requireRemote" BOOLEAN NOT NULL DEFAULT false;
