-- Jetons d'accès de l'extension navigateur (seule leur empreinte est stockée).
CREATE TABLE "ApiToken" (
    "id" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "userId" INTEGER NOT NULL,

    CONSTRAINT "ApiToken_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ApiToken_userId_idx" ON "ApiToken"("userId");
ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Posts repérés par l'extension (missions publiées dans le fil LinkedIn…).
CREATE TABLE "CapturedPost" (
    "id" SERIAL NOT NULL,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "author" TEXT,
    "authorTitle" TEXT,
    "authorUrl" TEXT,
    "text" TEXT NOT NULL,
    "keywords" TEXT[],
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dismissedAt" TIMESTAMP(3),
    "opportunityId" INTEGER,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "CapturedPost_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CapturedPost_userId_source_externalId_key" ON "CapturedPost"("userId", "source", "externalId");
CREATE INDEX "CapturedPost_userId_lastSeenAt_idx" ON "CapturedPost"("userId", "lastSeenAt");
CREATE INDEX "CapturedPost_opportunityId_idx" ON "CapturedPost"("opportunityId");
ALTER TABLE "CapturedPost" ADD CONSTRAINT "CapturedPost_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CapturedPost" ADD CONSTRAINT "CapturedPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
