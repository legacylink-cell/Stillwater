export type VoiceId = "shimmer" | "sage" | "coral" | "ash" | "onyx";

export const VOICES: { id: VoiceId; name: string; desc: string; gender: "Woman" | "Man" }[] = [
  { id: "shimmer", name: "Shimmer", desc: "Soft and airy, almost a whisper", gender: "Woman" },
  { id: "sage", name: "Sage", desc: "Calm, grounded and clear", gender: "Woman" },
  { id: "coral", name: "Coral", desc: "Warm and gently nurturing", gender: "Woman" },
  { id: "ash", name: "Ash", desc: "Soft, steady and reassuring", gender: "Man" },
  { id: "onyx", name: "Onyx", desc: "Deep, slow and soothing", gender: "Man" },
];

export const voiceName = (id: VoiceId) => VOICES.find((v) => v.id === id)?.name ?? "Shimmer";
