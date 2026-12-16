import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { prisma } from "@/lib/db";
import { env, prosodyPitchEnabled } from "@/lib/env";
import { uploadAudio } from "@/lib/r2";
import { detectLanguage } from "@/lib/language-detection";
import { TEXT_MAX_LENGTH } from "@/features/text-to-speech/data/constants";
import {
    emphasesSchema,
    emphasisSchema,
    isWholePhrase,
    MAX_EMPHASIS_PHRASE_LENGTH,
    MAX_EMPHASIS_SPANS,
    MAX_EMPHASIS_TEXT_LENGTH,
    MAX_EMPHASIS_WORDS,
    punctuationPromptMultiple,
    sortEmphases,
    type EmphasisSelection,
} from "@/features/text-to-speech/data/emphasis";
import { EMOTIONAL_TEXT_MAX_LENGTH, emotionSchema } from "@/features/text-to-speech/data/emotion";
import { emotionalTtsConfig, generateEmotionalAudio } from "@/lib/emotional-tts";
import { reserveTtsRequest } from "@/lib/tts-request-quota";
import { assertSufficientCredits, InsufficientCreditsError, recordCreditUsage } from "@/lib/polar";
import { ttsTokensForText } from "@/features/billing/data/credits";
import { createTRPCRouter, orgProcedure } from "../init";

function createGenerationId(): string {
    const time = Date.now().toString(36);
    const randA = Math.random().toString(36).slice(2, 10);
    const randB = Math.random().toString(36).slice(2, 10);
    return `gen_${time}${randA}${randB}`;
}

