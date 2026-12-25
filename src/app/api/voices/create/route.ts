import { auth } from "@clerk/nextjs/server";
import { parseBuffer } from "music-metadata";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { uploadAudio } from "@/lib/r2";
import { parseWavDurationSeconds } from "@/lib/audio-wav";
import { isVoicePackWav } from "@/lib/voice-packs";
import { VOICE_CATEGORIES } from "@/features/voices/data/voice-categories";

const createVoiceSchema = z.object({
    name: z.string().min(1, "Voice name is required"),
    category: z.enum(VOICE_CATEGORIES),
    language: z.string().min(1, "Language is required"),
    description: z.string().nullish(),
});

const MAX_UPLOAD_SIZE_BYTES = 20 * 1024 * 1024; // 20MB
const MIN_AUDIO_DURATION_SECONDS = 10;

export async function POST(request: Request) {
    const { userId, orgId } = await auth();

    if (!userId || !orgId) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(request.url);

    const validation = createVoiceSchema.safeParse({
        name: url.searchParams.get("name"),
        category: url.searchParams.get("category"),
        language: url.searchParams.get("language"),
        description: url.searchParams.get("description"),
    });

    if (!validation.success) {
        return Response.json(
            {
                error: "Invalid input",
                issues: validation.error.issues,
            },
            { status: 400 }
        )
    }

    const { name, category, language, description } = validation.data;

    const fileBuffer = await request.arrayBuffer();

    if (!fileBuffer.byteLength) {
        return Response.json(
            { error: "Please upload an audio file" },
            { status: 400 },
        );
    }

    if (fileBuffer.byteLength > MAX_UPLOAD_SIZE_BYTES) {
        return Response.json(
            { error: "Audio file exceeds the 20MB size limit" },
            { status: 413 },
        );
    }

    const contentType = request.headers.get("content-type");

    if (!contentType) {
        return Response.json(
            { error: "Missing Content-Type header" },
            { status: 400 },
        );
    }

    const normalizedContentType = contentType.split(";")[0]?.trim() || "audio/wav";

    // Validate audio format and duration
    const audioBytes = new Uint8Array(fileBuffer);
    let duration = 0;
    try {
        const metadata = await parseBuffer(
            audioBytes,
            { mimeType: normalizedContentType },
            { duration: true },
        );
        duration = metadata.format.duration ?? 0;
    } catch {
        const wavFallback = parseWavDurationSeconds(audioBytes);
        if (wavFallback === null) {
            return Response.json(
                { error: "File is not a valid audio file" },
                { status: 422 },
            );
        }
        duration = wavFallback;
    }

    if (duration <= 0) {
        const wavFallback = parseWavDurationSeconds(audioBytes);
        if (wavFallback !== null) {
            duration = wavFallback;
        }
    }

    if (duration < MIN_AUDIO_DURATION_SECONDS) {
        return Response.json(
            { error: `Audio too short (${duration.toFixed(1)}s). Minimum duration is ${MIN_AUDIO_DURATION_SECONDS} seconds.` },
            { status: 422 },
        );
    }

    let createVoiceId: string | null = null;
    try {
        const buffer = Buffer.from(fileBuffer);
        const voice = await prisma.voice.create({
            data: {
                name,
                variant: "CUSTOM",
                orgId,
                createdByUserId: userId,
                description,
                category,
                language,
                isWavReference: isVoicePackWav(buffer),
            },
            select: {
                id: true,
            },
        });

        createVoiceId = voice.id;
        const r2ObjectKey = `voices/orgs/${orgId}/${voice.id}`;

        await uploadAudio({
            buffer,
            key: r2ObjectKey,
            contentType: normalizedContentType,
        });

        await prisma.voice.update({
            where: {
                id: voice.id,
            },
            data: {
                r2ObjectKey,
            },
        });

        return Response.json(
            { name, message: "Voice created successfully" },
            { status: 201 },
        );
    } catch (error) {
        console.error("[voices/create] Failed to create voice", error);
        if (createVoiceId) {
            await prisma.voice
                .delete({
                    where: {
                        id: createVoiceId,
                    },
                })
                .catch(() => { });
        }

        return Response.json(
            { error: "Failed to create voice" },
            { status: 500 },
        );
    }
};
