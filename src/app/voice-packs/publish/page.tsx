import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getI18n } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { PublishVoicePackForm } from "./publish-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("publish.title") };
}

export default async function PublishVoicePackPage() {
  const { userId, orgId } = await auth();
  if (!userId) redirect("/sign-in");
  if (!orgId) redirect("/org-selection");
  const { t } = await getI18n();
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
    <div className="flex items-center justify-between gap-4">
      <Link href="/voice-packs" className="text-sm text-muted-foreground hover:underline">{t("publish.back")}</Link>
      <LanguageSwitcher />
    </div>
    <div><h1 className="text-3xl font-bold">{t("publish.title")}</h1><p className="mt-2 text-muted-foreground">{t("publish.intro")}</p></div>
    {voices.length ? <PublishVoicePackForm voices={voices} /> : <div className="rounded-xl border p-6 text-sm text-muted-foreground">{t("publish.noVoicesBefore")} <Link href="/voices" className="text-primary underline">{t("publish.noVoicesLink")}</Link> {t("publish.noVoicesAfter")}</div>}
    <p className="text-sm text-muted-foreground">{t("publish.licenseNote")}</p>
  </main>;
}
