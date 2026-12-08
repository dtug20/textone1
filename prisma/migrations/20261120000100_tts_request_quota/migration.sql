CREATE TABLE "TtsRequestQuota" (
    "orgId" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "TtsRequestQuota_pkey" PRIMARY KEY ("orgId")
);
