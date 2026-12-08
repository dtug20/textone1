import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { VITERBOX_ENGINE, VOICE_PACK_DEMO_TEXT } from "@/lib/voice-packs";
import { isVoicePackModerator } from "@/lib/voice-pack-moderation";
import { env } from "@/lib/env";
import { getI18n } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { RemoveVoicePackButton } from "./remove-button";
import { VoicePackReportForm } from "./report-form";

export default async function VoicePackDetailPage({ params }: { params: Promise<{ packId: string }> }) {
  const { packId } = await params;
  const pack = await prisma.voicePack.findFirst({ where: { id: packId, status: "PUBLISHED" } });
  if (!pack) notFound();
  const { t } = await getI18n();
  const { userId, orgId } = await auth();
  const isOwner = userId === pack.ownerUserId && orgId === pack.ownerOrgId;
  const manifestUrl = `/api/voice-packs/${pack.id}/manifest`;
  const referenceUrl = `/api/voice-packs/${pack.id}/reference`;

  return <main className="mx-auto min-h-screen max-w-3xl space-y-8 px-5 py-10">
    <div className="flex items-center justify-between gap-4">
      <Link href="/voice-packs" className="text-sm text-muted-foreground hover:underline">{t("packs.back")}</Link>
      <LanguageSwitcher />
    </div>
    <header className="space-y-3">
      <h1 className="text-3xl font-bold">{pack.name}</h1>
      <p className="text-muted-foreground">{pack.description || t("packs.detailDefaultDescription")}</p>
      <div className="flex flex-wrap gap-2 text-sm"><span className="rounded bg-muted px-2 py-1">{pack.language}</span><span className="rounded bg-muted px-2 py-1">{pack.license}</span><span className="rounded bg-muted px-2 py-1">Viterbox</span></div>
    </header>
    <section className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">{t("packs.previewTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("packs.reference")}</h3>
          <audio className="w-full" controls preload="none" src={`${referenceUrl}?preview=1`} aria-label={t("packs.reference")} />
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("packs.demo")}</h3>
          {pack.demoR2ObjectKey ? <>
            <p className="text-sm text-muted-foreground">{VOICE_PACK_DEMO_TEXT}</p>
            <audio className="w-full" controls preload="none" src={`${referenceUrl}?sample=demo`} aria-label={t("packs.demo")} />
          </> : <p className="text-sm text-muted-foreground">{t("packs.noDemo")}</p>}
        </div>
      </div>
    </section>
    <section className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">{t("packs.downloadTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("packs.downloadIntro")}</p>
      <a href="/voice_packs.py" download className="inline-block text-sm font-medium text-primary underline">{t("packs.installer")}</a>
      <p className="text-sm text-muted-foreground">{t("packs.requirements")}</p>
      <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-sm">python -m pip install huggingface_hub</code>
      <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-sm">python voice_packs.py install {new URL(manifestUrl, env.APP_URL).toString()}</code>
      <code className="block overflow-x-auto rounded-lg bg-muted p-3 text-sm">python voice_packs.py synth {pack.id} --text &quot;Xin chào. Đây là bản thử giọng đọc.&quot; --output hello.wav</code>
      <p className="text-sm">{t("packs.codeRevision")} <code>{VITERBOX_ENGINE.codeRevision.slice(0, 12)}</code>. {t("packs.checkpointRevision")} <code>{VITERBOX_ENGINE.checkpointRevision.slice(0, 12)}</code>.</p>
      <div className="flex flex-wrap gap-4 text-sm text-primary"><a href={manifestUrl} download>{t("packs.downloadManifest")}</a><a href={referenceUrl} download>{t("packs.downloadWav")}</a></div>
    </section>
    <section className="space-y-2 text-sm text-muted-foreground"><h2 className="text-lg font-semibold text-foreground">{t("packs.rightsTitle")}</h2><p>{t("packs.rights")}</p></section>
    {pack.attribution && <p className="text-sm"><strong>{t("packs.attribution")}</strong> {pack.attribution}</p>}
    {userId ? <VoicePackReportForm packId={pack.id} /> :
      <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/voice-packs/${pack.id}`)}`} className="text-sm underline">{t("packs.signInToReport")}</Link>}
    {isVoicePackModerator(userId) && <p><Link className="text-sm underline" href="/voice-packs/moderation">{t("packs.moderationQueue")}</Link></p>}
    {isOwner && <RemoveVoicePackButton packId={pack.id} />}
  </main>;
}
