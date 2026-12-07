-- Tri des repérages par temps de trajet en transports en commun depuis l'adresse de départ.
ALTER TABLE "User" ADD COLUMN "maxTransitMinutes" INTEGER;
ALTER TABLE "CapturedPost" ADD COLUMN "dismissReason" TEXT;
ALTER TABLE "CapturedPost" ADD COLUMN "transitMinutes" INTEGER;

-- Temps de trajet déjà calculés (un appel à Google Routes par couple départ / lieu).
CREATE TABLE "TransitTime" (
    "id" SERIAL NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "minutes" INTEGER,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "TransitTime_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TransitTime_userId_origin_destination_key" ON "TransitTime"("userId", "origin", "destination");

ALTER TABLE "TransitTime" ADD CONSTRAINT "TransitTime_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
