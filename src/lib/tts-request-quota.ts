import { prisma } from "@/lib/db";

export const TTS_REQUEST_LIMIT = 12;
const WINDOW_MS = 60_000;

/** Reserve a request before contacting a TTS worker. Database updates are atomic per organization. */
export async function reserveTtsRequest(orgId: string): Promise<boolean> {
    const now = new Date();
    const cutoff = new Date(now.getTime() - WINDOW_MS);
    await prisma.ttsRequestQuota.createMany({
        data: [{ orgId, windowStart: now, count: 0 }],
        skipDuplicates: true,
    });
    const reset = await prisma.ttsRequestQuota.updateMany({
        where: { orgId, windowStart: { lte: cutoff } },
        data: { windowStart: now, count: 1 },
    });
    if (reset.count) return true;
    const reserved = await prisma.ttsRequestQuota.updateMany({
        where: { orgId, windowStart: { gt: cutoff }, count: { lt: TTS_REQUEST_LIMIT } },
        data: { count: { increment: 1 } },
    });
    return reserved.count > 0;
}
