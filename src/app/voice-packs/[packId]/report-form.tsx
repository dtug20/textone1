"use client";

import { useState } from "react";
import { VOICE_PACK_REPORT_REASONS } from "@/lib/voice-packs";
import { useI18n } from "@/i18n/client";

const REPORT_REASON_IDS = Object.keys(VOICE_PACK_REPORT_REASONS) as (keyof typeof VOICE_PACK_REPORT_REASONS)[];

export function VoicePackReportForm({ packId }: { packId: string }) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  if (sent) return <p role="status" className="text-sm">{t("packs.reportSent")}</p>;

  return <details>
    <summary className="cursor-pointer text-sm underline">{t("packs.report")}</summary>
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
          throw new Error(result?.error || t("packs.reportFailed"));
        }
        setSent(true);
      } catch (error) {
        setError(error instanceof Error ? error.message : t("packs.reportFailed"));
      } finally {
        setPending(false);
      }
    }}>
      <label className="block text-sm">{t("packs.reason")}
        <select name="reason" required defaultValue="" className="mt-1 block w-full rounded border bg-background p-2">
          <option value="" disabled>{t("packs.chooseReason")}</option>
          {REPORT_REASON_IDS.map((id) => <option key={id} value={id}>{t(`packs.reportReason.${id}`)}</option>)}
        </select>
      </label>
      <label className="block text-sm">{t("packs.details")}
        <textarea name="details" maxLength={800} rows={3} className="mt-1 block w-full rounded border bg-background p-2" />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <button type="submit" disabled={pending} className="rounded border px-3 py-2 text-sm">{pending ? t("packs.sending") : t("packs.sendReport")}</button>
    </form>
  </details>;
}
