import "server-only";

export function isVoicePackModerator(userId: string | null): boolean {
  if (!userId) return false;
  return (process.env.VOICE_PACK_MODERATOR_USER_IDS ?? "")
    .split(",")
    .some((id) => id.trim() === userId);
}
