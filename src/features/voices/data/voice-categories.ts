import type { VoiceCategory } from "@/generated/prisma/client";

export const VOICE_CATEGORIES = [
    "AUDIOBOOK",
    "CONVERSATIONAL",
    "CUSTOMER_SERVICE",
    "GENERAL",
    "NARRATIVE",
    "CHARACTERS",
    "MEDITATION",
    "MOTIVATIONAL",
    "PODCAST",
    "ADVERTISING",
    "VOICEOVER",
    "CORPORATE",
] as const satisfies readonly VoiceCategory[];
