ALTER TYPE "VoicePackStatus" ADD VALUE 'HIDDEN';

ALTER TABLE "Voice" ADD COLUMN "isWavReference" BOOLEAN;

ALTER TABLE "VoicePack"
    ADD COLUMN "attribution" TEXT,
    ADD COLUMN "publicationKey" TEXT,
    ADD COLUMN "demoR2ObjectKey" TEXT;

CREATE UNIQUE INDEX "VoicePack_publicationKey_key" ON "VoicePack"("publicationKey");

CREATE TABLE "VoicePackReport" (
    "id" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    CONSTRAINT "VoicePackReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VoicePackReport_packId_fkey" FOREIGN KEY ("packId") REFERENCES "VoicePack"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "VoicePackReport_packId_reporterUserId_key" ON "VoicePackReport"("packId", "reporterUserId");
CREATE INDEX "VoicePackReport_packId_resolvedAt_idx" ON "VoicePackReport"("packId", "resolvedAt");
