import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { PublishVoicePackForm } from "./publish-form";

export const metadata = { title: "Publish a voice pack" };

export default async function PublishVoicePackPage() {
  const { userId, orgId } = await auth();
  if (!userId) redirect("/sign-in");
  if (!orgId) redirect("/org-selection");
  const voices = await prisma.voice.findMany({
    where: {
      variant: "CUSTOM", orgId, createdByUserId: userId, r2ObjectKey: { not: null },
      AND: [
        { OR: [{ language: { equals: "vi", mode: "insensitive" } }, { language: { startsWith: "vi-", mode: "insensitive" } }] },
        { OR: [{ isWavReference: true }, { isWavReference: null }] },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, language: true, isWavReference: true },
  });

  return <main className="mx-auto min-h-screen max-w-2xl space-y-8 px-5 py-10">
    <Link href="/voice-packs" className="text-sm text-muted-foreground hover:underline">← Voice packs</Link>
    <div><h1 className="text-3xl font-bold">Publish a voice pack</h1><p className="mt-2 text-muted-foreground">Publish a WAV voice reference that others can download and use locally with Viterbox.</p></div>
    {voices.length ? <PublishVoicePackForm voices={voices} /> : <div className="rounded-xl border p-6 text-sm text-muted-foreground">Chưa có giọng tiếng Việt do bạn tạo. <Link href="/voices" className="text-primary underline">Tạo một giọng WAV</Link> trước. Giọng nhóm cũ chưa ghi nhận người tạo vẫn được giữ riêng tư.</div>}
    <p className="text-sm text-muted-foreground">Viterbox code is licensed CC BY-NC 4.0. Check its terms before using the model. The voice license you select describes rights you grant to the voice recording; it does not change the model license.</p>
  </main>;
}
