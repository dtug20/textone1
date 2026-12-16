"use client";

import { Fragment, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Languages, Loader2, Mic, Puzzle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectSeparator,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { VoiceAvatar } from "@/components/voice-avatar/voice-avatar";
import { useI18n } from "@/i18n/client";
import type { Locale } from "@/i18n/config";
import { languageLabel } from "@/i18n/languages";
import { regionLabel } from "@/i18n/regions";
import { useTRPC } from "@/trpc/client";

export type RealtimeVoiceOption = {
    id: string;
    name: string;
    language: string;
};

type Mode = "dub" | "transcribe";

const SPEECH_LANGUAGES = ["en", "vi"] as const;

const baseLanguage = (language: string) => language.toLowerCase().split("-")[0] || language.toLowerCase();

export function RealtimeSetup({ voices }: { voices: RealtimeVoiceOption[] }) {
    const { t, locale, intlLocale } = useI18n();
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const cloneId = useId();
    const [mode, setMode] = useState<Mode>("dub");
    const [source, setSource] = useState("en");
    const [target, setTarget] = useState("vi");
    const [voiceId, setVoiceId] = useState(
        voices.find((voice) => baseLanguage(voice.language) === "vi")?.id ?? voices[0]?.id ?? "",
    );
    const [cloneVoice, setCloneVoice] = useState(false);
    const [token, setToken] = useState("");
    const [expires, setExpires] = useState("");
    const [error, setError] = useState("");
    const [needsTopUp, setNeedsTopUp] = useState(false);
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);

    // Every available voice, grouped by language. The dubbing language comes first.
    const groups = useMemo(() => {
        const byLanguage = new Map<string, RealtimeVoiceOption[]>();
        for (const voice of voices) {
            const code = baseLanguage(voice.language);
            byLanguage.set(code, [...(byLanguage.get(code) ?? []), voice]);
        }
        return [...byLanguage.entries()]
            .map(([code, items]) => ({
                code,
                label: languageLabel(locale, code),
                voices: [...items].sort((a, b) => a.name.localeCompare(b.name, intlLocale)),
            }))
            .sort((a, b) => {
                if (a.code === target) return -1;
                if (b.code === target) return 1;
                return a.label.localeCompare(b.label, intlLocale);
            });
    }, [voices, locale, intlLocale, target]);

    const selected = voices.find((voice) => voice.id === voiceId);

    function changeTarget(next: string) {
        setTarget(next);
        if (selected && baseLanguage(selected.language) === next) return;
        const match = voices.find((voice) => baseLanguage(voice.language) === next);
        if (match) setVoiceId(match.id);
    }

    async function createSession() {
        setBusy(true);
        setError("");
        setNeedsTopUp(false);
        setToken("");
        setCopied(false);
        try {
            const response = await fetch("/api/realtime/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mode,
                    source,
                    target,
                    voiceId,
                    ...(mode === "dub" ? { cloneVoice } : {}),
                }),
            });
            const result = await response.json();
            if (!response.ok) {
                if (response.status === 402 || result.code === "INSUFFICIENT_CREDITS") {
                    setNeedsTopUp(true);
                }
                throw new Error(result.error || t("realtime.createFailed"));
            }
            setToken(result.token);
            setExpires(new Date(result.expires).toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit" }));
            void queryClient.invalidateQueries({
                queryKey: trpc.billing.getStatus.queryKey(),
            });
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : t("realtime.connectFailed"));
        } finally {
            setBusy(false);
        }
    }

    async function copyToken() {
        try {
            await navigator.clipboard.writeText(token);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setError(t("realtime.copyFailed"));
        }
    }

    const languageSelect = (value: string, onChange: (value: string) => void, disabled = false) => (
        <Select value={value} onValueChange={onChange} disabled={disabled}>
            <SelectTrigger className="w-full bg-white">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {SPEECH_LANGUAGES.map((code) => (
                    <SelectItem key={code} value={code}>
                        {languageLabel(locale, code)}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6">
            <div>
                <h2 className="text-xl font-semibold tracking-tight lg:text-2xl">{t("realtime.heading")}</h2>
                <p className="text-sm text-muted-foreground">{t("realtime.subtitle")}</p>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
                <section className="overflow-hidden rounded-xl border bg-background">
                    <SectionTitle icon={Languages} title={t("realtime.settings")} />

                    <div className="border-b border-dashed p-4">
                        <Field className="gap-2">
                            <FieldLabel>{t("realtime.mode")}</FieldLabel>
                            <ToggleGroup
                                type="single"
                                variant="outline"
                                value={mode}
                                onValueChange={(value) => value && setMode(value as Mode)}
                                className="w-full"
                            >
                                <ToggleGroupItem value="dub" className="flex-1">
                                    {t("realtime.modeDub")}
                                </ToggleGroupItem>
                                <ToggleGroupItem value="transcribe" className="flex-1">
                                    {t("realtime.modeTranscribe")}
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </Field>
                    </div>

                    <div className="grid gap-4 border-b border-dashed p-4 sm:grid-cols-2">
                        <Field className="gap-2">
                            <FieldLabel>{t("realtime.source")}</FieldLabel>
                            {languageSelect(source, setSource)}
                        </Field>
                        <Field className="gap-2" data-disabled={mode === "transcribe" || undefined}>
                            <FieldLabel>{t("realtime.target")}</FieldLabel>
                            {languageSelect(target, changeTarget, mode === "transcribe")}
                        </Field>
                    </div>

                    {mode === "dub" && (
                        <>
                            <div className="border-b border-dashed p-4">
                                <Field className="gap-2">
                                    <FieldLabel>{t("realtime.voice")}</FieldLabel>
                                    {groups.length === 0 ? (
                                        <p className="text-sm text-muted-foreground">{t("realtime.noVoices")}</p>
                                    ) : (
                                        <Select value={voiceId} onValueChange={setVoiceId}>
                                            <SelectTrigger className="h-auto w-full gap-1 rounded-lg bg-white px-2 py-1">
                                                <SelectValue>
                                                    {selected && <VoiceChoice voice={selected} locale={locale} />}
                                                </SelectValue>
                                            </SelectTrigger>
                                            <SelectContent className="max-h-80">
                                                {groups.map((group, index) => (
                                                    <Fragment key={group.code}>
                                                        {index > 0 && <SelectSeparator />}
                                                        <SelectGroup>
                                                            <SelectLabel>
                                                                {group.label} · {group.voices.length}
                                                            </SelectLabel>
                                                            {group.voices.map((voice) => (
                                                                <SelectItem key={voice.id} value={voice.id}>
                                                                    <VoiceChoice voice={voice} locale={locale} />
                                                                </SelectItem>
                                                            ))}
                                                        </SelectGroup>
                                                    </Fragment>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </Field>
                            </div>

                            <div className="flex items-start justify-between gap-4 p-4">
                                <div className="space-y-1">
                                    <label htmlFor={cloneId} className="flex items-center gap-2 text-sm font-medium">
                                        <Mic className="size-4 text-muted-foreground" />
                                        {t("realtime.clone")}
                                    </label>
                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                        {t("realtime.cloneHint")}
                                    </p>
                                </div>
                                <Switch
                                    id={cloneId}
                                    checked={cloneVoice}
                                    onCheckedChange={setCloneVoice}
                                    className="mt-0.5"
                                />
                            </div>
                        </>
                    )}
                </section>

                <aside className="overflow-hidden rounded-xl border bg-background lg:sticky lg:top-0">
                    <SectionTitle icon={KeyRound} title={t("realtime.tokenLabel")} />

                    <div className="space-y-4 p-4">
                        {token ? (
                            <Field className="gap-2">
                                <div className="flex gap-2">
                                    <Input
                                        readOnly
                                        value={token}
                                        aria-label={t("realtime.tokenLabel")}
                                        onFocus={(event) => event.currentTarget.select()}
                                        className="bg-white font-mono text-xs"
                                    />
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={copyToken}
                                        aria-label={t("realtime.copy")}
                                    >
                                        {copied ? <Check /> : <Copy />}
                                    </Button>
                                </div>
                                <FieldDescription>{t("realtime.tokenReady", { time: expires })}</FieldDescription>
                            </Field>
                        ) : (
                            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
                                <div className="rounded-full bg-muted p-3">
                                    <Puzzle className="size-5 text-muted-foreground" />
                                </div>
                                <p className="max-w-60 text-sm text-muted-foreground">{t("realtime.tokenEmpty")}</p>
                            </div>
                        )}

                        <Button
                            className="w-full"
                            disabled={busy || (mode === "dub" && !voiceId)}
                            onClick={createSession}
                        >
                            {busy && <Loader2 className="animate-spin" />}
                            {busy ? t("realtime.creating") : token ? t("realtime.recreate") : t("realtime.create")}
                        </Button>
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{t("realtime.sessionCost")}</span>
                            <Link href="/billing" className="font-medium text-foreground underline-offset-4 hover:underline">
                                {t("realtime.topUpLink")}
                            </Link>
                        </div>
                        {error && (
                            <div role="alert" className="space-y-2 text-sm text-destructive">
                                <p>{error}</p>
                                {needsTopUp && (
                                    <Button variant="outline" size="sm" asChild>
                                        <Link href="/billing">{t("realtime.topUpLink")}</Link>
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    );
}

function SectionTitle({ icon: Icon, title }: { icon: typeof Languages; title: string }) {
    return (
        <div className="flex items-center gap-2 border-b px-4 py-3">
            <Icon className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
        </div>
    );
}

function VoiceChoice({ voice, locale }: { voice: RealtimeVoiceOption; locale: Locale }) {
    const regionCode = voice.language.split("-")[1];
    const region = regionCode ? regionLabel(locale, regionCode.toUpperCase()) : "";

    return (
        <>
            <VoiceAvatar seed={voice.id} name={voice.name} className="ring-2 ring-white" />
            <span className="truncate text-sm font-medium tracking-tight">{voice.name}</span>
            {region && <span className="shrink-0 text-xs text-muted-foreground">{region}</span>}
        </>
    );
}
