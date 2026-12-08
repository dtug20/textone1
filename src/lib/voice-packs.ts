export const VITERBOX_ENGINE = {
  id: "viterbox",
  codeRepository: "https://github.com/iamdinhthuan/viterbox-tts.git",
  codeRevision: "ab17113687cb4fe327c2e1a870c09f570230ef35",
  checkpointRepository: "dolly-vn/viterbox",
  checkpointRevision: "6ddcc1430e2c1c67c5cf8e5c30b2c6952e6191db",
} as const;

export const VOICE_PACK_LICENSES = [
  "CC0-1.0",
  "CC-BY-4.0",
  "CC-BY-NC-4.0",
] as const;

export const VOICE_PACK_DEMO_TEXT = "Xin chào. Đây là bản thử giọng đọc.";
export const VOICE_PACK_DEMO_MAX_BYTES = 1_000_000;

export function isVoicePackWav(buffer: Buffer): boolean {
  return buffer.length >= 44 && buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WAVE";
}

export const VOICE_PACK_REPORT_REASONS = {
  consent: "Không có sự đồng ý của người nói",
  impersonation: "Mạo danh hoặc gây hiểu nhầm",
  license: "Sai giấy phép hoặc ghi công",
  other: "Lý do khác",
} as const;

export function voicePackManifest(pack: {
  id: string;
  name: string;
  description: string | null;
  language: string;
  license: string;
  attribution?: string | null;
  sha256: string;
  sizeBytes: number;
}) {
  return {
    schemaVersion: 1,
    kind: "textone.voice-pack",
    id: pack.id,
    name: pack.name,
    description: pack.description,
    language: pack.language,
    license: pack.license,
    ...(pack.attribution && { attribution: pack.attribution }),
    engine: VITERBOX_ENGINE,
    reference: {
      path: "reference.wav",
      url: `/api/voice-packs/${pack.id}/reference`,
      sha256: pack.sha256,
      sizeBytes: pack.sizeBytes,
      mediaType: "audio/wav",
    },
  };
}
