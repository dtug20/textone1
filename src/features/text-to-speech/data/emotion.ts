import { z } from "zod";

export const emotionSchema = z.enum(["default", "happy", "sad"]);
export type Emotion = z.infer<typeof emotionSchema>;
export const EMOTIONAL_TEXT_MAX_LENGTH = 300;

export const emotionLabels: Record<Emotion, string> = {
    default: "Mặc định",
    happy: "Vui",
    sad: "Buồn",
};

export function storedEmotion(spec: unknown): Emotion {
    const parsed = z.object({ version: z.literal(1), emotion: emotionSchema }).safeParse(spec);
    return parsed.success ? parsed.data.emotion : "default";
}