export const generationsRouter = createTRPCRouter({
    capabilities: orgProcedure.query(() => ({ emotionalTts: Boolean(emotionalTtsConfig()) })),

    getById: orgProcedure
        .input(z.object({ id: z.string() }))
        .query(async ({ input, ctx }) => {
            const generation = await prisma.generation.findUnique({
                where: {
                    id: input.id,
                    orgId: ctx.orgId,
                },
                omit: {
                    orgId: true,
                    r2ObjectKey: true,
                },
            });

            if (!generation) throw new TRPCError({ code: "NOT_FOUND" });

            return {
                ...generation,
                audioUrl: `/api/audio/${generation.id}`,
            };
        }),

    getAll: orgProcedure.query(async ({ ctx }) => {
        const generations = await prisma.generation.findMany({
            where: { orgId: ctx.orgId },
            orderBy: { createdAt: "desc" },
            omit: {
                orgId: true,
                r2ObjectKey: true,
            },
        });

        return generations;
    }),

    create: orgProcedure
        .input(
            z.object({
                text: z.string().min(1).max(TEXT_MAX_LENGTH),
                voiceId: z.string().min(1),
                temperature: z.number().min(0).max(2).default(0.8),
                topP: z.number().min(0).max(1).default(0.95),
                topK: z.number().min(1).max(10000).default(1000),
                repetitionPenalty: z.number().min(1).max(2).default(1.2),
                emphasis: emphasisSchema.nullable().optional(),
                emphases: emphasesSchema.optional(),
                emotion: emotionSchema.optional(),
            })
        )
        .mutation(async ({ input, ctx }) => {
            const startedAt = Date.now();
            const emotion = input.emotion ?? "default";
            const emotionConfig = emotion === "default" ? null : emotionalTtsConfig();
            const rawEmphases = input.emphases && input.emphases.length > 0
                ? input.emphases
                : input.emphasis
                    ? [input.emphasis]
                    : [];
            const emphases = sortEmphases(rawEmphases);
            if (emphases.length > MAX_EMPHASIS_SPANS || (emphases.length > 0 && input.text.length > MAX_EMPHASIS_TEXT_LENGTH)) {
                throw new TRPCError({ code: "BAD_REQUEST", message: "Select up to 6 unique phrases in text of at most 300 characters." });
            }
            const phrases: string[] = [];
            for (let i = 0; i < emphases.length; i++) {
                const item = emphases[i];
                const prev = i > 0 ? emphases[i - 1] : null;
                const phrase = input.text.slice(item.start, item.end).trim();
                if (
                    item.end > input.text.length ||
                    item.start >= item.end ||
                    (prev && item.start < prev.end) ||
                    !isWholePhrase(input.text, item.start, item.end) ||
                    !phrase ||
                    phrase.length > MAX_EMPHASIS_PHRASE_LENGTH ||
                    phrase.split(/\s+/).length > MAX_EMPHASIS_WORDS ||
                    input.text.split(phrase).length !== 2
                ) {
                    throw new TRPCError({ code: "BAD_REQUEST", message: "Select non-overlapping unique phrases in text of at most 300 characters." });
                }
                phrases.push(phrase);
            }
            const detectedLang = detectLanguage(input.text);
            const punctuationStarts = emphases
                .filter((item) => item.mode === "punctuation")
                .map((item) => item.start);
            const punctuatedText = punctuationStarts.length > 0
                ? punctuationPromptMultiple(input.text, punctuationStarts)
                : null;
            const speechText = punctuatedText ?? input.text;
            if (emotion !== "default") {
                if (!emotionConfig) {
                    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tạo giọng cảm xúc chưa được bật trên máy chủ." });
                }
                if (detectedLang !== "vi" || speechText.trim().length > EMOTIONAL_TEXT_MAX_LENGTH) {
                    throw new TRPCError({ code: "BAD_REQUEST", message: `Cảm xúc hỗ trợ văn bản tiếng Việt tối đa ${EMOTIONAL_TEXT_MAX_LENGTH} ký tự.` });
                }
            }
            if (punctuationStarts.length > 0 && (detectedLang !== "vi" || !punctuatedText)) {
                throw new TRPCError({ code: "BAD_REQUEST", message: "Comma emphasis needs a Vietnamese phrase after a word boundary." });
            }
            if (emphases.some((item) => item.mode === "gain") && (!env.PROSODY_API_URL || !env.PROSODY_API_KEY)) {
                throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Voice emphasis is not configured on this server." });
            }
            if (emphases.some((item) => item.mode === "pitch") && !prosodyPitchEnabled) {
                throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chỉnh cao độ chưa được bật trên máy chủ này." });
            }
            const requiredTokens = ttsTokensForText(input.text);
            const [voice, reserved, creditCheck] = await Promise.all([
                prisma.voice.findUnique({
                    where: {
                        id: input.voiceId,
                        OR: [
                            { variant: "SYSTEM" },
                            { variant: "CUSTOM", orgId: ctx.orgId, },
                            { variant: "CUSTOM", isPublic: true, savedBy: { some: { orgId: ctx.orgId } } },
                        ],
                    },
                    select: {
                        id: true,
                        name: true,
                        r2ObjectKey: true,
                        language: true,
                    },
                }),
                reserveTtsRequest(ctx.orgId),
                assertSufficientCredits(ctx.orgId, requiredTokens)
                    .then(() => ({ ok: true as const }))
                    .catch((error: unknown) => ({ ok: false as const, error })),
            ]);

            if (!voice) throw new TRPCError({
                code: "NOT_FOUND",
                message: "Voice not found"
            });

            if (!voice.r2ObjectKey) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message: "Voice is not available.",
                });
            }

            if (!reserved) {
                throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many TTS requests. Please try again shortly." });
            }

            if (!creditCheck.ok) {
                if (creditCheck.error instanceof InsufficientCreditsError) {
                    throw new TRPCError({ code: "PRECONDITION_FAILED", message: creditCheck.error.message });
                }
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể kiểm tra số dư token trên Polar." });
            }

            // ── Language detection (server-side, authoritative) ─────────────
            const useViterbox = detectedLang === "vi" || voice.language.toLowerCase().startsWith("vi");
            const engine = emotionConfig ? "indextts2" : useViterbox ? "viterbox" : "chatterbox";
            const synthesisAt = Date.now();

            // ── Route to the correct TTS service ────────────────────────────
            const audioBuffer = emotionConfig && emotion !== "default"
                ? await generateEmotionalAudio(emotionConfig, speechText, voice.r2ObjectKey, emotion)
                : useViterbox
                    ? await callViterbox(speechText, voice.r2ObjectKey, input)
                    : await callChatterbox(speechText, voice.r2ObjectKey, input);

            const prosodyAt = Date.now();
            let currentBuffer = Buffer.from(audioBuffer);
            type SavedEmphasis = EmphasisSelection & {
                promptMethod?: "comma-before-phrase";
                alignedStart?: number;
                alignedEnd?: number;
                appliedGainDb?: number;
                alignmentModel?: string;
            };
            const savedEmphases: SavedEmphasis[] = [];
            let lastAdjustedTiming: Awaited<ReturnType<typeof applyEmphasis>>["timingMs"] | undefined;
            let didAudioProsody = false;

            for (let i = 0; i < emphases.length; i++) {
                const item = emphases[i];
                if (item.mode === "punctuation") {
                    savedEmphases.push({ ...item, promptMethod: "comma-before-phrase" });
                    continue;
                }
                const adjusted = await applyEmphasis(currentBuffer, input.text, phrases[i], detectedLang, item);
                currentBuffer = adjusted.audio;
                didAudioProsody = true;
                lastAdjustedTiming = adjusted.timingMs;
                savedEmphases.push({
                    ...item,
                    alignedStart: adjusted.alignedStart,
                    alignedEnd: adjusted.alignedEnd,
                    ...adjusted.details,
                    alignmentModel: adjusted.alignmentModel,
                });
            }
            const buffer = currentBuffer;
            const savedEmphasis = savedEmphases[0] ?? null;
            const storageAt = Date.now();
            let generationId: string | null = null;
            let uploadMs = 0;
            const candidateId = createGenerationId();
            const r2ObjectKey = `generations/orgs/${ctx.orgId}/${candidateId}`;

            try {
                const uploadAt = Date.now();
                const [generation] = await Promise.all([
                    prisma.generation.create({
                        data: {
                            id: candidateId,
                            orgId: ctx.orgId,
                            text: input.text,
                            voiceName: voice.name,
                            voiceId: voice.id,
                            engine,
                            detectedLang,
                            r2ObjectKey,
                            temperature: input.temperature,
                            topP: input.topP,
                            topK: input.topK,
                            repetitionPenalty: input.repetitionPenalty,
                            prosodySpec: savedEmphases.length > 0 || emotion !== "default" ? {
                                version: 1,
                                ...(savedEmphasis && { emphasis: savedEmphasis }),
                                ...(savedEmphases.length > 0 && { emphases: savedEmphases }),
                                ...(emotion !== "default" && { emotion }),
                            } : undefined,
                        },
                        select: {
                            id: true,
                        },
                    }),
                    uploadAudio({
                        buffer,
                        key: r2ObjectKey,
                    }).then(() => {
                        uploadMs = Date.now() - uploadAt;
                    }),
                ]);

                generationId = generation.id;
            } catch {
                await prisma.generation
                    .delete({
                        where: { id: candidateId },
                    })
                    .catch(() => { });

                throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message: "Failed to store generated audio",
                });
            }

            if (!generationId) throw new TRPCError({
                code: "INTERNAL_SERVER_ERROR",
                message: "Failed to store generated audio",
            });

            await recordCreditUsage({
                orgId: ctx.orgId,
                tokens: requiredTokens,
                kind: "tts_generation",
                referenceId: `tts:${generationId}`,
                characters: input.text.trim().length,
            }).catch((error) => {
                console.error("[polar-usage] tts_generation ingest failed", error);
            });

            if (env.TTS_TIMING_ENABLED === "true") {
                const completedAt = Date.now();
                console.info("[tts-timing]", JSON.stringify({
                    engine,
                    emotion,
                    emphasis: emphases.length ? emphases.map((item) => item.mode).join(",") : "none",
                    textChars: input.text.length,
                    audioBytes: buffer.length,
                    setupMs: synthesisAt - startedAt,
                    ttsMs: prosodyAt - synthesisAt,
                    prosodyMs: didAudioProsody ? storageAt - prosodyAt : 0,
                    prosodyStagesMs: lastAdjustedTiming,
                    databaseMs: completedAt - storageAt - uploadMs,
                    uploadMs,
                    totalMs: completedAt - startedAt,
                }));
            }

            return { id: generationId };
        }),
});

