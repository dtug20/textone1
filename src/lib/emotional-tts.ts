import { TRPCError } from "@trpc/server";

import type { Emotion } from "@/features/text-to-speech/data/emotion";
import { getSignedAudioUrl } from "@/lib/r2";

const MAX_VOICE_BYTES = 20 * 1024 * 1024;

export function emotionalTtsConfig() {
    const apiKey = process.env.EMOTIONAL_TTS_API_KEY?.trim();
    if (!apiKey) return null;
    try {
        const url = new URL(process.env.EMOTIONAL_TTS_API_URL ?? "");
        if (!["http:", "https:"].includes(url.protocol)) return null;
        url.pathname = `${url.pathname.replace(/\/+$/, "")}/generate`;
        return { url, apiKey };
    } catch {
        return null;
    }
}

export async function generateEmotionalAudio(
    config: NonNullable<ReturnType<typeof emotionalTtsConfig>>,
    text: string,
    voiceKey: string,
    emotion: Exclude<Emotion, "default">,
): Promise<ArrayBuffer> {
    let response: Response;
    try {
        const referenceResponse = await fetch(await getSignedAudioUrl(voiceKey), { signal: AbortSignal.timeout(15_000) });
        const size = Number(referenceResponse.headers.get("Content-Length"));
        if (!referenceResponse.ok || !(size > 0 && size <= MAX_VOICE_BYTES)) {
            await referenceResponse.body?.cancel();
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không đọc được mẫu giọng đã chọn." });
        }
        const voice = Buffer.from(await referenceResponse.arrayBuffer());
        response = await fetch(config.url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-api-key": config.apiKey },
            body: JSON.stringify({ text, emotion, voiceAudioBase64: voice.toString("base64") }),
            signal: AbortSignal.timeout(90_000),
            redirect: "error",
        });
    } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Máy chủ tạo giọng cảm xúc không phản hồi." });
    }

    if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 422) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Không đọc được định dạng hoặc thời lượng của mẫu giọng." });
        }
        if (response.status === 409) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Chưa tạo được bản đọc hoàn chỉnh. Hãy thử câu ngắn hơn hoặc giọng khác." });
        }
        if (response.status === 503) {
            throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Máy chủ tạo giọng cảm xúc đang bận. Hãy thử lại sau." });
        }
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Máy chủ tạo giọng cảm xúc báo lỗi." });
    }

    const audio = await response.arrayBuffer();
    const header = Buffer.from(audio, 0, Math.min(audio.byteLength, 12));
    if (audio.byteLength <= 44 || header.toString("ascii", 0, 4) !== "RIFF" || header.toString("ascii", 8) !== "WAVE") {
        throw new TRPCError({ code: "BAD_GATEWAY", message: "Máy chủ tạo giọng cảm xúc trả về audio không hợp lệ." });
    }
    return audio;
}
