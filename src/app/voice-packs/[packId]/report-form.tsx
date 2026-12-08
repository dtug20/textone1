"use client";

import { useState } from "react";
import { VOICE_PACK_REPORT_REASONS } from "@/lib/voice-packs";

export function VoicePackReportForm({ packId }: { packId: string }) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  if (sent) return <p role="status" className="text-sm">Đã ghi nhận báo cáo cho gói giọng này.</p>;

  return <details>
    <summary className="cursor-pointer text-sm underline">Báo cáo giọng</summary>
    <form className="mt-3 space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      if (pending) return;
      const fields = new FormData(event.currentTarget);
      setPending(true);
      setError("");
      try {
        const response = await fetch(`/api/voice-packs/${packId}/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: fields.get("reason"), details: fields.get("details") }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => null) as { error?: string } | null;
          throw new Error(result?.error || "Chưa gửi được báo cáo.");
        }
        setSent(true);
      } catch (error) {
        setError(error instanceof Error ? error.message : "Chưa gửi được báo cáo.");
      } finally {
        setPending(false);
      }
    }}>
      <label className="block text-sm">Lý do
        <select name="reason" required defaultValue="" className="mt-1 block w-full rounded border bg-background p-2">
          <option value="" disabled>Chọn lý do</option>
          {Object.entries(VOICE_PACK_REPORT_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="block text-sm">Chi tiết (không bắt buộc)
        <textarea name="details" maxLength={800} rows={3} className="mt-1 block w-full rounded border bg-background p-2" />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <button type="submit" disabled={pending} className="rounded border px-3 py-2 text-sm">{pending ? "Đang gửi…" : "Gửi báo cáo"}</button>
    </form>
  </details>;
}
