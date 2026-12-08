"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { VOICE_PACK_DEMO_MAX_BYTES, VOICE_PACK_DEMO_TEXT, VOICE_PACK_LICENSES } from "@/lib/voice-packs";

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
      if (demo && demo.size > VOICE_PACK_DEMO_MAX_BYTES) throw new Error("Bản đọc thử không được quá 1 MB.");
      const response = await fetch("/api/voice-packs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId, license, consent, attribution, ...(demo && { demoBase64: await readDemo(demo) }) }),
      });
      const result = await response.json() as { id?: string; reused?: boolean; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error || "Không thể công bố giọng.");
      if (result.reused) setExistingId(result.id);
      else router.push(`/voice-packs/${result.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể công bố giọng.");
    } finally {
      setPending(false);
    }
  }}>
    <label className="block space-y-2 text-sm font-medium">Your voice
      <select className="block w-full rounded-lg border bg-background px-3 py-2" value={voiceId} onChange={(event) => {
        setVoiceId(event.target.value);
        setDemo(null);
        setConsent(false);
        setExistingId("");
      }}>
        {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.name} ({voice.language}){voice.isWavReference === null ? " · sẽ kiểm tra WAV khi đăng" : ""}</option>)}
      </select>
    </label>
    <audio key={voiceId} controls preload="none" className="w-full" src={`/api/voices/${voiceId}`} aria-label="Selected voice recording" />
    <label className="block space-y-2 text-sm font-medium">Giấy phép bản thu
      <select required className="block w-full rounded-lg border bg-background px-3 py-2" value={license} onChange={(event) => setLicense(event.target.value)}>
        <option value="" disabled>Chọn giấy phép</option>
        {VOICE_PACK_LICENSES.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
    <label className="block space-y-2 text-sm font-medium">Tên hoặc dòng ghi công ({license && license !== "CC0-1.0" ? "bắt buộc" : "không bắt buộc"})
      <input className="block w-full rounded-lg border bg-background px-3 py-2" maxLength={200} required={Boolean(license && license !== "CC0-1.0")} value={attribution} onChange={(event) => setAttribution(event.target.value)} />
    </label>
    <div className="space-y-2 text-sm">
      <label className="block font-medium" htmlFor="voice-pack-demo">WAV đọc thử do CLI tạo (không bắt buộc)</label>
      <p id="voice-pack-demo-help">Dùng đúng giọng đã chọn để tạo câu: <strong>{VOICE_PACK_DEMO_TEXT}</strong> Tệp tối đa 1 MB.</p>
      <input key={voiceId} id="voice-pack-demo" aria-describedby="voice-pack-demo-help" type="file" accept=".wav,audio/wav" onChange={(event) => setDemo(event.target.files?.[0] ?? null)} />
    </div>
    <label className="flex items-start gap-3 text-sm"><input className="mt-1" type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>Tôi có quyền chia sẻ các tệp này và được người nói đồng ý. Bản thu gốc sẽ tải được công khai; việc gỡ gói không thu hồi các bản đã tải.</span></label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {existingId && <p role="status" className="text-sm">Giọng này đã công bố. Không tạo bản trùng hay thay nội dung. <Link className="underline" href={`/voice-packs/${existingId}`}>Xem gói hiện có</Link></p>}
    <button className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50" type="submit" disabled={!license || !consent || pending}>{pending ? "Đang công bố…" : "Công bố gói giọng"}</button>
  </form>;
}
