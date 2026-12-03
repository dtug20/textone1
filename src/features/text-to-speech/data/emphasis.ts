import { z } from "zod";

const selectionSchema = z.object({
    start: z.number().int().min(0),
    end: z.number().int().positive(),
});

export const emphasisSchema = z.discriminatedUnion("mode", [
    selectionSchema.extend({
        mode: z.enum(["gain", "punctuation"]),
        gainDb: z.union([z.literal(0.75), z.literal(1.5), z.literal(2.5)]),
    }),
    selectionSchema.extend({
        mode: z.literal("pitch"),
        pitchSemitones: z.union([z.literal(1), z.literal(2)]),
    }),
]);

export type EmphasisSelection = z.infer<typeof emphasisSchema>;

export function isWholePhrase(text: string, start: number, end: number): boolean {
    return Number.isInteger(start) && Number.isInteger(end) &&
        start >= 0 && end > start && end <= text.length &&
        (start === 0 || !/[\p{L}\p{N}]/u.test(text[start - 1])) &&
        (end === text.length || !/[\p{L}\p{N}]/u.test(text[end]));
}

/** Insert one comma before a selected phrase without changing the stored text. */
export function punctuationPrompt(text: string, start: number): string | null {
    if (!Number.isInteger(start) || start <= 0 || start >= text.length || !/^\p{L}/u.test(text.slice(start))) return null;
    const prefix = text.slice(0, start);
    const boundary = /[\p{L}\p{N}]([ \t]+)$/u.exec(prefix);
    if (!boundary) return null;
    const commaAt = start - boundary[1].length;
    return `${text.slice(0, commaAt)},${text.slice(commaAt)}`;
}

export function storedEmphasis(value: unknown): EmphasisSelection | null {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
    const spec = value as { version?: unknown; emphasis?: unknown };
    if (spec.version !== 1) return null;
    const legacy = spec.emphasis as Record<string, unknown> | null;
    const parsed = emphasisSchema.safeParse(legacy && { mode: "gain", ...legacy });
    return parsed.success ? parsed.data : null;
}
