"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { VOICE_PACK_DEMO_MAX_BYTES, VOICE_PACK_DEMO_TEXT, VOICE_PACK_LICENSES } from "@/lib/voice-packs";
import { useI18n } from "@/i18n/client";

function readDemo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = reject;
    reader.onabort = reject;
    reader.readAsDataURL(file);
  });
}

export function PublishVoicePackForm({ voices }: { voices: { id: string; name: string; language: string; isWavReference: boolean | null }[] }) {
  const router = useRouter();
  const { t } = useI18n();
  const [voiceId, setVoiceId] = useState(voices[0].id);
  const [license, setLicense] = useState("");
  const [attribution, setAttribution] = useState("");
  const [demo, setDemo] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [existingId, setExistingId] = useState("");

  return <form className="space-y-5 rounded-xl border p-6" onSubmit={async (event) => {
    event.preventDefault();
    setError("");
    setExistingId("");
    if (pending) return;
    setPending(true);
    try {
      if (demo && demo.size > VOICE_PACK_DEMO_MAX_BYTES) throw new Error(t("publish.demoTooLarge"));
      const response = await fetch("/api/voice-packs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId, license, consent, attribution, ...(demo && { demoBase64: await readDemo(demo) }) }),
      });
      const result = await response.json() as { id?: string; reused?: boolean; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error || t("publish.failed"));
      if (result.reused) setExistingId(result.id);
      else router.push(`/voice-packs/${result.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : t("publish.failed"));
    } finally {
      setPending(false);
    }
  }}>
    <label className="block space-y-2 text-sm font-medium">{t("publish.yourVoice")}
      <select className="block w-full rounded-lg border bg-background px-3 py-2" value={voiceId} onChange={(event) => {
        setVoiceId(event.target.value);
        setDemo(null);
        setConsent(false);
        setExistingId("");
      }}>
        {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.name} ({voice.language}){voice.isWavReference === null ? t("publish.checkWav") : ""}</option>)}
      </select>
    </label>
    <audio key={voiceId} controls preload="none" className="w-full" src={`/api/voices/${voiceId}`} aria-label={t("publish.selectedRecording")} />
    <label className="block space-y-2 text-sm font-medium">{t("publish.license")}
      <select required className="block w-full rounded-lg border bg-background px-3 py-2" value={license} onChange={(event) => setLicense(event.target.value)}>
        <option value="" disabled>{t("publish.chooseLicense")}</option>
        {VOICE_PACK_LICENSES.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
    <label className="block space-y-2 text-sm font-medium">{t("publish.attribution", { requirement: t(license && license !== "CC0-1.0" ? "publish.required" : "publish.optional") })}
      <input className="block w-full rounded-lg border bg-background px-3 py-2" maxLength={200} required={Boolean(license && license !== "CC0-1.0")} value={attribution} onChange={(event) => setAttribution(event.target.value)} />
    </label>
    <div className="space-y-2 text-sm">
      <label className="block font-medium" htmlFor="voice-pack-demo">{t("publish.demo")}</label>
      <p id="voice-pack-demo-help">{t("publish.demoHelp")} <strong>{VOICE_PACK_DEMO_TEXT}</strong> {t("publish.demoMax")}</p>
      <input key={voiceId} id="voice-pack-demo" aria-describedby="voice-pack-demo-help" type="file" accept=".wav,audio/wav" onChange={(event) => setDemo(event.target.files?.[0] ?? null)} />
    </div>
    <label className="flex items-start gap-3 text-sm"><input className="mt-1" type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>{t("publish.consent")}</span></label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {existingId && <p role="status" className="text-sm">{t("publish.existing")} <Link className="underline" href={`/voice-packs/${existingId}`}>{t("publish.viewExisting")}</Link></p>}
    <button className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50" type="submit" disabled={!license || !consent || pending}>{pending ? t("publish.publishing") : t("publish.submit")}</button>
  </form>;
}
