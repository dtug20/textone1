"use client";

import {
    BookOpen,
    Smile,
    Mic,
    Languages,
    Clapperboard,
    Gamepad2,
    Podcast,
    Brain,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/client";

import type { LucideIcon } from "lucide-react";

const PROMPT_SUGGESTIONS: {
    id: "story" | "joke" | "ad" | "languages" | "movie" | "game" | "podcast" | "meditation";
    icon: LucideIcon;
}[] = [
        { id: "story", icon: BookOpen },
        { id: "joke", icon: Smile },
        { id: "ad", icon: Mic },
        { id: "languages", icon: Languages },
        { id: "movie", icon: Clapperboard },
        { id: "game", icon: Gamepad2 },
        { id: "podcast", icon: Podcast },
        { id: "meditation", icon: Brain },
    ];

export function PromptSuggestions({
    onSelect,
}: {
    onSelect: (prompt: string) => void;
}) {
    const { t } = useI18n();

    return (
        <div className="space-y-2.5">
            <p className="text-sm text-muted-foreground">{t("tts.getStarted")}</p>
            <div className="flex flex-wrap gap-2">
                {PROMPT_SUGGESTIONS.map((suggestion) => (
                    <Badge
                        key={suggestion.id}
                        variant="outline"
                        className="cursor-pointer gap-1.5 py-1 px-2.5 text-xs hover:bg-accent rounded-md"
                        onClick={() => onSelect(t(`prompt.${suggestion.id}.text`))}
                    >
                        <suggestion.icon className="size-3.5 shrink-0" />
                        {t(`prompt.${suggestion.id}.label`)}
                    </Badge>
                ))}
            </div>
        </div>
    );
};
