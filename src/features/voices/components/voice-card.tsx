import Link from "next/link";
import { useMemo, useState } from "react";
import {
    Bookmark,
    BookmarkCheck,
    Globe,
    Lock,
    Mic,
    MoreHorizontal,
    Pause,
    Play,
    Trash2,
} from "lucide-react";
import { toast } from 'sonner';
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VoiceAvatar } from "@/components/voice-avatar/voice-avatar";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/trpc/routers/_app";
import { useAudioPlayback } from "@/hooks/use-audio-playback";
import { useTRPC } from "@/trpc/client";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

type RouterOutputs = inferRouterOutputs<AppRouter>;

export type VoiceItem =
    | RouterOutputs["voices"]["getAll"]["custom"][number]
    | RouterOutputs["voices"]["getExplore"]["community"][number];

export type VoiceCardMode = "uploaded" | "saved" | "explore";

interface VoiceCardProps {
    voice: VoiceItem;
    mode: VoiceCardMode;
};

function parseLanguage(locale: string, regionName: Intl.DisplayNames) {
    const [, country] = locale.split("-");
    if (!country) return { flag: "", region: locale };

    const flag = [...country.toUpperCase()]
        .map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65))
        .join("");

    const region = regionName.of(country) ?? country;

    return { flag, region };
};

