import Link from "next/link";
import { prisma } from "@/lib/db";

export const metadata = { title: "Kho giọng cộng đồng" };

export default async function VoicePacksPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; language?: string | string[] }>;
}) {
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
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-primary">TexTone Library</p>
        <h1 className="text-3xl font-bold tracking-tight">Kho giọng cộng đồng</h1>
        <p className="mt-2 text-muted-foreground">Tìm, nghe thử và tải gói giọng để dùng với Viterbox trên máy.</p>
      </div>
      <Link className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" href="/voice-packs/publish">Chia sẻ giọng</Link>
    </header>
    <form className="flex flex-wrap gap-3" action="/voice-packs">
      <input className="min-w-64 flex-1 rounded-lg border bg-background px-3 py-2" name="q" defaultValue={query} placeholder="Tìm gói giọng" aria-label="Tìm gói giọng" />
      <select className="rounded-lg border bg-background px-3 py-2" name="language" defaultValue={language === "vi" ? language : ""} aria-label="Ngôn ngữ">
        <option value="">Tất cả ngôn ngữ</option><option value="vi">Tiếng Việt</option>
      </select>
      <button className="rounded-lg border px-4 py-2" type="submit">Tìm kiếm</button>
    </form>
    {packs.length ? <div className="grid gap-4 sm:grid-cols-2">
      {packs.map((pack) => <Link key={pack.id} href={`/voice-packs/${pack.id}`} className="rounded-xl border p-5 transition-colors hover:bg-muted/50">
        <h2 className="text-lg font-semibold">{pack.name}</h2>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{pack.description || "Voice reference pack for local synthesis"}</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span>{pack.language}</span><span>·</span><span>{pack.category}</span><span>·</span><span>{pack.license}</span><span>·</span><span>{Math.ceil(pack.sizeBytes / 1024)} KB</span>
        </div>
      </Link>)}
    </div> : <p className="rounded-xl border p-8 text-center text-muted-foreground">Không tìm thấy gói giọng đã công bố.</p>}
  </main>;
}
