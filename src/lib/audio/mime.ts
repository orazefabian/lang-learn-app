/**
 * Audio types we store and serve, and the aliases browsers and phones use for
 * them. Safari and Chrome report an iPhone voice memo (.m4a) as `audio/x-m4a`
 * and a .wav as `audio/x-wav`; rejecting those made family recordings — the
 * point of the recordings feature — impossible to add. This file is pure so
 * the client can pre-check a file before uploading it.
 */
export const SUPPORTED_AUDIO_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
] as const;

const ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/aac": "audio/mp4",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
  "audio/x-mpeg": "audio/mpeg",
};

/** Strips parameters (`;codecs=…`), lowercases, and maps known aliases. */
export function normalizeAudioMimeType(raw: string | undefined | null): string {
  const base = (raw || "audio/webm").split(";")[0]?.trim().toLowerCase() || "audio/webm";
  return ALIASES[base] ?? base;
}

export function isSupportedAudioType(raw: string | undefined | null): boolean {
  return (SUPPORTED_AUDIO_TYPES as readonly string[]).includes(normalizeAudioMimeType(raw));
}
