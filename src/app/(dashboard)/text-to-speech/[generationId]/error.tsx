'use client';

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

function isNotFoundError(error: Error): boolean {
    if (error.message === "NOT_FOUND") return true;
    const data = (error as { data?: { code?: unknown } }).data;
    return data?.code === "NOT_FOUND";
}

export default function TextToSpeechDetailError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    const router = useRouter();
    const { t } = useI18n();
    const notFound = isNotFoundError(error);

    useEffect(() => {
        if (notFound) {
            router.replace("/text-to-speech");
        }
    }, [notFound, router]);

    if (notFound) {
        return (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" />
                <span>{t("tts.redirecting")}</span>
            </div>
        );
    }

    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                <AlertCircle className="size-5 text-muted-foreground" />
            </div>
            <div className="space-y-1">
                <h2 className="text-base font-semibold tracking-tight">
                    {t("tts.loadErrorTitle")}
                </h2>
                <p className="max-w-md text-sm text-muted-foreground">
                    {t("tts.loadErrorHint")}
                </p>
            </div>
            <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={reset}>
                    {t("tts.retry")}
                </Button>
                <Button size="sm" asChild>
                    <Link href="/text-to-speech">{t("tts.backToTts")}</Link>
                </Button>
            </div>
        </div>
    );
}

