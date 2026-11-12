export type VoiceId = "shimmer" | "coral" | "sage" | "nova" | "alloy";

// Five women guides, each with her own warmth.
export const VOICES: { id: VoiceId; name: string; desc: string }[] = [
  { id: "coral", name: "Maya", desc: "Warm, motherly and kind" },
  { id: "shimmer", name: "Lena", desc: "Soft, light and close" },
  { id: "sage", name: "Elise", desc: "Calm, grounded and steady" },
  { id: "nova", name: "Nora", desc: "Gentle, with a soft smile" },
  { id: "alloy", name: "Claire", desc: "Clear, smooth and soothing" },
];

export const isVoiceId = (v: unknown): v is VoiceId => VOICES.some((x) => x.id === v);
export const voiceName = (id: VoiceId) => VOICES.find((v) => v.id === id)?.name ?? "Maya";
