import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { Asset } from "expo-asset";

import type { WaveId } from "./brainwaves";

// One shared narration player for the whole app, so two voices never overlap.
let player: AudioPlayer | null = null;

async function ensureAudioMode() {
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: false,
    interruptionMode: "doNotMix",
    shouldPlayInBackground: true, // keeps a lullaby going with the screen locked (published builds)
  });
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
  pads: require("../assets/sounds/pads.mp3"),
  piano: require("../assets/sounds/piano.mp3"),
} as const;

export type Ambient = "off" | keyof typeof SOUNDS;
export const AMBIENTS: { id: Ambient; label: string; icon: string }[] = [
  { id: "off", label: "Silence", icon: "volume-x" },
  { id: "rain", label: "Rain", icon: "cloud-rain" },
  { id: "ocean", label: "Ocean", icon: "droplet" },
  { id: "pads", label: "Soft pads", icon: "moon" },
  { id: "piano", label: "Piano", icon: "star" },
  { id: "lullaby", label: "Lullaby", icon: "music" },
];

// ---------- Brainwave tones (stereo binaural beats + traditional tones, loop seamlessly) ----------
const TONES: Record<WaveId, number> = {
  delta: require("../assets/sounds/brainwaves/delta.mp3"),
  theta: require("../assets/sounds/brainwaves/theta.mp3"),
  alpha: require("../assets/sounds/brainwaves/alpha.mp3"),
  beta: require("../assets/sounds/brainwaves/beta.mp3"),
  gamma: require("../assets/sounds/brainwaves/gamma.mp3"),
  hz396: require("../assets/sounds/brainwaves/hz396.mp3"),
  hz432: require("../assets/sounds/brainwaves/hz432.mp3"),
  hz528: require("../assets/sounds/brainwaves/hz528.mp3"),
};

// Artwork shown on the iPhone lock screen / Control Center while audio plays.
// Prefer the bundled copy (a local file, no network); fall back to the server copy.
export const LOCK_SCREEN_ARTWORK = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api/artwork.png`;
const artworkCache = new Map<number, string>();
/** Local file for a bundled image (the meditation's nature scene, or the app icon as fallback). */
async function lockArtwork(scene?: number) {
  const mod = scene ?? require("../assets/images/lock-artwork.png");
  if (!artworkCache.has(mod)) {
    try {
      const a = Asset.fromModule(mod);
      await a.downloadAsync();
      if (a.localUri) artworkCache.set(mod, a.localUri);
    } catch {}
  }
  return artworkCache.get(mod) ?? LOCK_SCREEN_ARTWORK;
}

let lockPlayer: AudioPlayer | null = null;
let lockMeta: { title: string; artist: string; artworkUrl: string } | null = null;

/** Puts a player on the lock screen with Stillwater artwork. */
export async function showOnLockScreen(p: AudioPlayer | null, title: string, scene?: number) {
  if (!p) return;
  const meta = { title, artist: "Stillwater", artworkUrl: await lockArtwork(scene) };
  lockPlayer = p;
  lockMeta = meta;
  try {
    p.setActiveForLockScreen(true, meta);
  } catch {}
}

/** Re-sends the metadata once audio is actually playing; iOS can drop artwork set while the track was still loading. */
export function refreshLockScreen() {
  const p = lockPlayer;
  const meta = lockMeta;
  if (!p || !meta) return;
  setTimeout(() => {
    try {
      if (lockPlayer === p) p.updateLockScreenMetadata(meta);
    } catch {}
  }, 1200);
}

let tonePlayer: AudioPlayer | null = null;
// Told when the tone starts/stops playing from outside the app UI (lock screen, Control Center, a call).
let toneListener: ((playing: boolean) => void) | null = null;
export function setToneListener(fn: ((playing: boolean) => void) | null) {
  toneListener = fn;
}
let toneKind: WaveId | "off" = "off";
let toneLevel = 0.6;

// The Sounds tab registers how to end its session, so a meditation opening on top can stop it cleanly.
let soundsStop: (() => void) | null = null;
export function registerSoundsStop(fn: (() => void) | null) {
  soundsStop = fn;
}
export function stopSoundsSession() {
  soundsStop?.();
}

export function getTonePlayer() {
  return tonePlayer;
}

export function setToneLevel(level: number) {
  toneLevel = level;
  if (tonePlayer) tonePlayer.volume = level;
}

export async function setTone(kind: WaveId | "off", play: boolean, lockScreenTitle?: string, scene?: number) {
  stopTone();
  toneKind = kind;
  if (kind === "off") return;
  await ensureAudioMode();
  if (toneKind !== kind) return; // changed again while waiting
  tonePlayer = createAudioPlayer(TONES[kind]);
  tonePlayer.loop = true;
  tonePlayer.volume = toneLevel;
  const me = tonePlayer;
  me.addListener("playbackStatusUpdate", (st) => {
    if (tonePlayer === me && st.isLoaded && !st.isBuffering) toneListener?.(st.playing); // ignore replaced players
  });
  if (lockScreenTitle) await showOnLockScreen(tonePlayer, lockScreenTitle, scene);
  if (play) {
    tonePlayer?.play();
    refreshLockScreen();
  }
}

export function playTone() {
  tonePlayer?.play();
}

export function pauseTone() {
  tonePlayer?.pause();
}

export function stopTone() {
  release(tonePlayer);
  tonePlayer = null;
  toneKind = "off";
}

let ambientPlayer: AudioPlayer | null = null;
export function getAmbientPlayer() {
  return ambientPlayer;
}
let ambientKind: Ambient = "off";
let ambientLevel = 0.3;

// Per-sound balance (rain is broadband noise, so it reads loudest).
const SOUND_GAIN: Record<Exclude<Ambient, "off">, number> = { rain: 0.55, ocean: 0.8, lullaby: 1, pads: 0.85, piano: 0.9 };
// Slider value (0–1) → actual level. Under a voice the soundscape always sits far back.
export const ambientLevelFor = (slider: number, underVoice: boolean) => slider * (underVoice ? 0.3 : 0.9);

// ---------- Voice samples (voice picker) ----------
let samplePlayer: AudioPlayer | null = null;

export async function playSample(uri: string) {
  stopSample();
  await ensureAudioMode();
  samplePlayer = createAudioPlayer({ uri });
  samplePlayer.play();
  return samplePlayer;
}

export function stopSample() {
  release(samplePlayer);
  samplePlayer = null;
}

// ---------- Short bundled clips (Calm now) ----------
let clipPlayer: AudioPlayer | null = null;

export async function playClip(source: number) {
  stopClip();
  await ensureAudioMode();
  clipPlayer = createAudioPlayer(source);
  clipPlayer.play();
}

export function stopClip() {
  release(clipPlayer);
  clipPlayer = null;
}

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
