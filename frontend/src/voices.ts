export type VoiceId = "natasha" | "charlotte" | "leona" | "mira" | "trinity";

// Real, human ElevenLabs voices. Guides lead meditations; storytellers read the Kids stories.
export const VOICES: { id: VoiceId; name: string; desc: string; kids: boolean }[] = [
  { id: "natasha", name: "Natasha", desc: "Gentle and warm, made for meditation", kids: false },
  { id: "charlotte", name: "Charlotte", desc: "Calm and relaxing, soft Australian", kids: false },
  { id: "trinity", name: "Trinity", desc: "Slow and soothing, made for sleep", kids: false },
  { id: "mira", name: "Mira", desc: "Dreamy British storyteller for bedtime", kids: true },
  { id: "leona", name: "Leona", desc: "Soft, cosy night-time storyteller", kids: true },
];
export const voicesFor = (kids: boolean) => VOICES.filter((v) => v.kids === kids);

export const isVoiceId = (v: unknown, kids = false): v is VoiceId => voicesFor(kids).some((x) => x.id === v);
export const voiceName = (id: VoiceId) => VOICES.find((v) => v.id === id)?.name ?? "Natasha";
