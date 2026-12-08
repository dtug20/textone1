import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { isVoicePackModerator } from "@/lib/voice-pack-moderation";
import { VOICE_PACK_REPORT_REASONS } from "@/lib/voice-packs";
import { getI18n } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ModerationButtons } from "./moderation-buttons";

export default async function VoicePackModerationPage() {
  const { userId } = await auth();
  if (!isVoicePackModerator(userId)) notFound();
  const { t } = await getI18n();

  const packs = await prisma.voicePack.findMany({
    where: { status: { in: ["PUBLISHED", "REMOVED"] }, reports: { some: { resolvedAt: null } } },
    orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
    take: 40,
    select: {
      id: true, name: true, status: true, publishedAt: true,
      _count: { select: { reports: { where: { resolvedAt: null } } } },
      reports: {
        where: { resolvedAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
        select: { id: true, reason: true, details: true },
      },
    },
  });
  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-10">
    <div className="flex items-center justify-between gap-4">
      <Link href="/voice-packs" className="text-sm underline">{t("packs.moderationBack")}</Link>
      <LanguageSwitcher />
    </div>
    <h1 className="text-3xl font-bold">{t("packs.moderationTitle")}</h1>
    {!packs.length && <p className="text-muted-foreground">{t("packs.noReports")}</p>}
    {packs.map((pack) => <article key={pack.id} className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">{pack.name}</h2>
      <p className="text-sm text-muted-foreground">{t("packs.openReports", { count: pack._count.reports })} · {pack.status === "PUBLISHED" ?
        <Link className="underline" href={`/voice-packs/${pack.id}`}>{t("packs.viewPack")}</Link> : t("packs.ownerRemoved")}</p>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        {pack.reports.map((report) => <li key={report.id}>
          <strong>{report.reason in VOICE_PACK_REPORT_REASONS
            ? t(`packs.reportReason.${report.reason as keyof typeof VOICE_PACK_REPORT_REASONS}`)
            : report.reason}</strong>
          {report.details && <p className="whitespace-pre-wrap break-words">{report.details}</p>}
        </li>)}
      </ul>
      <ModerationButtons packId={pack.id} />
    </article>)}
  </main>;
}
