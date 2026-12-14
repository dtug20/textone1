import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getI18n } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/language-switcher";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("packs.title") };
}

export default async function VoicePacksPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; language?: string | string[] }>;
}) {
  const { t } = await getI18n();
  const { q, language } = await searchParams;
  const query = (typeof q === "string" ? q : q?.[0] ?? "").trim().slice(0, 100);
  const packs = await prisma.voicePack.findMany({
    where: {
      status: "PUBLISHED",
      ...(query ? { OR: [
        { name: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
      ] } : {}),
      ...(language === "vi" ? { language: { startsWith: "vi", mode: "insensitive" } } : {}),
    },
    orderBy: { publishedAt: "desc" },
    take: 40,
    select: { id: true, name: true, description: true, language: true, category: true, license: true, sizeBytes: true },
  });

  return <main className="mx-auto min-h-screen max-w-5xl space-y-8 px-5 py-10">
    <div className="flex justify-end"><LanguageSwitcher /></div>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-primary">{t("packs.eyebrow")}</p>
        <h1 className="text-3xl font-bold tracking-tight">{t("packs.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("packs.intro")}</p>
      </div>
      <Link className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" href="/voice-packs/publish">{t("packs.share")}</Link>
    </header>
    <form className="flex flex-wrap gap-3" action="/voice-packs">
      <input className="min-w-64 flex-1 rounded-lg border bg-background px-3 py-2" name="q" defaultValue={query} placeholder={t("packs.search")} aria-label={t("packs.search")} />
      <select className="rounded-lg border bg-background px-3 py-2" name="language" defaultValue={language === "vi" ? language : ""} aria-label={t("packs.language")}>
        <option value="">{t("packs.allLanguages")}</option><option value="vi">{t("packs.vietnamese")}</option>
      </select>
      <button className="rounded-lg border px-4 py-2" type="submit">{t("common.search")}</button>
    </form>
    {packs.length ? <div className="grid gap-4 sm:grid-cols-2">
      {packs.map((pack) => <Link key={pack.id} href={`/voice-packs/${pack.id}`} className="rounded-xl border p-5 transition-colors hover:bg-muted/50">
        <h2 className="text-lg font-semibold">{pack.name}</h2>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{pack.description || t("packs.defaultDescription")}</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span>{pack.language}</span><span>·</span><span>{t(`category.${pack.category}`)}</span><span>·</span><span>{pack.license}</span><span>·</span><span>{Math.ceil(pack.sizeBytes / 1024)} KB</span>
        </div>
      </Link>)}
    </div> : <p className="rounded-xl border p-8 text-center text-muted-foreground">{t("packs.empty")}</p>}
  </main>;
}
