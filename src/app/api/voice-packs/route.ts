import { createHash, randomUUID } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import { parseBuffer } from "music-metadata";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { deleteAudio, getSignedAudioUrl, uploadAudio } from "@/lib/r2";
import { isVoicePackWav, VOICE_PACK_DEMO_MAX_BYTES, VOICE_PACK_LICENSES } from "@/lib/voice-packs";

const inputSchema = z.object({
  voiceId: z.string().min(1),
  license: z.enum(VOICE_PACK_LICENSES),
  consent: z.literal(true),
  attribution: z.string().trim().max(200).optional(),
  demoBase64: z.string().max(4 * Math.ceil(VOICE_PACK_DEMO_MAX_BYTES / 3)).optional(),
}).refine(({ license, attribution }) => license === "CC0-1.0" || Boolean(attribution), {
  path: ["attribution"],
  message: "Add the credit to display for this license.",
});

function existingResponse(pack: { id: string; status: string }) {
  if (pack.status === "PUBLISHED") return Response.json({ id: pack.id, reused: true });
  return Response.json({ error: "This voice was hidden by a moderator." }, { status: 409 });
}

export async function POST(request: Request) {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) return Response.json({ error: "Sign in and select an organization" }, { status: 401 });

  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid publication request" }, { status: 400 });

  const voice = await prisma.voice.findFirst({
    where: { id: parsed.data.voiceId, orgId, createdByUserId: userId, variant: "CUSTOM" },
    select: { id: true, name: true, description: true, language: true, category: true, r2ObjectKey: true },
  });
  if (!voice?.r2ObjectKey) return Response.json({ error: "Voice not found" }, { status: 404 });
  if (!/^vi(?:-|$)/i.test(voice.language)) {
    return Response.json({ error: "This first local runner supports Vietnamese voices only" }, { status: 422 });
  }

  const identity = { ownerOrgId: orgId, ownerUserId: userId, sourceVoiceId: voice.id };
  const publicationKey = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
  const findExisting = (db: Pick<typeof prisma, "voicePack"> = prisma) => db.voicePack.findFirst({
    where: { ...identity, status: { in: ["PUBLISHED", "HIDDEN"] } },
    orderBy: [{ status: "desc" }, { publishedAt: "desc" }],
    select: { id: true, status: true },
  });
  const existing = await findExisting();
  if (existing) return existingResponse(existing);

  let demo: Buffer | null = null;
  if (parsed.data.demoBase64 !== undefined) {
    try {
      demo = Buffer.from(parsed.data.demoBase64, "base64");
      if (demo.length > VOICE_PACK_DEMO_MAX_BYTES || !isVoicePackWav(demo) ||
          demo.toString("base64") !== parsed.data.demoBase64) throw new Error("Invalid WAV");
      const { format } = await parseBuffer(demo, { mimeType: "audio/wav" }, { duration: true });
      if (!(format.duration && format.duration >= 0.5 && format.duration <= 20)) throw new Error("Invalid duration");
    } catch {
      return Response.json({ error: "The demo must be a WAV of 0.5–20 seconds and at most 1 MB." }, { status: 422 });
    }
  }

  let buffer: Buffer;
  try {
    const audio = await fetch(await getSignedAudioUrl(voice.r2ObjectKey), { signal: AbortSignal.timeout(15_000) });
    if (!audio.ok) throw new Error("Voice audio unavailable");
    buffer = Buffer.from(await audio.arrayBuffer());
  } catch {
    return Response.json({ error: "Could not read voice audio" }, { status: 502 });
  }
  if (buffer.length > 20 * 1024 * 1024 || !isVoicePackWav(buffer)) {
    return Response.json({ error: "Only WAV voices up to 20 MB can be published" }, { status: 422 });
  }

  const id = randomUUID();
  const r2ObjectKey = `voice-packs/${id}/reference.wav`;
  const demoR2ObjectKey = demo ? `voice-packs/${id}/demo.wav` : null;
  const cleanUp = () => Promise.allSettled(
    (demoR2ObjectKey ? [r2ObjectKey, demoR2ObjectKey] : [r2ObjectKey]).map((key) => deleteAudio(key)),
  );
  try {
    await uploadAudio({ buffer, key: r2ObjectKey, contentType: "audio/wav" });
    if (demo && demoR2ObjectKey) await uploadAudio({ buffer: demo, key: demoR2ObjectKey, contentType: "audio/wav" });
  } catch {
    await cleanUp();
    return Response.json({ error: "Could not upload voice pack audio" }, { status: 502 });
  }

  try {
    const winner = await prisma.$transaction(async (tx) => {
      const current = await findExisting(tx);
      if (current) return current;
      await tx.voicePack.create({
        data: {
          ...identity, id, publicationKey, r2ObjectKey, demoR2ObjectKey,
          name: voice.name, description: voice.description, language: voice.language, category: voice.category,
          license: parsed.data.license, attribution: parsed.data.attribution || null, consentAcceptedAt: new Date(),
          sha256: createHash("sha256").update(buffer).digest("hex"),
          sizeBytes: buffer.length, contentType: "audio/wav", status: "PUBLISHED", publishedAt: new Date(),
        },
      });
      return null;
    }, { isolationLevel: "Serializable" });
    if (winner) {
      await cleanUp();
      return existingResponse(winner);
    }
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    try {
      // Check whether our write committed before deleting anything. A racing
      // publication has different keys, so cleanup never touches its files.
      const written = await prisma.voicePack.findUnique({ where: { id }, select: { id: true, status: true } });
      if (written) {
        if (written.status === "REMOVED") return Response.json({ error: "This voice pack was already removed." }, { status: 409 });
        return existingResponse(written);
      }
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (code === "P2002" || code === "P2034") await cleanUp();
      const winner = await findExisting();
      if (winner) return existingResponse(winner);
    } catch {
      // An unavailable database leaves the outcome unknown; keep our files.
    }
    return Response.json({ error: "Could not publish voice pack; please retry." }, { status: 500 });
  }
}