async function applyEmphasis(
    audio: Buffer,
    text: string,
    phrase: string,
    language: "vi" | "en",
    emphasis: EmphasisSelection,
) {
    if (!env.PROSODY_API_URL || !env.PROSODY_API_KEY || audio.length > 3_000_000) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Voice emphasis is unavailable for this audio." });
    }
    const settings = emphasis.mode === "pitch"
        ? { pitchSemitones: emphasis.pitchSemitones }
        : { gainDb: emphasis.gainDb };
    let response: Response;
    try {
        response = await fetch(`${env.PROSODY_API_URL.replace(/\/$/, "")}/emphasize`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-api-key": env.PROSODY_API_KEY },
            body: JSON.stringify({ audioBase64: audio.toString("base64"), text, phrase, language, ...settings }),
            signal: AbortSignal.timeout(60_000),
        });
    } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Voice emphasis service did not respond." });
    }
    if (!response.ok) {
        await response.body?.cancel();
        throw new TRPCError({
            code: response.status === 422 ? "BAD_REQUEST" : "INTERNAL_SERVER_ERROR",
            message: response.status === 422
                ? "Không áp dụng được mức nhấn cho đoạn này. Hãy thử chọn một cụm ngắn, rõ hơn."
                : "Voice emphasis failed. Please try again.",
        });
    }
    const result = z.object({
        audioBase64: z.string().min(1).max(4_100_000),
        alignedStart: z.number().nonnegative(),
        alignedEnd: z.number().positive(),
        appliedGainDb: z.number().positive().max(2.5).optional(),
        pitchSemitones: z.union([z.literal(1), z.literal(2)]).optional(),
        alignmentModel: z.string().min(1).max(150),
        timingMs: z.object({
            queued: z.number().int().nonnegative(),
            modelLoad: z.number().int().nonnegative(),
            alignment: z.number().int().nonnegative(),
            edit: z.number().int().nonnegative(),
            encode: z.number().int().nonnegative(),
        }).optional(),
    }).safeParse(await response.json().catch(() => null));
    if (!result.success || result.data.alignedEnd <= result.data.alignedStart ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(result.data.audioBase64)) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Voice emphasis returned invalid audio." });
    }
    const details = emphasis.mode === "pitch" && result.data.pitchSemitones === emphasis.pitchSemitones
        ? { pitchSemitones: result.data.pitchSemitones }
        : emphasis.mode !== "pitch" && result.data.appliedGainDb !== undefined
            ? { appliedGainDb: result.data.appliedGainDb }
            : null;
    if (!details) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Dịch vụ xử lý âm thanh chưa hỗ trợ mức nhấn đã chọn." });
    }
    const processed = Buffer.from(result.data.audioBase64, "base64");
    if (!processed.length || processed.length > 3_000_000) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Voice emphasis returned invalid audio." });
    }
    return {
        audio: processed,
        alignedStart: result.data.alignedStart,
        alignedEnd: result.data.alignedEnd,
        details,
        alignmentModel: result.data.alignmentModel,
        timingMs: result.data.timingMs,
    };
}

