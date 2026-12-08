"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";

export function RemoveVoicePackButton({ packId }: { packId: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return <div className="border-t pt-6">
    <button className="rounded-lg border border-destructive px-4 py-2 text-sm text-destructive" disabled={pending} onClick={async () => {
      if (!window.confirm(t("packs.removeConfirm"))) return;
      setPending(true);
      const response = await fetch(`/api/voice-packs/${packId}`, { method: "DELETE" }).catch(() => null);
      if (response?.ok) router.push("/voice-packs");
      else { setError(t("packs.removeFailed")); setPending(false); }
    }}>{t("packs.remove")}</button>
    {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
  </div>;
}
