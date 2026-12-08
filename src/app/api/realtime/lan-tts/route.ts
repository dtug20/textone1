import { z } from "zod";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { deleteAudio, uploadAudio } from "@/lib/r2";
import { detectLanguage } from "@/lib/language-detection";
import { TEXT_MAX_LENGTH } from "@/features/text-to-speech/data/constants";
import { reserveTtsRequest } from "@/lib/tts-request-quota";

export const runtime = "nodejs";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

const inputSchema = z.object({
    text: z.string().trim().min(1).max(TEXT_MAX_LENGTH),
    voiceId: z.string().min(1),
    temperature: z.number().min(0).max(2).default(0.8),
    topP: z.number().min(0).max(1).default(0.95),
    topK: z.number().min(1).max(10000).default(1000),
    repetitionPenalty: z.number().min(1).max(2).default(1.2),
});

function spokenPieces(text: string) {
    const limit = 900;
    const pieces: string[] = [];
    let rest = text.trim();
    while (rest.length > limit) {
        const cut = Math.max(rest.lastIndexOf("\n", limit), rest.lastIndexOf(". ", limit), rest.lastIndexOf(" ", limit));
        const at = cut > 0 ? cut : limit;
        pieces.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(rest);
    return pieces;
}

function joinWav(parts: Buffer[]) {
    if (parts.length === 1) return parts[0];
    const body = Buffer.concat(parts.map(part => part.subarray(44)));
    const header = Buffer.from(parts[0].subarray(0, 44));
    header.writeUInt32LE(36 + body.length, 4);
    header.writeUInt32LE(body.length, 40);
    return Buffer.concat([header, body]);
}

export async function POST(request: Request) {
    const { userId, orgId } = await auth();
    if (!userId || !orgId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) {
        return Response.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
    }
    try {
        const parsed = inputSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
            return Response.json({ error: "Invalid request payload" }, { status: 400, headers: NO_STORE });
        }
        const input = parsed.data;
        const voice = await prisma.voice.findFirst({
            where: { id: input.voiceId, OR: [{ variant: "SYSTEM" }, { variant: "CUSTOM", orgId }] },
            select: { id: true, name: true, language: true },
        });
        if (!voice) {
            return Response.json({ error: "Voice not found" }, { status: 404, headers: NO_STORE });
        }
        // Piper has one resident voice per language. Never substitute it for an arbitrary selected voice.
        if (!env.FAST_TTS_VOICE_ID || voice.id !== env.FAST_TTS_VOICE_ID) {
            return Response.json({ error: "Selected voice is not available on fast TTS" }, { status: 409, headers: NO_STORE });
        }
        if (!env.FAST_TTS_API_URL) {
            return Response.json({ error: "Fast TTS is not configured" }, { status: 503, headers: NO_STORE });
        }
        if (!await reserveTtsRequest(orgId)) {
            return Response.json({ error: "Too many TTS requests" }, { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } });
        }

        const detectedLang = detectLanguage(input.text);
        const useVi = voice.language.toLowerCase().startsWith("vi");
        const language = useVi ? "vi" : "en";
        const lengthScale = useVi ? 0.76 : 0.92;
        const fastTts = env.FAST_TTS_API_URL.replace(/\/$/, "");

        const wavs: Buffer[] = [];
        const signal = AbortSignal.timeout(45_000);
        try {
            for (const piece of spokenPieces(input.text)) {
                const res = await fetch(`${fastTts}/synthesize`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "x-api-key": env.CHATTERBOX_API_KEY },
                    body: JSON.stringify({ text: piece, length_scale: lengthScale, language }),
                    redirect: "error",
                    signal,
                });
                if (!res.ok) {
                    await res.body?.cancel();
                    throw new Error("Piper request failed");
                }
                const wav = Buffer.from(await res.arrayBuffer());
                if (wav.length <= 44 || wav.toString("ascii", 0, 4) !== "RIFF" ||
                    wav.toString("ascii", 8, 16) !== "WAVEfmt " ||
                    wav.toString("ascii", 36, 40) !== "data" ||
                    wav.readUInt32LE(40) !== wav.length - 44 ||
                    (wavs.length && !wav.subarray(12, 36).equals(wavs[0].subarray(12, 36)))) {
                    return Response.json({ error: "LAN TTS returned invalid audio" }, { status: 502, headers: NO_STORE });
                }
                wavs.push(wav);
            }
        } catch {
            return Response.json({ error: "TTS unavailable" }, { status: 502, headers: NO_STORE });
        }

        const buffer = joinWav(wavs);

        const generation = await prisma.generation.create({
            data: {
                orgId,
                text: input.text,
                voiceName: voice.name,
                voiceId: voice.id,
                engine: "piper-lan",
                detectedLang,
                temperature: input.temperature,
                topP: input.topP,
                topK: input.topK,
                repetitionPenalty: input.repetitionPenalty,
            },
            select: { id: true },
        });

        const r2ObjectKey = `generations/orgs/${orgId}/${generation.id}`;
        try {
            await uploadAudio({ buffer, key: r2ObjectKey });
            await prisma.generation.update({
                where: { id: generation.id },
                data: { r2ObjectKey },
            });
        } catch {
            await Promise.allSettled([
                prisma.generation.delete({ where: { id: generation.id } }),
                deleteAudio(r2ObjectKey),
            ]);
            throw new Error("Failed to store audio");
        }

        return Response.json(
            {
                id: generation.id,
                orgId,
                engine: "piper-lan",
                language,
                audioBase64: buffer.toString("base64"),
            },
            { status: 200, headers: NO_STORE },
        );
    } catch {
        return Response.json(
            { error: "LAN TTS synthesis failed" },
            { status: 500, headers: NO_STORE },
        );
    }
}