// ── Chatterbox Turbo (English-optimized) ────────────────────────────────────
async function callChatterbox(
    text: string,
    voiceKey: string,
    params: { temperature: number; topP: number; topK: number; repetitionPenalty: number },
): Promise<ArrayBuffer> {
    const res = await fetch(`${env.CHATTERBOX_API_URL}/generate`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-api-key": env.CHATTERBOX_API_KEY,
        },
        body: JSON.stringify({
            prompt: text,
            voice_key: voiceKey,
            temperature: params.temperature,
            top_p: params.topP,
            top_k: params.topK,
            repetition_penalty: params.repetitionPenalty,
            norm_loudness: true,
        }),
    });

    if (!res.ok) {
        await res.body?.cancel();
        throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `Chatterbox error ${res.status}`,
        });
    }

    return res.arrayBuffer();
}

// ── Viterbox (Vietnamese + code-switching) ──────────────────────────────────
async function callViterbox(
    text: string,
    voiceKey: string,
    params: { temperature: number; topP: number; repetitionPenalty: number },
): Promise<ArrayBuffer> {
    const trimmed = text.trim();
    const splitSentences = trimmed.length > 220 || /[.!?]\s+\S/.test(trimmed);
    const res = await fetch(`${env.VITERBOX_API_URL}/generate`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-api-key": env.CHATTERBOX_API_KEY, // shared API key
        },
        body: JSON.stringify({
            prompt: text,
            voice_key: voiceKey,
            // "vi" instructs Viterbox to treat text as Vietnamese-primary.
            // English words are handled via code-switching.
            language: "vi",
            exaggeration: 0.5,
            cfg_weight: 0.5,
            temperature: Math.max(0.1, Math.min(params.temperature, 1.0)),
            top_p: Math.min(params.topP, 1.0),
            repetition_penalty: params.repetitionPenalty,
            sentence_pause_ms: 500,
            crossfade_ms: 50,
            split_sentences: splitSentences,
        }),
    });

    if (!res.ok) {
        await res.body?.cancel();
        throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `Viterbox error ${res.status}`,
        });
    }

    return res.arrayBuffer();
}

