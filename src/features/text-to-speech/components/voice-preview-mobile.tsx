'use client';

import { useRef, useState, useEffect } from "react";
import { Pause, Play, Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { VoiceAvatar } from "@/components/voice-avatar/voice-avatar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useI18n } from "@/i18n/client";

type VoicePreviewMobileVoice = {
    id?: string;
    name: string;
};

export function VoicePreviewMobile({
    audioUrl,
    voice,
    text,
}: {
    audioUrl: string;
    voice: VoicePreviewMobileVoice | null;
    text: string;
}) {
    const isMobile = useIsMobile();
    const { t } = useI18n();
    const selectedVoiceName = voice?.name ?? null;
    const selectedVoiceSeed = voice?.id ?? null;

    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;

        const handlePlay = () => setIsPlaying(true);
        const handlePause = () => setIsPlaying(false);
        const handleEnded = () => setIsPlaying(false);
        const handleTimeUpdate = () => {
            if (audio.currentTime >= audio.duration && audio.duration > 0) {
                setIsPlaying(false);
            }
        };

        audio.addEventListener("play", handlePlay);
        audio.addEventListener("pause", handlePause);
        audio.addEventListener("ended", handleEnded);
        audio.addEventListener("timeupdate", handleTimeUpdate);

        audio.pause();
        audio.currentTime = 0;
        audio.load();

        return () => {
            audio.removeEventListener("play", handlePlay);
            audio.removeEventListener("pause", handlePause);
            audio.removeEventListener("ended", handleEnded);
            audio.removeEventListener("timeupdate", handleTimeUpdate);
        };
    }, [audioUrl]);

    useEffect(() => {
        if (!isMobile) {
            audioRef.current?.pause();
        }
    }, [isMobile]);

    const togglePlayPause = () => {
        const audio = audioRef.current;
        if (!audio) return;

        if (isPlaying) {
            audio.pause();
            setIsPlaying(false);
        } else {
            setIsPlaying(true);
            audio.play().catch(() => {
                setIsPlaying(false);
            });
        }
    };

    const handleDownload = () => {

        const safeName =
            text
                .slice(0, 50)
                .trim()
                .replace(/[^a-zA-Z0-9]/g, "-")
                .replace(/^-|-$/g, "")
                .toLowerCase() || "speech"

        const link = document.createElement("a");
        link.download = `${safeName}.wav`;
        link.href = audioUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    if (!audioUrl || !isMobile) {
        return null;
    }

    return (
        <div className="border-t lg:hidden p-4">
            <audio ref={audioRef} src={audioUrl} preload="auto" />
            <div className="grid grid-cols-[1fr_auto] items-center gap-4">
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{text}</p>
                    {selectedVoiceName && (
                        <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                            <VoiceAvatar
                                seed={selectedVoiceSeed ?? selectedVoiceName}
                                name={selectedVoiceName}
                                className="shrink-0"
                            />
                            <span className="truncate">{selectedVoiceName}</span>
                        </div>
                    )}

                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleDownload}
                        aria-label={t("common.download")}
                    >
                        <Download className="size-4" />
                    </Button>
                    <Button
                        variant="default"
                        size="icon"
                        className="rounded-full"
                        onClick={togglePlayPause}
                        aria-label={t(isPlaying ? "common.pause" : "tts.playAudio")}
                    >
                        {isPlaying ? (
                            <Pause className="fill-background" />
                        ) : (
                            <Play className="fill-background" />
                        )}
                    </Button>
                </div>

            </div>
        </div>
    );
}
