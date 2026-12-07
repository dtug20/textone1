"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RemoveVoicePackButton({ packId }: { packId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return <div className="border-t pt-6">
    <button className="rounded-lg border border-destructive px-4 py-2 text-sm text-destructive" disabled={pending} onClick={async () => {
      if (!window.confirm("Remove this pack from the public library? Existing downloads cannot be revoked.")) return;
      setPending(true);
      const response = await fetch(`/api/voice-packs/${packId}`, { method: "DELETE" }).catch(() => null);
      if (response?.ok) router.push("/voice-packs");
      else { setError("Could not remove this pack."); setPending(false); }
    }}>Remove from library</button>
    {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
  </div>;
}
