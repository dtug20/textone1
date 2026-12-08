CREATE TYPE "VoicePackStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'REMOVED');
ALTER TABLE "Voice" ADD COLUMN "createdByUserId" TEXT;

CREATE TABLE "VoicePack" (
    "id" TEXT NOT NULL,
    "ownerOrgId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "sourceVoiceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "language" TEXT NOT NULL,
    "category" "VoiceCategory" NOT NULL,
    "license" TEXT NOT NULL,
    "status" "VoicePackStatus" NOT NULL DEFAULT 'DRAFT',
    "r2ObjectKey" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "contentType" TEXT NOT NULL,
    "consentAcceptedAt" TIMESTAMP(3) NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VoicePack_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VoicePack_status_publishedAt_idx" ON "VoicePack"("status", "publishedAt");
CREATE INDEX "VoicePack_ownerOrgId_createdAt_idx" ON "VoicePack"("ownerOrgId", "createdAt");