export function VoiceCard({
    voice,
    mode,
}: VoiceCardProps) {
    const { t, intlLocale } = useI18n();
    const [showDeleteDialog, setShowDeleteDialog] = useState(false);
    const [showPublicDialog, setShowPublicDialog] = useState(false);
    const regionName = useMemo(
        () => new Intl.DisplayNames([intlLocale], { type: 'region' }),
        [intlLocale],
    );
    const { flag, region } = parseLanguage(voice.language, regionName);

    const canManage = "canManage" in voice && voice.canManage;
    const isSaved = mode === "saved" || ("isSaved" in voice && voice.isSaved);
    const isOwnVoice = mode === "uploaded" && voice.variant === "CUSTOM";

    const audioSrc = voice.previewUrl;
    const { isPlaying, isLoading, togglePlay } = useAudioPlayback(audioSrc);

    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const invalidateVoices = () => queryClient.invalidateQueries({
        queryKey: trpc.voices.pathKey(),
    });

    const deleteMutation = useMutation(
        trpc.voices.delete.mutationOptions({
            onSuccess: () => {
                toast.success(t("voiceCard.deleted"));
                invalidateVoices();
            },
            onError: (error) => {
                toast.error(error.message || t("voiceCard.deleteFailed"));
            },
        }),
    );

    const saveOptions = {
        onSuccess: () => {
            toast.success(t(isSaved ? "voiceCard.unsaved" : "voiceCard.saved"));
            invalidateVoices();
        },
        onError: () => {
            toast.error(t("voiceCard.saveFailed"));
        },
    };
    const saveMutation = useMutation(trpc.voices.save.mutationOptions(saveOptions));
    const unsaveMutation = useMutation(trpc.voices.unsave.mutationOptions(saveOptions));
    const isSaving = saveMutation.isPending || unsaveMutation.isPending;

    const visibilityMutation = useMutation(
        trpc.voices.setVisibility.mutationOptions({
            onSuccess: ({ isPublic }) => {
                toast.success(t(isPublic ? "voiceCard.nowPublic" : "voiceCard.nowPrivate"));
                setShowPublicDialog(false);
                invalidateVoices();
            },
            onError: () => {
                toast.error(t("voiceCard.visibilityFailed"));
            },
        }),
    );

    const toggleSaved = () => {
        if (isSaved) unsaveMutation.mutate({ id: voice.id });
        else saveMutation.mutate({ id: voice.id });
    };

    const toggleVisibility = () => {
        if (voice.isPublic) visibilityMutation.mutate({ id: voice.id, isPublic: false });
        else setShowPublicDialog(true);
    };

    const saveLabel = t(isSaved ? "voiceCard.unsave" : "voiceCard.save");
    const visibilityLabel = canManage
        ? t(voice.isPublic ? "voiceCard.makePrivate" : "voiceCard.makePublic")
        : t("voiceCard.onlyCreator");

    return (
        <div className="flex items-center gap-1 overflow-hidden rounded-xl border pr-3 lg:pr-6">
            <div className="relative h-24 w-20 shrink-0 lg:h-30 lg:w-24">
                <div className="absolute left-0 top-0 h-24 w-10 border-r bg-muted/50 lg:h-30 lg:w-12" />
                <div className="absolute inset-0 flex items-center justify-center">
                    <VoiceAvatar
                        seed={voice.id}
                        name={voice.name}
                        className="size-14 border-[1.5px] border-white shadow-xs lg:size-18"
                    />
                </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:gap-3">
                <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium tracking-tight">
                    <span className="truncate">{voice.name}</span>
                    <span className="size-1 shrink-0 rounded-full bg-muted-foreground/50" />
                    <span className="shrink-0 text-[#327c88]">
                        {t(`category.${voice.category}`)}
                    </span>
                </div>

                <p className="line-clamp-1 text-xs text-muted-foreground">
                    {voice.description}
                </p>

                <div className="flex min-w-0 items-center gap-2 text-xs">
                    <p className="flex min-w-0 items-center gap-1">
                        <span className="shrink-0">{flag}</span>
                        <span className="truncate font-medium">{region}</span>
                    </p>
                    {isOwnVoice && (
                        <span
                            className={cn(
                                "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px text-[11px] font-medium",
                                voice.isPublic
                                    ? "border-[#327c88]/30 bg-[#327c88]/5 text-[#327c88]"
                                    : "text-muted-foreground",
                            )}
                        >
                            {voice.isPublic ? <Globe className="size-3" /> : <Lock className="size-3" />}
                            {t(voice.isPublic ? "voiceCard.public" : "voiceCard.private")}
                        </span>
                    )}
                    {mode === "saved" && voice.variant === "SYSTEM" && (
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-px text-[11px] font-medium text-muted-foreground">
                            {t("voiceCard.builtIn")}
                        </span>
                    )}
                </div>
            </div>

            <div className="ml-1 flex shrink-0 items-center gap-1 lg:ml-3 lg:gap-2">
                <Button
                    variant="outline"
                    size="icon-sm"
                    className="rounded-full"
                    onClick={() => { togglePlay() }}
                    disabled={isLoading}
                    aria-label={t(isPlaying ? "common.pause" : "common.play")}
                >
                    {isLoading ? (
                        <Spinner className="size-4" />
                    ) : isPlaying ? (
                        <Pause className="size-4" />
                    ) : (
                        <Play className="size-4" />
                    )}
                </Button>

                {mode !== "uploaded" && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="outline"
                                size="icon-sm"
                                className={cn(
                                    "rounded-full",
                                    isSaved && "border-[#327c88]/30 bg-[#327c88]/5 text-[#327c88] hover:bg-[#327c88]/10 hover:text-[#327c88]",
                                )}
                                onClick={toggleSaved}
                                disabled={isSaving}
                                aria-pressed={isSaved}
                                aria-label={saveLabel}
                            >
                                {isSaving ? (
                                    <Spinner className="size-4" />
                                ) : isSaved ? (
                                    <BookmarkCheck className="size-4" />
                                ) : (
                                    <Bookmark className="size-4" />
                                )}
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>{saveLabel}</TooltipContent>
                    </Tooltip>
                )}

                {isOwnVoice && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <span tabIndex={canManage ? undefined : 0}>
                                <Button
                                    variant="outline"
                                    size="icon-sm"
                                    className={cn(
                                        "rounded-full",
                                        voice.isPublic && "border-[#327c88]/30 bg-[#327c88]/5 text-[#327c88] hover:bg-[#327c88]/10 hover:text-[#327c88]",
                                    )}
                                    onClick={toggleVisibility}
                                    disabled={!canManage || visibilityMutation.isPending}
                                    aria-label={visibilityLabel}
                                >
                                    {visibilityMutation.isPending ? (
                                        <Spinner className="size-4" />
                                    ) : voice.isPublic ? (
                                        <Globe className="size-4" />
                                    ) : (
                                        <Lock className="size-4" />
                                    )}
                                </Button>
                            </span>
                        </TooltipTrigger>
                        <TooltipContent>{visibilityLabel}</TooltipContent>
                    </Tooltip>
                )}

                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="outline"
                            size="icon-sm"
                            className="rounded-full"
                        >
                            <MoreHorizontal className="size-4" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                            <Link href={`/text-to-speech?voiceId=${voice.id}`}>
                                <Mic className="size-4 text-foreground" />
                                <span className="font-medium">{t("voiceCard.use")}</span>
                            </Link>
                        </DropdownMenuItem>
                        {mode !== "uploaded" && (
                            <DropdownMenuItem onClick={toggleSaved} disabled={isSaving}>
                                {isSaved ? (
                                    <BookmarkCheck className="size-4 text-foreground" />
                                ) : (
                                    <Bookmark className="size-4 text-foreground" />
                                )}
                                <span className="font-medium">{saveLabel}</span>
                            </DropdownMenuItem>
                        )}
                        {isOwnVoice && canManage && (
                            <DropdownMenuItem onClick={toggleVisibility} disabled={visibilityMutation.isPending}>
                                {voice.isPublic ? (
                                    <Lock className="size-4 text-foreground" />
                                ) : (
                                    <Globe className="size-4 text-foreground" />
                                )}
                                <span className="font-medium">{visibilityLabel}</span>
                            </DropdownMenuItem>
                        )}
                        {isOwnVoice && (
                            <DropdownMenuItem
                                onClick={() => setShowDeleteDialog(true)}
                                className="text-destructive focus:text-destructive"
                            >
                                <Trash2 className="size-4 text-destructive" />
                                <span className="font-medium">{t("voiceCard.delete")}</span>
                            </DropdownMenuItem>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>

                {isOwnVoice && canManage && (
                    <AlertDialog
                        open={showPublicDialog}
                        onOpenChange={setShowPublicDialog}
                    >
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>{t("voiceCard.publicDialogTitle")}</AlertDialogTitle>
                                <AlertDialogDescription>
                                    {t("voiceCard.publicDialogDescription", { name: voice.name })}
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel disabled={visibilityMutation.isPending}>
                                    {t("common.cancel")}
                                </AlertDialogCancel>
                                <AlertDialogAction
                                    disabled={visibilityMutation.isPending}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        visibilityMutation.mutate({ id: voice.id, isPublic: true });
                                    }}
                                >
                                    {visibilityMutation.isPending && <Spinner className="size-3" />}
                                    {t("voiceCard.makePublic")}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                )}

                {isOwnVoice && (
                    <AlertDialog
                        open={showDeleteDialog}
                        onOpenChange={setShowDeleteDialog}
                    >
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>{t("voiceCard.delete")}</AlertDialogTitle>
                                <AlertDialogDescription>
                                    {t("voiceCard.deleteDescription", { name: voice.name })}
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel disabled={deleteMutation.isPending}>
                                    {t("common.cancel")}
                                </AlertDialogCancel>
                                <AlertDialogAction
                                    variant="destructive"
                                    disabled={deleteMutation.isPending}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        deleteMutation.mutate(
                                            { id: voice.id },
                                            { onSuccess: () => setShowDeleteDialog(false) },
                                        );
                                    }}
                                >
                                    {deleteMutation.isPending ? t("common.deleting") : t("common.delete")}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                )}
            </div>
        </div>
    );
};
