// Brainwave sounds: what each frequency is, what it may help with, and how strong the evidence is.
// Wording stays honest: these support relaxation and are not a medical treatment.
import type { ImageSourcePropType } from "react-native";

export type WaveId = "delta" | "theta" | "alpha" | "beta" | "gamma" | "hz396" | "hz432" | "hz528";
export type Evidence = "Well studied" | "Emerging research" | "Traditional practice";

export type Wave = {
  id: WaveId;
  short: string; // chip label
  name: string;
  hz: string;
  state: string; // the state it guides you toward
  tagline: string;
  about: string;
  bestFor: string;
  evidence: Evidence;
  group: "research" | "traditional";
  icon: "moon" | "cloud" | "sun" | "zap" | "aperture" | "heart" | "anchor" | "music";
  defaultBed: "off" | "pads" | "piano" | "rain" | "ocean";
  scene: ImageSourcePropType;
};

export const WAVES: Wave[] = [
  {
    id: "delta",
    short: "Delta · sleep",
    name: "Delta",
    hz: "2 Hz",
    state: "Deep sleep",
    tagline: "Sink into deep, restful sleep",
    about:
      "Delta waves (0.5–4 Hz) are your brain's slowest rhythm. They lead during deep, dreamless sleep, when the body restores itself and the day's memories settle. A slow delta beat gives a racing mind something unhurried to follow as you drift off. Small studies link delta binaural beats with falling asleep more easily and sleeping more deeply.",
    bestFor: "Bedtime · waking in the night",
    evidence: "Emerging research",
    group: "research",
    icon: "moon",
    defaultBed: "pads",
    scene: require("../assets/images/scenes/scene_lullaby.jpg"),
  },
  {
    id: "theta",
    short: "Theta · deep calm",
    name: "Theta",
    hz: "6 Hz",
    state: "Deep relaxation",
    tagline: "Drift into a dreamy, meditative state",
    about:
      "Theta waves (4–8 Hz) appear in deep meditation, daydreaming and the soft edge just before sleep. Research on theta beats points to lower anxiety and a deeper sense of calm during meditation. A gentle way to quiet worry and let thoughts slow down.",
    bestFor: "Meditation · winding down · worry",
    evidence: "Emerging research",
    group: "research",
    icon: "cloud",
    defaultBed: "ocean",
    scene: require("../assets/images/scenes/scene_ocean.jpg"),
  },
  {
    id: "alpha",
    short: "Alpha · calm",
    name: "Alpha",
    hz: "10 Hz",
    state: "Relaxed calm",
    tagline: "Settle into calm, present awareness",
    about:
      "Alpha waves (8–12 Hz) rise when you close your eyes and relax while staying awake. They're the signature of calm alertness. Alpha is the most studied brainwave sound: several trials found alpha and theta beats lowered anxiety, for example in people waiting for surgery or dental care.",
    bestFor: "Stress · a calm break · after work",
    evidence: "Well studied",
    group: "research",
    icon: "sun",
    defaultBed: "rain",
    scene: require("../assets/images/scenes/breathe_calm.jpg"),
  },
  {
    id: "beta",
    short: "Beta · focus",
    name: "Beta",
    hz: "16 Hz",
    state: "Calm focus",
    tagline: "Stay clear and steady while you work",
    about:
      "Low beta waves (13–20 Hz) come with active, focused thinking. Beta beats have been studied for attention and alertness, with some studies showing steadier focus during long tasks. Best for reading, study or work, and not right before bed.",
    bestFor: "Study · reading · deep work",
    evidence: "Emerging research",
    group: "research",
    icon: "zap",
    defaultBed: "off",
    scene: require("../assets/images/scenes/today_morning.jpg"),
  },
  {
    id: "gamma",
    short: "Gamma · clarity",
    name: "Gamma",
    hz: "40 Hz",
    state: "Clarity",
    tagline: "Sharpen attention and memory",
    about:
      "Gamma waves (30–50 Hz) are linked with attention, learning and memory. 40 Hz sound is being researched at MIT and other labs for long-term brain health, and 40 Hz beats have shown small gains in attention and working memory. Use it when you want to feel bright and clear.",
    bestFor: "Learning · creative work · mornings",
    evidence: "Emerging research",
    group: "research",
    icon: "aperture",
    defaultBed: "off",
    scene: require("../assets/images/scenes/breathe_box.jpg"),
  },
  {
    id: "hz432",
    short: "432 Hz",
    name: "432 Hz",
    hz: "432 Hz",
    state: "Natural tuning",
    tagline: "A softer, warmer tone",
    about:
      "Some musicians tune to 432 Hz instead of the standard 440 Hz and describe it as warmer and calmer. One small study found a slightly lower heart rate while listening to 432 Hz music. Enjoy it for its gentle feel; the evidence is still limited.",
    bestFor: "Relaxing · quiet evenings",
    evidence: "Traditional practice",
    group: "traditional",
    icon: "music",
    defaultBed: "piano",
    scene: require("../assets/images/scenes/scene_off.jpg"),
  },
  {
    id: "hz528",
    short: "528 Hz",
    name: "528 Hz",
    hz: "528 Hz",
    state: "Renewal",
    tagline: "The tone of love and renewal",
    about:
      "528 Hz is one of the Solfeggio tones used in sound-healing traditions, often called the love frequency. A few early lab studies suggest relaxing effects, but strong evidence in people is still missing. Many people find it uplifting and peaceful.",
    bestFor: "Uplift · self-kindness",
    evidence: "Traditional practice",
    group: "traditional",
    icon: "heart",
    defaultBed: "pads",
    scene: require("../assets/images/scenes/today_evening.jpg"),
  },
  {
    id: "hz396",
    short: "396 Hz",
    name: "396 Hz",
    hz: "396 Hz",
    state: "Letting go",
    tagline: "Release tension and worry",
    about:
      "396 Hz is a Solfeggio tone traditionally used for letting go of fear and guilt. There is little scientific research on it; it's here for anyone who enjoys its low, grounding sound.",
    bestFor: "Letting go · grounding",
    evidence: "Traditional practice",
    group: "traditional",
    icon: "anchor",
    defaultBed: "rain",
    scene: require("../assets/images/scenes/scene_rain.jpg"),
  },
];

export const waveById = (id?: string | null) => WAVES.find((w) => w.id === id);

export const BRAINWAVE_DISCLAIMER =
  "Brainwave sounds support relaxation and are not a medical treatment. Don't listen while driving. If you have epilepsy or a seizure condition, ask your doctor first.";
