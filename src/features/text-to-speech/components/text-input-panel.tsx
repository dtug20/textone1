'use client';

import { useState } from "react";
import { Coins } from "lucide-react";
import { useStore } from "@tanstack/react-form";

import { SettingsDrawer } from "./settings-drawer";
import { HistoryDrawer } from "./history-drawer";
import { VoiceSelectorButton } from "./voice-selector-button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useTypedAppFormContext } from "@/hooks/use-app-form";
import { detectLanguage } from "@/lib/language-detection";
import { isWholePhrase, punctuationPrompt } from "../data/emphasis";

import {
    TEXT_MAX_LENGTH,
    COST_PER_UNIT
} from "@/features/text-to-speech/data/constants";
import { ttsFormOptions } from "./text-to-speech-form";
import { GenerateButton } from "./generate-button";
import { PromptSuggestions } from "./prompt-suggestion";

export function TextInputPanel({ pitchEnabled }: { pitchEnabled: boolean }) {
    const form = useTypedAppFormContext(ttsFormOptions);
    const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);

    const text = useStore(form.store, (s) => s.values.text);
    const emphasis = useStore(form.store, (s) => s.values.emphasis);
    const isSubmitting = useStore(form.store, (s) => s.isSubmitting);
    const isValid = useStore(form.store, (s) => s.isValid);
    const selectedPhrase = selection ? text.slice(selection.start, selection.end).trim() : "";
    const selectedStart = selection
        ? selection.start + (text.slice(selection.start, selection.end).length - text.slice(selection.start, selection.end).trimStart().length)
        : 0;
    const canMark = !!selectedPhrase && isWholePhrase(text, selectedStart, selectedStart + selectedPhrase.length) &&
        text.length <= 300 && selectedPhrase.length <= 100 &&
        selectedPhrase.split(/\s+/).length <= 12 && text.split(selectedPhrase).length === 2;
    const canPunctuateSelection = detectLanguage(text) === "vi" && punctuationPrompt(text, selectedStart) !== null;
    const canPunctuateMarked = !!emphasis && detectLanguage(text) === "vi" && punctuationPrompt(text, emphasis.start) !== null;

    const markSelection = () => {
        if (!selection || !canMark) return;
        const range = {
            start: selectedStart,
            end: selectedStart + selectedPhrase.length,
        };
        form.setFieldValue("emphasis", pitchEnabled ? { ...range, mode: "pitch", pitchSemitones: 1 } : {
            ...range,
            gainDb: 1.5,
            mode: canPunctuateSelection ? "punctuation" : "gain",
        });
    };

    return (
        <div className="flex h-full min-h-0 flex-1 flex-col">
            {/* Text input area */}
            <div className="relative min-h-0 flex-1">
                <form.Field name="text">
                    {(field) => (
                        <Textarea
                            value={field.state.value}
                            onChange={(e) => {
                                field.handleChange(e.target.value);
                                form.setFieldValue("emphasis", null);
                                setSelection(null);
                            }}
                            onSelect={(e) => {
                                const { selectionStart, selectionEnd } = e.currentTarget;
                                setSelection(selectionEnd > selectionStart
                                    ? { start: selectionStart, end: selectionEnd }
                                    : null);
                            }}
                            placeholder="Start typing or paste your text here..."
                            className="absolute inset-0 resize-none border-0 bg-transparent p-4 pb-6 lg:p-6 lg:pb-8 text-base! leading-relaxed tracking-tight shadow-none wrap-break-word focus-visible:ring-0"
                            maxLength={TEXT_MAX_LENGTH}
                            disabled={isSubmitting}
                        />
                    )}
                </form.Field>

                {/* Bottom fade overlay */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t from-background to-transparent" />
            </div>
            {/* Action Bar */}
            <div className="shrink-0 p-4 lg:p-6">
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                    <Button type="button" size="sm" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={markSelection} disabled={!canMark || isSubmitting}>
                        Đánh dấu cụm đã chọn
                    </Button>
                    {emphasis && (
                        <>
                            <span className="max-w-48 truncate" title={text.slice(emphasis.start, emphasis.end)}>
                                “{text.slice(emphasis.start, emphasis.end)}”
                            </span>
                            {(pitchEnabled || emphasis.mode === "pitch") && ([1, 2] as const).map((pitchSemitones) => {
                                const active = emphasis.mode === "pitch" && emphasis.pitchSemitones === pitchSemitones;
                                return (
                                    <Button
                                        key={pitchSemitones}
                                        type="button"
                                        size="sm"
                                        variant={active ? "default" : "outline"}
                                        aria-pressed={active}
                                        onClick={() => form.setFieldValue("emphasis", {
                                            start: emphasis.start,
                                            end: emphasis.end,
                                            mode: "pitch",
                                            pitchSemitones,
                                        })}
                                        disabled={!pitchEnabled || isSubmitting}
                                    >
                                        {pitchSemitones === 1 ? "Nhấn nhẹ (+1)" : "Nhấn mạnh (+2)"}
                                    </Button>
                                );
                            })}
                            <Button
                                type="button"
                                size="sm"
                                variant={emphasis.mode === "punctuation" ? "default" : "outline"}
                                aria-pressed={emphasis.mode === "punctuation"}
                                onClick={() => form.setFieldValue("emphasis", {
                                    start: emphasis.start, end: emphasis.end, mode: "punctuation",
                                    gainDb: emphasis.mode === "pitch" ? 1.5 : emphasis.gainDb,
                                })}
                                disabled={!canPunctuateMarked || isSubmitting}
                                title="Thử nghiệm với tiếng Việt: thêm dấu phẩy trước cụm khi tạo lại cả câu"
                            >
                                Ngữ điệu · dấu phẩy
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={emphasis.mode === "gain" ? "default" : "outline"}
                                aria-pressed={emphasis.mode === "gain"}
                                onClick={() => form.setFieldValue("emphasis", {
                                    start: emphasis.start, end: emphasis.end, mode: "gain",
                                    gainDb: emphasis.mode === "pitch" ? 1.5 : emphasis.gainDb,
                                })}
                                disabled={isSubmitting}
                            >
                                Âm lượng
                            </Button>
                            {emphasis.mode === "gain" && ([0.75, 1.5, 2.5] as const).map((gainDb) => (
                                <Button
                                    key={gainDb}
                                    type="button"
                                    size="sm"
                                    variant={emphasis.gainDb === gainDb ? "default" : "outline"}
                                    aria-pressed={emphasis.gainDb === gainDb}
                                    onClick={() => form.setFieldValue("emphasis", { ...emphasis, gainDb })}
                                    disabled={isSubmitting}
                                >
                                    +{gainDb} dB
                                </Button>
                            ))}
                            {emphasis.mode === "punctuation" && (
                                <span className="text-muted-foreground">Bản thử: thêm dấu phẩy trước cụm khi tạo giọng; văn bản gốc được giữ nguyên.</span>
                            )}
                            {emphasis.mode === "pitch" && !pitchEnabled && (
                                <span className="text-muted-foreground">Chỉnh cao độ đang tắt. Chọn chế độ khác hoặc bỏ nhấn để tạo lại.</span>
                            )}
                            <Button type="button" size="sm" variant="ghost" onClick={() => form.setFieldValue("emphasis", null)} disabled={isSubmitting}>
                                Bỏ nhấn
                            </Button>
                        </>
                    )}
                    {text.length > 300 ? (
                        <span className="text-muted-foreground">Nhấn cụm hiện hỗ trợ tối đa 300 ký tự.</span>
                    ) : selectedPhrase && !canMark ? (
                        <span className="text-muted-foreground">Chọn trọn từ/cụm xuất hiện một lần, tối đa 12 từ và 100 ký tự.</span>
                    ) : !emphasis ? (
                        <span className="text-muted-foreground">Bôi đen từ/cụm trong văn bản để đặt nhấn.</span>
                    ) : null}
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
                                    ${(text.length * COST_PER_UNIT).toFixed(4)}
                                </span>&nbsp;
                                estimated
                            </span>
                        </Badge>
                        <div className="flex items-center gap-3">
                            <p className="text-xs tracking-tight">
                                {text.length.toLocaleString()}
                                <span className="text-muted-foreground">
                                    &nbsp;/&nbsp;{TEXT_MAX_LENGTH.toLocaleString()}
                                    &nbsp;characters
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
                                form.setFieldValue("emphasis", null);
                                setSelection(null);
                            }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
