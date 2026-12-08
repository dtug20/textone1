"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";

export function ModerationButtons({ packId }: { packId: string }) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function moderate(action: "hide" | "dismiss") {
    if (pending) return;
    if (action === "hide" && !window.confirm(t("packs.hideConfirm"))) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/voice-packs/${packId}/moderate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error(t("packs.moderateFailed"));
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : t("packs.moderateFailed"));
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={pending} onClick={() => void moderate("hide")} className="rounded border border-destructive px-3 py-1 text-sm text-destructive">{t("packs.hide")}</button>
      <button type="button" disabled={pending} onClick={() => void moderate("dismiss")} className="rounded border px-3 py-1 text-sm">{t("packs.dismiss")}</button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
