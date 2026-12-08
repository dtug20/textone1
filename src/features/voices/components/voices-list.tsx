import { AudioLines, Mic, Volume2 } from "lucide-react";

import { useI18n } from "@/i18n/client";
import { VoiceCard } from "./voice-card";
import type { VoiceCardMode, VoiceItem } from "./voice-card";

interface VoicesListProps {
    title: string;
    emptyDescription: string;
    voices: VoiceItem[];
    mode: VoiceCardMode;
    action?: React.ReactNode;
};

export function VoicesList({
    title,
    emptyDescription,
    voices,
    mode,
    action,
}: VoicesListProps) {
    const { t } = useI18n();

    if (!voices.length) {
        return (
            <div className="space-y-4">
                <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
                <div className="flex flex-col items-center justify-center gap-3 py-12">
                    <div className="relative flex h-14 w-32 items-center justify-center">

                        <div className="absolute left-0 -rotate-30 rounded-full bg-muted p-4">
                            <Volume2 className="size-5 text-muted-foreground" />
                        </div>

                        <div className="relative z-10 rounded-full bg-background p-4">
                            <Mic className="size-5 text-foreground" />
                        </div>

                        <div className="absolute right-0 rotate-30 rounded-full bg-muted p-4">
                            <AudioLines className="size-5 text-muted-foreground" />
                        </div>

                    </div>

                    <p className="text-lg font-semibold tracking-tight text-foreground">
                        {t("voices.noVoices")}
                    </p>

                    <p className="max-w-md text-center text-sm text-muted-foreground">
                        {emptyDescription}
                    </p>
                    {action}
                </div>
            </div>
        )
    };
    return (
        <div className="space-y-4">
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {voices.map((voice) => (
                    <VoiceCard
                        key={voice.id}
                        voice={voice}
                        mode={mode}
                    />
                ))}
            </div>
        </div>
    );
};
