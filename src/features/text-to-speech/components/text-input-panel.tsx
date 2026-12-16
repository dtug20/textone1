'use client';

import { useMemo, useRef, useState } from "react";
import { Coins, Highlighter, X } from "lucide-react";
import { useStore } from "@tanstack/react-form";

import { SettingsDrawer } from "./settings-drawer";
import { HistoryDrawer } from "./history-drawer";
import { VoiceSelectorButton } from "./voice-selector-button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useTypedAppFormContext } from "@/hooks/use-app-form";
import { detectLanguage } from "@/lib/language-detection";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/client";
import {
    MAX_EMPHASIS_SPANS,
    MAX_EMPHASIS_TEXT_LENGTH,
    normalizeEmphasisRange,
    punctuationPrompt,
    rangesOverlap,
    shiftEmphasesForTextChange,
    sortEmphases,
    splitTextByEmphases,
    validateEmphasisSpan,
    type EmphasisSelection,
} from "../data/emphasis";

import {
    TEXT_MAX_LENGTH,
    COST_PER_UNIT
} from "@/features/text-to-speech/data/constants";
import { formatBalanceUsd } from "@/features/billing/data/credits";
import { ttsFormOptions } from "./text-to-speech-form";
import { GenerateButton } from "./generate-button";
import { PromptSuggestions } from "./prompt-suggestion";

// Shared typography & box-model classes so the highlight backdrop and the
// transparent textarea wrap and scroll with identical pixel geometry.
const EDITOR_TEXT_CLASSES =
    "absolute inset-0 h-full w-full overflow-y-auto whitespace-pre-wrap wrap-break-word border-0 p-4 pb-6 lg:p-6 lg:pb-8 font-sans text-base! leading-relaxed tracking-tight";

