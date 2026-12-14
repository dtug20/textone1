import { z } from "zod";

export const MAX_EMPHASIS_TEXT_LENGTH = 300;
export const MAX_EMPHASIS_PHRASE_LENGTH = 100;
export const MAX_EMPHASIS_WORDS = 12;
export const MAX_EMPHASIS_SPANS = 6;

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

export const emphasesSchema = z.array(emphasisSchema).max(MAX_EMPHASIS_SPANS);

export type EmphasisSelection = z.infer<typeof emphasisSchema>;

export type EmphasisValidationReason =
    | "empty"
    | "text_too_long"
    | "max_spans"
    | "overlap"
    | "partial_word"
    | "too_long"
    | "duplicate";

export type EmphasisValidationResult =
    | { ok: true; start: number; end: number; phrase: string }
    | { ok: false; reason: EmphasisValidationReason };

export function isWholePhrase(text: string, start: number, end: number): boolean {
    return Number.isInteger(start) && Number.isInteger(end) &&
        start >= 0 && end > start && end <= text.length &&
        (start === 0 || !/[\p{L}\p{N}]/u.test(text[start - 1])) &&
        (end === text.length || !/[\p{L}\p{N}]/u.test(text[end]));
}

export function normalizeEmphasisRange(
    text: string,
    rawStart: number,
    rawEnd: number,
): { start: number; end: number; phrase: string } | null {
    if (!Number.isInteger(rawStart) || !Number.isInteger(rawEnd) || rawStart < 0 || rawEnd > text.length || rawEnd <= rawStart) {
        return null;
    }
    const slice = text.slice(rawStart, rawEnd);
    const trimmedStart = slice.trimStart();
    const phrase = trimmedStart.trimEnd();
    if (!phrase) return null;
    const start = rawStart + (slice.length - trimmedStart.length);
    const end = start + phrase.length;
    return { start, end, phrase };
}

export function rangesOverlap(
    a: { start: number; end: number },
    b: { start: number; end: number },
): boolean {
    return a.start < b.end && b.start < a.end;
}

export function sortEmphases<T extends { start: number; end: number }>(items: readonly T[]): T[] {
    return [...items].sort((a, b) => a.start - b.start || a.end - b.end);
}

