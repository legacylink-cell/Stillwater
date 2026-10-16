import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

// One shared narration player for the whole app, so two voices never overlap.
let player: AudioPlayer | null = null;

async function ensureAudioMode() {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, interruptionMode: "doNotMix" });
}

export function getNarrator(): AudioPlayer | null {
  return player;
}

export async function prepareNarration(uri: string) {
  await ensureAudioMode();
  stopNarration();
  player = createAudioPlayer({ uri });
  player.volume = 1;
  return player;
}

// Fully release a player. Never use replace(null): iOS rejects a null AudioSource and crashes.
function release(p: AudioPlayer | null) {
  if (!p) return;
  try {
    p.pause();
    p.remove();
  } catch (e) {
    console.warn("[audio] release failed", e);
  }
}

export function stopNarration() {
  release(player);
  player = null;
}

// ---------- Ambient soundscapes (bundled, loop under the voice) ----------
const SOUNDS = {
  rain: require("../assets/sounds/rain.mp3"),
  ocean: require("../assets/sounds/ocean.mp3"),
  lullaby: require("../assets/sounds/lullaby.mp3"),
} as const;

export type Ambient = "off" | keyof typeof SOUNDS;
export const AMBIENTS: { id: Ambient; label: string; icon: string }[] = [
  { id: "off", label: "Silence", icon: "volume-x" },
  { id: "rain", label: "Rain", icon: "cloud-rain" },
  { id: "ocean", label: "Ocean", icon: "droplet" },
  { id: "lullaby", label: "Lullaby", icon: "music" },
];

let ambientPlayer: AudioPlayer | null = null;
let ambientKind: Ambient = "off";
let ambientLevel = 0.3;

// Per-sound balance (rain is broadband noise, so it reads loudest).
const SOUND_GAIN: Record<Exclude<Ambient, "off">, number> = { rain: 0.55, ocean: 0.8, lullaby: 1 };
// Under a speaking voice the soundscape sits far back; on its own it can be a bit fuller.
export const AMBIENT_UNDER_VOICE = 0.12;
export const AMBIENT_ALONE = 0.35;

function applyVolume() {
  if (ambientPlayer && ambientKind !== "off") ambientPlayer.volume = ambientLevel * SOUND_GAIN[ambientKind];
}

export function setAmbientLevel(level: number) {
  ambientLevel = level;
  applyVolume();
}

export async function setAmbient(kind: Ambient, play: boolean) {
  stopAmbient();
  ambientKind = kind;
  if (kind === "off") return;
  await ensureAudioMode();
  if (ambientKind !== kind) return; // changed again while waiting
  ambientPlayer = createAudioPlayer(SOUNDS[kind]);
  ambientPlayer.loop = true;
  applyVolume();
  if (play) ambientPlayer.play();
}

export function playAmbient() {
  if (ambientPlayer && ambientKind !== "off") ambientPlayer.play();
}

export function pauseAmbient() {
  ambientPlayer?.pause();
}

export function stopAmbient() {
  release(ambientPlayer);
  ambientPlayer = null;
  ambientKind = "off";
}
