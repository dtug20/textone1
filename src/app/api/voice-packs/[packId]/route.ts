import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";

export async function DELETE(_request: Request, { params }: { params: Promise<{ packId: string }> }) {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) return new Response("Unauthorized", { status: 401 });
  const { packId } = await params;
  const result = await prisma.voicePack.updateMany({
    where: { id: packId, ownerOrgId: orgId, ownerUserId: userId, status: "PUBLISHED" },
    data: { status: "REMOVED", publicationKey: null },
  });
  if (!result.count) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 204 });
}
