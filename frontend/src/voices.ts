export type VoiceId = "natasha" | "charlotte" | "leona" | "mira" | "trinity" | "lumiere";

// Real, human ElevenLabs voices. "adults" guide meditations, "kids" read Kids stories, "both" appear in each list.
type For = "adults" | "kids" | "both";
export const VOICES: { id: VoiceId; name: string; desc: string; for: For }[] = [
  { id: "natasha", name: "Natasha", desc: "Gentle and warm, made for meditation", for: "adults" },
  { id: "charlotte", name: "Charlotte", desc: "Meditation and relaxation, soft and steady", for: "both" },
  { id: "lumiere", name: "Lumiere", desc: "Calm, soothing and meditative", for: "both" },
  { id: "trinity", name: "Trinity", desc: "Slow and soothing, made for sleep", for: "adults" },
  { id: "mira", name: "Mira", desc: "Dreamy British storyteller for bedtime", for: "kids" },
  { id: "leona", name: "Leona", desc: "Soft, cosy night-time storyteller", for: "kids" },
];
export const voicesFor = (kids: boolean) => VOICES.filter((v) => v.for === "both" || v.for === (kids ? "kids" : "adults"));

export const isVoiceId = (v: unknown, kids = false): v is VoiceId => voicesFor(kids).some((x) => x.id === v);
export const voiceName = (id: VoiceId) => VOICES.find((v) => v.id === id)?.name ?? "Natasha";
