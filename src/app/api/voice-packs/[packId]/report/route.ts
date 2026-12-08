import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { VOICE_PACK_REPORT_REASONS } from "@/lib/voice-packs";

const reportSchema = z.object({
  reason: z.enum(Object.keys(VOICE_PACK_REPORT_REASONS)),
  details: z.string().trim().max(800).optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ packId: string }> }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Bạn cần đăng nhập để báo cáo." }, { status: 401 });
  const input = reportSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Báo cáo không hợp lệ." }, { status: 400 });
  const { packId } = await params;
  const pack = await prisma.voicePack.findFirst({ where: { id: packId, status: "PUBLISHED" }, select: { id: true } });
  if (!pack) return Response.json({ error: "Không tìm thấy gói giọng." }, { status: 404 });

  await prisma.voicePackReport.createMany({
    data: { packId, reporterUserId: userId, reason: input.data.reason, details: input.data.details || null },
    skipDuplicates: true,
  });
  return new Response(null, { status: 204 });
}