export function TextInputPanel({ pitchEnabled }: { pitchEnabled: boolean }) {
    const form = useTypedAppFormContext(ttsFormOptions);
    const { t, intlLocale } = useI18n();
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const backdropRef = useRef<HTMLDivElement | null>(null);

    const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
    const [selectedSpanStart, setSelectedSpanStart] = useState<number | null>(null);

    const text = useStore(form.store, (s) => s.values.text);
    const emphases = useStore(form.store, (s) => s.values.emphases);
    const isSubmitting = useStore(form.store, (s) => s.isSubmitting);
    const isValid = useStore(form.store, (s) => s.isValid);

    const isVietnamese = useMemo(() => detectLanguage(text) === "vi", [text]);
    const sortedEmphases = useMemo(() => sortEmphases(emphases), [emphases]);
    const textSegments = useMemo(
        () => splitTextByEmphases(text, sortedEmphases),
        [text, sortedEmphases],
    );

    const activeIndex = useMemo(() => {
        if (sortedEmphases.length === 0) return -1;
        if (selectedSpanStart !== null) {
            const found = sortedEmphases.findIndex((item) => item.start === selectedSpanStart);
            if (found !== -1) return found;
        }
        return 0;
    }, [sortedEmphases, selectedSpanStart]);

    const activeEmphasis = activeIndex >= 0 ? sortedEmphases[activeIndex] : null;

    const normalizedSelection = useMemo(
        () => (selection ? normalizeEmphasisRange(text, selection.start, selection.end) : null),
        [selection, text],
    );

    const overlappingEmphases = useMemo(() => {
        if (!normalizedSelection) return [];
        return sortedEmphases.filter((item) => rangesOverlap(item, normalizedSelection));
    }, [normalizedSelection, sortedEmphases]);

    const validation = useMemo(() => {
        if (!selection) return null;
        return validateEmphasisSpan(text, selection.start, selection.end, sortedEmphases);
    }, [selection, text, sortedEmphases]);

    const canMark = Boolean(validation?.ok);
    const canRemoveSelected = overlappingEmphases.length > 0;
    const canPunctuateActive = Boolean(
        activeEmphasis && isVietnamese && punctuationPrompt(text, activeEmphasis.start) !== null,
    );

    const syncBackdropScroll = () => {
        if (!textareaRef.current || !backdropRef.current) return;
        backdropRef.current.scrollTop = textareaRef.current.scrollTop;
        backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    };

    const buildDefaultEmphasis = (start: number, end: number): EmphasisSelection => {
        const canPunctuate = isVietnamese && punctuationPrompt(text, start) !== null;
        // Inherit the active span's style when valid so marking several phrases feels effortless.
        if (activeEmphasis) {
            if (activeEmphasis.mode === "pitch" && pitchEnabled) {
                return { start, end, mode: "pitch", pitchSemitones: activeEmphasis.pitchSemitones };
            }
            if (activeEmphasis.mode === "punctuation" && canPunctuate) {
                return { start, end, mode: "punctuation", gainDb: activeEmphasis.gainDb };
            }
            if (activeEmphasis.mode === "gain") {
                return { start, end, mode: "gain", gainDb: activeEmphasis.gainDb };
            }
        }
        if (pitchEnabled) {
            return { start, end, mode: "pitch", pitchSemitones: 1 };
        }
        return {
            start,
            end,
            gainDb: 1.5,
            mode: canPunctuate ? "punctuation" : "gain",
        };
    };

    const toggleSelectionEmphasis = () => {
        if (isSubmitting) return;
        if (canRemoveSelected) {
            const next = sortedEmphases.filter(
                (item) => !overlappingEmphases.some((hit) => hit.start === item.start && hit.end === item.end),
            );
            form.setFieldValue("emphases", next);
            setSelectedSpanStart(next[0]?.start ?? null);
            setSelection(null);
            if (textareaRef.current && normalizedSelection) {
                textareaRef.current.setSelectionRange(normalizedSelection.end, normalizedSelection.end);
            }
            return;
        }
        if (!validation?.ok) return;
        const created = buildDefaultEmphasis(validation.start, validation.end);
        const next = sortEmphases([...sortedEmphases, created]);
        form.setFieldValue("emphases", next);
        setSelectedSpanStart(created.start);
        setSelection(null);
        // Collapse native selection so the inline highlight is immediately visible.
        if (textareaRef.current) {
            textareaRef.current.setSelectionRange(created.end, created.end);
        }
    };

    const updateActiveEmphasis = (updater: (current: EmphasisSelection) => EmphasisSelection) => {
        if (activeIndex < 0) return;
        const next = sortedEmphases.map((item, idx) => (idx === activeIndex ? updater(item) : item));
        form.setFieldValue("emphases", next);
    };

    const removeEmphasisAt = (index: number) => {
        const target = sortedEmphases[index];
        if (!target) return;
        const next = sortedEmphases.filter((_, idx) => idx !== index);
        form.setFieldValue("emphases", next);
        if (selectedSpanStart === target.start) {
            setSelectedSpanStart(next[Math.min(index, next.length - 1)]?.start ?? null);
        }
    };

    const clearAllEmphases = () => {
        form.setFieldValue("emphases", []);
        setSelectedSpanStart(null);
    };

    const shortModeBadge = (item: EmphasisSelection) => {
        if (item.mode === "pitch") return `+${item.pitchSemitones}`;
        if (item.mode === "punctuation") return t("tts.commaShort");
        return `+${item.gainDb}dB`;
    };

    const statusMessage = (() => {
        if (text.length > MAX_EMPHASIS_TEXT_LENGTH) return t("tts.emphasisMaxLength");
        if (normalizedSelection && !canRemoveSelected && validation && !validation.ok) {
            if (validation.reason === "max_spans") {
                return t("tts.emphasisMaxSpans", { max: MAX_EMPHASIS_SPANS });
            }
            if (validation.reason === "duplicate") {
                return t("tts.emphasisDuplicate");
            }
            return t("tts.emphasisRule");
        }
        if (sortedEmphases.length === 0) return t("tts.emphasisHint");
        return null;
    })();

    return (
        <div className="flex h-full min-h-0 flex-1 flex-col">
            {/* Text input area with synchronized inline emphasis highlights */}
            <div className="relative min-h-0 flex-1 overflow-hidden">
                <div
                    ref={backdropRef}
                    aria-hidden="true"
                    className={cn(
                        EDITOR_TEXT_CLASSES,
                        "pointer-events-none z-0 select-none text-transparent",
                    )}
                >
                    {textSegments.map((segment) => {
                        if (!segment.emphasis) {
                            return <span key={`${segment.start}-${segment.end}`}>{segment.text}</span>;
                        }
                        const isActive = segment.emphasisIndex === activeIndex;
                        return (
                            <mark
                                key={`${segment.start}-${segment.end}`}
                                className={cn(
                                    "rounded-[3px] text-transparent transition-colors",
                                    isActive
                                        ? "bg-amber-300/90 shadow-[inset_0_-2px_0_0_#d97706] ring-1 ring-amber-500/70 dark:bg-amber-400/40 dark:ring-amber-400/70"
                                        : "bg-amber-200/70 shadow-[inset_0_-2px_0_0_#f59e0b] dark:bg-amber-500/25",
                                )}
                            >
                                {segment.text}
                            </mark>
                        );
                    })}
                    {text.endsWith("\n") ? "\u00A0" : null}
                </div>

                <form.Field name="text">
                    {(field) => (
                        <Textarea
                            ref={textareaRef}
                            value={field.state.value}
                            onChange={(e) => {
                                const nextText = e.target.value;
                                const nextEmphases = shiftEmphasesForTextChange(
                                    field.state.value,
                                    nextText,
                                    sortedEmphases,
                                );
                                field.handleChange(nextText);
                                form.setFieldValue("emphases", nextEmphases);
                                setSelection(null);
                                requestAnimationFrame(syncBackdropScroll);
                            }}
                            onScroll={syncBackdropScroll}
                            onSelect={(e) => {
                                const { selectionStart, selectionEnd } = e.currentTarget;
                                if (selectionEnd > selectionStart) {
                                    setSelection({ start: selectionStart, end: selectionEnd });
                                    const hit = sortedEmphases.find((item) =>
                                        rangesOverlap(item, { start: selectionStart, end: selectionEnd }),
                                    );
                                    if (hit) setSelectedSpanStart(hit.start);
                                } else {
                                    setSelection(null);
                                    const hit = sortedEmphases.find(
                                        (item) => selectionStart >= item.start && selectionStart <= item.end,
                                    );
                                    if (hit) setSelectedSpanStart(hit.start);
                                }
                            }}
                            placeholder={t("tts.placeholder")}
                            className={cn(
                                EDITOR_TEXT_CLASSES,
                                "field-sizing-fixed z-10 resize-none bg-transparent text-foreground caret-foreground shadow-none focus-visible:ring-0 dark:bg-transparent",
                            )}
                            maxLength={TEXT_MAX_LENGTH}
                            disabled={isSubmitting}
                        />
                    )}
                </form.Field>

                {/* Bottom fade overlay */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-8 bg-linear-to-t from-background to-transparent" />
            </div>

            {/* Action Bar */}
            <div className="shrink-0 p-4 lg:p-6">
                <div className="mb-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant={canRemoveSelected ? "secondary" : canMark ? "default" : "outline"}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={toggleSelectionEmphasis}
                            disabled={(!canMark && !canRemoveSelected) || isSubmitting}
                            className="gap-1.5"
                        >
                            <Highlighter className="size-3.5" />
                            {canRemoveSelected
                                ? t("tts.removeSelectionEmphasis")
                                : sortedEmphases.length > 0
                                    ? t("tts.addEmphasis")
                                    : t("tts.markSelection")}
                        </Button>

                        {sortedEmphases.length > 0 && (
                            <span className="text-muted-foreground tabular-nums">
                                {t("tts.emphasisCount", {
                                    count: sortedEmphases.length,
                                    max: MAX_EMPHASIS_SPANS,
                                })}
                            </span>
                        )}

                        {sortedEmphases.map((item, idx) => {
                            const phrase = text.slice(item.start, item.end);
                            const isActive = idx === activeIndex;
                            return (
                                <div
                                    key={`${item.start}-${item.end}`}
                                    className={cn(
                                        "inline-flex max-w-56 items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 transition-colors",
                                        isActive
                                            ? "border-amber-500/80 bg-amber-100/80 text-foreground dark:bg-amber-500/20"
                                            : "border-border bg-muted/40 text-muted-foreground hover:bg-muted/70",
                                    )}
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedSpanStart(item.start);
                                            textareaRef.current?.focus();
                                        }}
                                        disabled={isSubmitting}
                                        className="flex min-w-0 items-center gap-1.5 text-left"
                                        title={phrase}
                                    >
                                        <span className="truncate font-medium text-foreground">
                                            “{phrase}”
                                        </span>
                                        <span className="shrink-0 rounded bg-background/80 px-1 py-0.2 text-[10px] font-medium text-muted-foreground">
                                            {shortModeBadge(item)}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`${t("tts.removeEmphasisItem")}: ${phrase}`}
                                        onClick={() => removeEmphasisAt(idx)}
                                        disabled={isSubmitting}
                                        className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50"
                                    >
                                        <X className="size-3" />
                                    </button>
                                </div>
                            );
                        })}

                        {sortedEmphases.length > 1 && (
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={clearAllEmphases}
                                disabled={isSubmitting}
                                className="h-7 px-2 text-xs text-muted-foreground"
                            >
                                {t("tts.clearAllEmphasis")}
                            </Button>
                        )}

                        {statusMessage && (
                            <span className="text-muted-foreground">{statusMessage}</span>
                        )}
                    </div>

                    {activeEmphasis && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/30 px-2.5 py-2">
                            <span
                                className="mr-1 inline-flex max-w-44 items-center gap-1.5 truncate font-medium text-foreground"
                                title={text.slice(activeEmphasis.start, activeEmphasis.end)}
                            >
                                <span className="size-2 shrink-0 rounded-full bg-amber-500" />
                                <span className="truncate">
                                    “{text.slice(activeEmphasis.start, activeEmphasis.end)}”
                                </span>
                            </span>

                            {(pitchEnabled || activeEmphasis.mode === "pitch") &&
                                ([1, 2] as const).map((pitchSemitones) => {
                                    const active =
                                        activeEmphasis.mode === "pitch" &&
                                        activeEmphasis.pitchSemitones === pitchSemitones;
                                    return (
                                        <Button
                                            key={pitchSemitones}
                                            type="button"
                                            size="sm"
                                            variant={active ? "default" : "outline"}
                                            aria-pressed={active}
                                            onClick={() =>
                                                updateActiveEmphasis((current) => ({
                                                    start: current.start,
                                                    end: current.end,
                                                    mode: "pitch",
                                                    pitchSemitones,
                                                }))
                                            }
                                            disabled={!pitchEnabled || isSubmitting}
                                            className="h-7 px-2.5 text-xs"
                                        >
                                            {t(pitchSemitones === 1 ? "tts.pitchLight" : "tts.pitchStrong")}
                                        </Button>
                                    );
                                })}

                            <Button
                                type="button"
                                size="sm"
                                variant={activeEmphasis.mode === "punctuation" ? "default" : "outline"}
                                aria-pressed={activeEmphasis.mode === "punctuation"}
                                onClick={() =>
                                    updateActiveEmphasis((current) => ({
                                        start: current.start,
                                        end: current.end,
                                        mode: "punctuation",
                                        gainDb: current.mode === "pitch" ? 1.5 : current.gainDb,
                                    }))
                                }
                                disabled={!canPunctuateActive || isSubmitting}
                                title={t("tts.commaTitle")}
                                className="h-7 px-2.5 text-xs"
                            >
                                {t("tts.comma")}
                            </Button>

                            <Button
                                type="button"
                                size="sm"
                                variant={activeEmphasis.mode === "gain" ? "default" : "outline"}
                                aria-pressed={activeEmphasis.mode === "gain"}
                                onClick={() =>
                                    updateActiveEmphasis((current) => ({
                                        start: current.start,
                                        end: current.end,
                                        mode: "gain",
                                        gainDb: current.mode === "pitch" ? 1.5 : current.gainDb,
                                    }))
                                }
                                disabled={isSubmitting}
                                className="h-7 px-2.5 text-xs"
                            >
                                {t("tts.volume")}
                            </Button>

                            {activeEmphasis.mode === "gain" &&
                                ([0.75, 1.5, 2.5] as const).map((gainDb) => (
                                    <Button
                                        key={gainDb}
                                        type="button"
                                        size="sm"
                                        variant={activeEmphasis.gainDb === gainDb ? "default" : "outline"}
                                        aria-pressed={activeEmphasis.gainDb === gainDb}
                                        onClick={() =>
                                            updateActiveEmphasis((current) => ({
                                                ...current,
                                                mode: "gain",
                                                gainDb,
                                            }))
                                        }
                                        disabled={isSubmitting}
                                        className="h-7 px-2 text-xs tabular-nums"
                                    >
                                        +{gainDb} dB
                                    </Button>
                                ))}

                            {activeEmphasis.mode === "punctuation" && (
                                <span className="text-muted-foreground">{t("tts.commaHint")}</span>
                            )}
                            {activeEmphasis.mode === "pitch" && !pitchEnabled && (
                                <span className="text-muted-foreground">{t("tts.pitchDisabled")}</span>
                            )}
                        </div>
                    )}
                </div>

                {/* Mobile layout */}
                <div className="flex flex-col gap-3 lg:hidden">
                    <div className="flex items-center gap-2">
                        <SettingsDrawer>
                            <VoiceSelectorButton />
                        </SettingsDrawer>
                        <HistoryDrawer />
                    </div>
                    <GenerateButton
                        className="w-full"
                        disabled={isSubmitting}
                        isSubmitting={isSubmitting}
                        onSubmit={form.handleSubmit}
                    />
                </div>

                {/* Desktop layout */}
                {text.length > 0 ? (
                    <div className="hidden items-center justify-between lg:flex">
                        <Badge variant="outline" className="gap-1.5 border-dashed">
                            <Coins className="size-3 text-chart-5" />
                            <span className="text-xs">
                                <span className="tabular-nums">
                                    {formatBalanceUsd(text.length * COST_PER_UNIT)}
                                </span>&nbsp;
                                {t("common.estimated")}
                            </span>
                        </Badge>
                        <div className="flex items-center gap-3">
                            <p className="text-xs tracking-tight">
                                {text.length.toLocaleString(intlLocale)}
                                <span className="text-muted-foreground">
                                    &nbsp;/&nbsp;{TEXT_MAX_LENGTH.toLocaleString(intlLocale)}
                                    &nbsp;{t("common.characters")}
                                </span>
                            </p>
                            <GenerateButton
                                size="sm"
                                disabled={isSubmitting || !isValid}
                                isSubmitting={isSubmitting}
                                onSubmit={form.handleSubmit}
                            />
                        </div>
                    </div>
                ) : (
                    <div className="hidden lg:block">
                        <PromptSuggestions
                            onSelect={(prompt) => {
                                form.setFieldValue("text", prompt);
                                form.setFieldValue("emphases", []);
                                setSelectedSpanStart(null);
                                setSelection(null);
                            }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
