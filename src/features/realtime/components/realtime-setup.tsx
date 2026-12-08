"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

export type RealtimeVoiceOption = {
    id: string;
    name: string;
    language: string;
};

export function RealtimeSetup({ voices }: { voices: RealtimeVoiceOption[] }) {
    const { t, intlLocale } = useI18n();
    const [mode, setMode] = useState("dub");
    const [source, setSource] = useState("en");
    const [target, setTarget] = useState("vi");
    const [voiceId, setVoiceId] = useState(voices.find((voice) => voice.language.startsWith("vi"))?.id ?? "");
    const [cloneVoice, setCloneVoice] = useState(false);
    const [token, setToken] = useState("");
    const [expires, setExpires] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function createSession() {
        setBusy(true); setError(""); setToken("");
        try {
            const response = await fetch("/api/realtime/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mode, source, target, voiceId, ...(mode === "dub" ? { cloneVoice } : {}) }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || t("realtime.createFailed"));
            setToken(result.token); setExpires(new Date(result.expires).toLocaleTimeString(intlLocale));
        } catch (error) { setError(error instanceof Error ? error.message : t("realtime.connectFailed")); }
        finally { setBusy(false); }
    }

    const field = "mt-2 block w-full rounded-md border bg-background p-3";
    return <main className="mx-auto w-full max-w-3xl space-y-6 p-6 md:p-10">
        <div><p className="text-sm text-muted-foreground">{t("realtime.eyebrow")}</p><h1 className="mt-2 text-3xl font-semibold">{t("realtime.title")}</h1><p className="mt-3 text-muted-foreground">{t("realtime.intro")}</p></div>
        <section className="space-y-5 rounded-xl border p-6">
            <label className="block">{t("realtime.mode")}<select className={field} value={mode} onChange={(e) => setMode(e.target.value)}><option value="dub">{t("realtime.modeDub")}</option><option value="transcribe">{t("realtime.modeTranscribe")}</option></select></label>
            <div className="grid gap-4 sm:grid-cols-2"><label>{t("realtime.source")}<select className={field} value={source} onChange={(e) => setSource(e.target.value)}><option value="en">English</option><option value="vi">Tiếng Việt</option></select></label>
            <label>{t("realtime.target")}<select disabled={mode === "transcribe"} className={field} value={target} onChange={(e) => { setTarget(e.target.value); setVoiceId(voices.find((voice) => voice.language.startsWith(e.target.value))?.id ?? ""); }}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></label></div>
            {mode === "dub" && <label className="block">{t("realtime.voice")}<select className={field} value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>{voices.filter((voice) => voice.language.startsWith(target)).map((voice) => <option key={voice.id} value={voice.id}>{voice.name} · {voice.language}</option>)}</select></label>}
            {mode === "dub" && <div className="space-y-2 rounded-lg border bg-muted/30 p-4">
                <label className="flex cursor-pointer items-center gap-3 font-medium">
                    <input type="checkbox" className="size-4 accent-primary" checked={cloneVoice} onChange={(e) => setCloneVoice(e.target.checked)} />
                    <span>{t("realtime.clone")}</span>
                </label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                    <strong>{t("realtime.cloneNoteLabel")}</strong> {t("realtime.cloneNoteBefore")} <strong>{t("realtime.cloneNoteStrong")}</strong> {t("realtime.cloneNoteAfter")}
                </p>
            </div>}
            <p className="text-sm text-muted-foreground">{t("realtime.sessionInfo")}</p>
            <Button disabled={busy || (mode === "dub" && !voiceId)} onClick={createSession}>{busy ? t("realtime.creating") : t("realtime.create")}</Button>
            {error && <p role="alert" className="text-destructive">{error}</p>}
            {token && <div className="space-y-3"><p>{t("realtime.tokenInfo", { time: expires })}</p><textarea aria-label={t("realtime.tokenLabel")} readOnly value={token} className={field} rows={3} /><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(token); } catch { setError(t("realtime.copyFailed")); } }}>{t("realtime.copy")}</Button></div>}
        </section>
        <section className="rounded-xl border p-6"><h2 className="text-lg font-semibold">{t("realtime.testTitle")}</h2><ol className="mt-3 list-decimal space-y-2 pl-5"><li>{t("realtime.step1")}</li><li>{t("realtime.step2")}</li><li>{t("realtime.step3")}</li><li>{t("realtime.step4")}</li></ol><p className="mt-4 text-sm text-muted-foreground">{t("realtime.testNote")}</p></section>
    </main>;
}
