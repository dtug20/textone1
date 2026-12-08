import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isVoicePackModerator } from "@/lib/voice-pack-moderation";

const moderationSchema = z.object({ action: z.enum(["hide", "dismiss"]) });

export async function POST(request: Request, { params }: { params: Promise<{ packId: string }> }) {
  const { userId } = await auth();
  if (!isVoicePackModerator(userId)) return new Response("Not found", { status: 404 });
  const input = moderationSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response("Invalid action", { status: 400 });
  const { packId } = await params;
  const hide = input.data.action === "hide";
  const found = await prisma.$transaction(async (tx) => {
    const pack = await tx.voicePack.findUnique({
      where: { id: packId },
      select: { ownerOrgId: true, ownerUserId: true, sourceVoiceId: true },
    });
    if (!pack) return false;
    if (hide) {
      // Include older duplicate publications of the same source voice.
      // Retain publicationKey (when present) to prevent immediate republishing.
      await tx.voicePack.updateMany({
        where: { ...pack, status: { in: ["PUBLISHED", "REMOVED"] } },
        data: { status: "HIDDEN" },
      });
    }
    await tx.voicePackReport.updateMany({
      where: { resolvedAt: null, ...(hide ? { pack } : { packId }) },
      data: { resolvedAt: new Date() },
    });
    return true;
  }, { isolationLevel: "Serializable" });
  return found ? new Response(null, { status: 204 }) : new Response("Not found", { status: 404 });
}
