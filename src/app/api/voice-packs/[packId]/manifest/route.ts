import { prisma } from "@/lib/db";
import { voicePackManifest } from "@/lib/voice-packs";

export async function GET(_request: Request, { params }: { params: Promise<{ packId: string }> }) {
  const { packId } = await params;
  const pack = await prisma.voicePack.findFirst({
    where: { id: packId, status: "PUBLISHED" },
    select: { id: true, name: true, description: true, language: true, license: true, attribution: true, sha256: true, sizeBytes: true },
  });
  if (!pack) return new Response("Not found", { status: 404 });
  return Response.json(voicePackManifest(pack), { headers: { "Cache-Control": "no-store" } });
}
