import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

// One shared narration player for the whole app, so two voices never overlap.
let player: AudioPlayer | null = null;

async function ensureAudioMode() {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, interruptionMode: "doNotMix" });
}

export function getNarrator(): AudioPlayer {
  if (!player) player = createAudioPlayer(null);
  return player;
}

export async function prepareNarration(uri: string) {
  await ensureAudioMode();
  const p = getNarrator();
  p.pause();
  p.replace({ uri });
  p.muted = false;
  return p;
}

export function stopNarration() {
  if (!player) return;
  player.pause();
  player.replace(null);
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

export async function setAmbient(kind: Ambient, play: boolean) {
  if (!ambientPlayer) ambientPlayer = createAudioPlayer(null);
  ambientPlayer.pause();
  ambientKind = kind;
  if (kind === "off") {
    ambientPlayer.replace(null);
    return;
  }
  await ensureAudioMode();
  ambientPlayer.replace(SOUNDS[kind]);
  ambientPlayer.loop = true;
  ambientPlayer.volume = 0.4;
  if (play) ambientPlayer.play();
}

export function playAmbient() {
  if (ambientPlayer && ambientKind !== "off") ambientPlayer.play();
}

export function pauseAmbient() {
  ambientPlayer?.pause();
}

export function stopAmbient() {
  if (!ambientPlayer) return;
  ambientPlayer.pause();
  ambientPlayer.replace(null);
  ambientKind = "off";
}