export function validateEmphasisSpan(
    text: string,
    rawStart: number,
    rawEnd: number,
    existing: readonly EmphasisSelection[] = [],
): EmphasisValidationResult {
    const normalized = normalizeEmphasisRange(text, rawStart, rawEnd);
    if (!normalized) return { ok: false, reason: "empty" };
    if (text.length > MAX_EMPHASIS_TEXT_LENGTH) return { ok: false, reason: "text_too_long" };
    const { start, end, phrase } = normalized;
    if (existing.some((item) => rangesOverlap(item, { start, end }))) {
        return { ok: false, reason: "overlap" };
    }
    if (existing.length >= MAX_EMPHASIS_SPANS) {
        return { ok: false, reason: "max_spans" };
    }
    if (!isWholePhrase(text, start, end)) {
        return { ok: false, reason: "partial_word" };
    }
    if (phrase.length > MAX_EMPHASIS_PHRASE_LENGTH || phrase.split(/\s+/).length > MAX_EMPHASIS_WORDS) {
        return { ok: false, reason: "too_long" };
    }
    if (text.split(phrase).length !== 2) {
        return { ok: false, reason: "duplicate" };
    }
    return { ok: true, start, end, phrase };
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

/** Insert commas before multiple non-overlapping phrase starts from right to left. */
export function punctuationPromptMultiple(text: string, starts: readonly number[]): string | null {
    if (starts.length === 0) return text;
    const uniqueDescending = [...new Set(starts)].sort((a, b) => b - a);
    let current = text;
    for (const start of uniqueDescending) {
        const next = punctuationPrompt(current, start);
        if (next === null) return null;
        current = next;
    }
    return current;
}

/** Preserve unaffected emphasis spans when the user edits surrounding text. */
export function shiftEmphasesForTextChange(
    prevText: string,
    nextText: string,
    emphases: readonly EmphasisSelection[],
): EmphasisSelection[] {
    if (emphases.length === 0) return [];
    if (prevText === nextText) return [...emphases];
    if (nextText.length > MAX_EMPHASIS_TEXT_LENGTH) return [];

    let editStart = 0;
    const minLen = Math.min(prevText.length, nextText.length);
    while (editStart < minLen && prevText[editStart] === nextText[editStart]) {
        editStart++;
    }
    let suffixLen = 0;
    while (
        suffixLen < minLen - editStart &&
        prevText[prevText.length - 1 - suffixLen] === nextText[nextText.length - 1 - suffixLen]
    ) {
        suffixLen++;
    }
    const prevEditEnd = prevText.length - suffixLen;
    const delta = nextText.length - prevText.length;

    const kept: EmphasisSelection[] = [];
    for (const item of sortEmphases(emphases)) {
        let nextStart: number;
        let nextEnd: number;
        if (item.end <= editStart) {
            nextStart = item.start;
            nextEnd = item.end;
        } else if (item.start >= prevEditEnd) {
            nextStart = item.start + delta;
            nextEnd = item.end + delta;
        } else {
            continue;
        }
        if (nextStart < 0 || nextEnd > nextText.length || nextEnd <= nextStart) continue;
        const phrase = nextText.slice(nextStart, nextEnd);
        if (
            !isWholePhrase(nextText, nextStart, nextEnd) ||
            phrase.length > MAX_EMPHASIS_PHRASE_LENGTH ||
            phrase.split(/\s+/).length > MAX_EMPHASIS_WORDS ||
            nextText.split(phrase).length !== 2
        ) {
            continue;
        }
        kept.push({ ...item, start: nextStart, end: nextEnd });
    }
    return kept;
}

export type TextEmphasisSegment = {
    text: string;
    start: number;
    end: number;
    emphasis: EmphasisSelection | null;
    emphasisIndex: number;
};

/** Split text into plain and emphasized runs for inline highlighting. */
export function splitTextByEmphases(
    text: string,
    emphases: readonly EmphasisSelection[],
): TextEmphasisSegment[] {
    if (!text) return [];
    const sorted = sortEmphases(emphases).filter(
        (item) => item.start >= 0 && item.end > item.start && item.end <= text.length,
    );
    const segments: TextEmphasisSegment[] = [];
    let cursor = 0;
    sorted.forEach((item, index) => {
        if (item.start < cursor) return;
        if (item.start > cursor) {
            segments.push({
                text: text.slice(cursor, item.start),
                start: cursor,
                end: item.start,
                emphasis: null,
                emphasisIndex: -1,
            });
        }
        segments.push({
            text: text.slice(item.start, item.end),
            start: item.start,
            end: item.end,
            emphasis: item,
            emphasisIndex: index,
        });
        cursor = item.end;
    });
    if (cursor < text.length) {
        segments.push({
            text: text.slice(cursor),
            start: cursor,
            end: text.length,
            emphasis: null,
            emphasisIndex: -1,
        });
    }
    return segments;
}

function parseSingleStored(raw: unknown): EmphasisSelection | null {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
    const legacy = raw as Record<string, unknown>;
    const parsed = emphasisSchema.safeParse({ mode: "gain", ...legacy });
    return parsed.success ? parsed.data : null;
}

export function storedEmphases(value: unknown): EmphasisSelection[] {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return [];
    const spec = value as { version?: unknown; emphasis?: unknown; emphases?: unknown };
    if (spec.version !== 1) return [];
    if (Array.isArray(spec.emphases)) {
        const parsed = spec.emphases
            .map(parseSingleStored)
            .filter((item): item is EmphasisSelection => item !== null)
            .slice(0, MAX_EMPHASIS_SPANS);
        if (parsed.length > 0) return sortEmphases(parsed);
    }
    const single = parseSingleStored(spec.emphasis);
    return single ? [single] : [];
}

export function storedEmphasis(value: unknown): EmphasisSelection | null {
    return storedEmphases(value)[0] ?? null;
}
