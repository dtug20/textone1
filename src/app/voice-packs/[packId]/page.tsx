import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { VITERBOX_ENGINE, VOICE_PACK_DEMO_TEXT } from "@/lib/voice-packs";
import { isVoicePackModerator } from "@/lib/voice-pack-moderation";
import { env } from "@/lib/env";
import { RemoveVoicePackButton } from "./remove-button";
import { VoicePackReportForm } from "./report-form";

export default async function VoicePackDetailPage({ params }: { params: Promise<{ packId: string }> }) {
  const { packId } = await params;
  const pack = await prisma.voicePack.findFirst({ where: { id: packId, status: "PUBLISHED" } });
  if (!pack) notFound();
  const { userId, orgId } = await auth();
  const isOwner = userId === pack.ownerUserId && orgId === pack.ownerOrgId;
  const manifestUrl = `/api/voice-packs/${pack.id}/manifest`;
  const referenceUrl = `/api/voice-packs/${pack.id}/reference`;

  return <main className="mx-auto min-h-screen max-w-3xl space-y-8 px-5 py-10">
    <Link href="/voice-packs" className="text-sm text-muted-foreground hover:underline">← All voice packs</Link>
    <header className="space-y-3">
      <h1 className="text-3xl font-bold">{pack.name}</h1>
      <p className="text-muted-foreground">{pack.description || "A voice reference for local text to speech."}</p>
      <div className="flex flex-wrap gap-2 text-sm"><span className="rounded bg-muted px-2 py-1">{pack.language}</span><span className="rounded bg-muted px-2 py-1">{pack.license}</span><span className="rounded bg-muted px-2 py-1">Viterbox</span></div>
    </header>
    <section className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">Nghe giọng trước khi tải</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Bản thu tham chiếu</h3>
          <audio className="w-full" controls preload="none" src={`${referenceUrl}?preview=1`} aria-label="Bản thu tham chiếu" />
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Bản đọc thử do người đăng cung cấp</h3>
          {pack.demoR2ObjectKey ? <>
            <p className="text-sm text-muted-foreground">{VOICE_PACK_DEMO_TEXT}</p>
            <audio className="w-full" controls preload="none" src={`${referenceUrl}?sample=demo`} aria-label="Bản đọc thử" />
          </> : <p className="text-sm text-muted-foreground">Gói này chưa có bản đọc thử.</p>}
        </div>
      </div>
    </section>
    <section className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">Download and run locally</h2>
      <p className="text-sm text-muted-foreground">The model is installed once. Additional compatible voices download only their reference file.</p>
      <a href="/voice_packs.py" download className="inline-block text-sm font-medium text-primary underline">Download the local installer (Python)</a>
      <p className="text-sm text-muted-foreground">Requires Python 3.10+, Git and Viterbox dependencies. Install the model dependencies shown in the upstream README after the first download.</p>
      <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-sm">python -m pip install huggingface_hub</code>
      <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-sm">python voice_packs.py install {new URL(manifestUrl, env.APP_URL).toString()}</code>
      <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-sm">python voice_packs.py synth {pack.id} --text &quot;Xin chào. Đây là bản thử giọng đọc.&quot; --output hello.wav</code>
      <p className="text-sm">Engine code revision: <code>{VITERBOX_ENGINE.codeRevision.slice(0, 12)}</code>. Checkpoint revision: <code>{VITERBOX_ENGINE.checkpointRevision.slice(0, 12)}</code>.</p>
      <div className="flex flex-wrap gap-4 text-sm text-primary"><a href={manifestUrl} download>Download manifest</a><a href={referenceUrl} download>Download WAV</a></div>
    </section>
    <section className="space-y-2 text-sm text-muted-foreground"><h2 className="text-lg font-semibold text-foreground">Usage rights</h2><p>The Viterbox code is licensed CC BY-NC 4.0. Review both the model terms and the voice license before use. A removed pack cannot be downloaded again, but existing local copies remain with their holders.</p></section>
    {pack.attribution && <p className="text-sm"><strong>Ghi công:</strong> {pack.attribution}</p>}
    {userId ? <VoicePackReportForm packId={pack.id} /> :
      <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/voice-packs/${pack.id}`)}`} className="text-sm underline">Đăng nhập để báo cáo</Link>}
    {isVoicePackModerator(userId) && <p><Link className="text-sm underline" href="/voice-packs/moderation">Hàng đợi báo cáo</Link></p>}
    {isOwner && <RemoveVoicePackButton packId={pack.id} />}
  </main>;
}
