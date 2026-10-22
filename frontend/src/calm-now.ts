// "Calm now": a one-tap, ~90 second co-regulation guide for a parent mid-meltdown.
// Pre-written (works offline, instant). Narration clips are bundled in assets/sounds/calm.

export type CalmAge = "little" | "big";

export type CalmStep =
  | { kind: "say"; title: string; hint: string; lines: string[]; secs: number; clip: number }
  | { kind: "breathe"; title: string; hint: string; inWord: string; outWord: string; cycles: number; inSecs: number; outSecs: number; intro: number; inClip: number; outClip: number }
  | { kind: "parent"; title: string; hint: string; lines: string[]; secs: number; clip: number };

const CLIPS = {
  little_say: require("../assets/sounds/calm/little_say.mp3"),
  big_say: require("../assets/sounds/calm/big_say.mp3"),
  breathe_intro: require("../assets/sounds/calm/breathe_intro.mp3"),
  little_in: require("../assets/sounds/calm/little_in.mp3"),
  little_out: require("../assets/sounds/calm/little_out.mp3"),
  big_in: require("../assets/sounds/calm/big_in.mp3"),
  big_out: require("../assets/sounds/calm/big_out.mp3"),
  parent: require("../assets/sounds/calm/parent.mp3"),
};
export const BREATHE_INTRO_CLIP = CLIPS.breathe_intro;

const PARENT: CalmStep = {
  kind: "parent",
  title: "Now, for you",
  hint: "Their calm starts with yours",
  lines: ["Drop your shoulders.", "Unclench your jaw.", "Feel your feet on the floor.", "This is a moment, not a measure of you.", "You are the calm harbor."],
  secs: 27,
  clip: CLIPS.parent,
};

export const CALM_STEPS: Record<CalmAge, CalmStep[]> = {
  little: [
    {
      kind: "say",
      title: "Get low and say",
      hint: "Eye level, soft voice, slow words",
      lines: ["“I'm right here.”", "“You're safe.”", "“Big feelings are okay.”", "“I'm staying with you.”"],
      secs: 20,
      clip: CLIPS.little_say,
    },
    {
      kind: "breathe",
      title: "Breathe together",
      hint: "Breathe slowly where they can see you",
      inWord: "Smell the flower",
      outWord: "Blow out the candle",
      cycles: 4,
      inSecs: 4,
      outSecs: 6,
      intro: 4,
      inClip: CLIPS.little_in,
      outClip: CLIPS.little_out,
    },
    PARENT,
  ],
  big: [
    {
      kind: "say",
      title: "Get to their level and say",
      hint: "Quiet, slow, no lectures right now",
      lines: ["“You're really upset.”", "“That makes sense.”", "“I'm here. We'll figure it out together.”", "“Hug, or a little space?”"],
      secs: 24,
      clip: CLIPS.big_say,
    },
    {
      kind: "breathe",
      title: "Breathe together",
      hint: "Like a slow wave, in and out",
      inWord: "Breathe in slowly",
      outWord: "And slowly out",
      cycles: 4,
      inSecs: 4,
      outSecs: 6,
      intro: 4,
      inClip: CLIPS.big_in,
      outClip: CLIPS.big_out,
    },
    PARENT,
  ],
};

export const stepSecs = (s: CalmStep) => (s.kind === "breathe" ? s.intro + s.cycles * (s.inSecs + s.outSecs) : s.secs);
