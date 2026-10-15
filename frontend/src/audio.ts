import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

// One shared narration player for the whole app, so two voices never overlap.
let player: AudioPlayer | null = null;

export function getNarrator(): AudioPlayer {
  if (!player) player = createAudioPlayer(null);
  return player;
}

export async function prepareNarration(uri: string) {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, interruptionMode: "doNotMix" });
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
