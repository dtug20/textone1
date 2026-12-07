import { prisma } from "@/lib/db";
import { getSignedAudioUrl } from "@/lib/r2";

export async function GET(request: Request, { params }: { params: Promise<{ packId: string }> }) {
  const { packId } = await params;
  const search = new URL(request.url).searchParams;
  const demo = search.get("sample") === "demo";
  const pack = await prisma.voicePack.findFirst({
    where: { id: packId, status: "PUBLISHED" },
    select: { id: true, r2ObjectKey: true, demoR2ObjectKey: true },
  });
  const key = demo ? pack?.demoR2ObjectKey : pack?.r2ObjectKey;
  if (!pack || !key) return new Response("Not found", { status: 404 });
  const range = request.headers.get("Range");
  if (range && !/^bytes=(?:\d{1,12}-\d{0,12}|-\d{1,12})$/.test(range)) {
    return new Response(null, { status: 416 });
  }
  const audio = await fetch(await getSignedAudioUrl(key), {
    ...(range && { headers: { Range: range } }),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  }).catch(() => null);
  if (!audio) return new Response("Could not read voice audio", { status: 502 });
  if (audio.status === 416) {
    const contentRange = audio.headers.get("Content-Range");
    await audio.body?.cancel();
    return new Response(null, { status: 416, headers: contentRange ? { "Content-Range": contentRange } : {} });
  }
  if (!audio.ok) return new Response("Could not read voice audio", { status: 502 });
  const headers = new Headers({
    "Content-Type": "audio/wav",
    "Content-Disposition": `${demo || search.get("preview") === "1" ? "inline" : "attachment"}; filename="${pack.id}${demo ? "-demo" : ""}.wav"`,
    "Cache-Control": "no-store",
  });
  for (const header of ["Content-Length", "Content-Range", "Accept-Ranges"]) {
    const value = audio.headers.get(header);
    if (value) headers.set(header, value);
  }
  return new Response(audio.body, { status: audio.status, headers });
}
