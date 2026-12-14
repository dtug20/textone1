ALTER TABLE "Voice" ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "SavedVoice" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "savedByUserId" TEXT NOT NULL,
    "voiceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedVoice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SavedVoice_voiceId_fkey" FOREIGN KEY ("voiceId") REFERENCES "Voice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SavedVoice_voiceId_idx" ON "SavedVoice"("voiceId");
CREATE UNIQUE INDEX "SavedVoice_orgId_voiceId_key" ON "SavedVoice"("orgId", "voiceId");
CREATE INDEX "Voice_isPublic_createdAt_idx" ON "Voice"("isPublic", "createdAt");
