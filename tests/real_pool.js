const BY_REASON = {
  stress: [
    { body: "Pause. One slow breath changes the next hour.", url: "/breathe" },
    { body: "Your shoulders called. They'd like to drop a little." },
    { body: "Busy day? Three minutes of quiet still counts.", url: "/generate?mood=Overwhelmed" },
    { body: "Feeling wound up? Alpha waves can help you settle.", url: "/sounds?wave=alpha" },
    { body: "Unclench your jaw. Soften your hands. Now, one breath.", url: "/breathe" },
    { body: "Worry is loud. A few slow minutes make it quieter.", url: "/generate?mood=Anxious" },
  ],
  sleep: [
    { body: "Your body remembers rest. A slow few minutes helps tonight's sleep.", url: "/sounds?wave=delta" },
    { body: "Let tonight be easy. Delta sounds and soft pads are ready.", url: "/sounds?wave=delta" },
    { body: "Screens down, breath slow. Try 4-7-8 before bed.", url: "/breathe" },
    { body: "Rest is allowed here. A sleepy meditation is waiting.", url: "/generate?mood=Tired" },
    { body: "Racing mind at night? Theta waves help thoughts slow down.", url: "/sounds?wave=theta" },
  ],
  parenting: [
    { body: "A few quiet minutes for you, before everyone needs you." },
    { body: "You care for everyone. Who cares for you? Five minutes, just yours." },
    { body: "Calm parent, calmer home. One breath first.", url: "/breathe" },
    { body: "Hard moment today? Calm now is one tap away.", url: "/calm-now" },
  ],
  focus: [
    { body: "Clear the noise for five minutes, then come back sharper.", url: "/generate?mood=Unfocused" },
    { body: "One thing at a time. Start with this breath.", url: "/breathe" },
    { body: "Deep work ahead? Beta waves help you stay steady.", url: "/sounds?wave=beta" },
    { body: "Feeling foggy? Try 40 Hz gamma for clarity.", url: "/sounds?wave=gamma" },
  ],
  connection: [
    { body: "Come back to yourself first. Then to the people you love." },
    { body: "Presence is a gift. Practice it for five minutes." },
    { body: "Who made you smile lately? Sit with that for a moment.", url: "/generate?mood=Grateful" },
  ],
  grief: [
    { body: "Be gentle with yourself today. A soft few minutes is here." },
    { body: "However today feels, you don't have to hold it alone." },
    { body: "Heavy day? Slow breathing can carry some of the weight.", url: "/breathe" },
    { body: "It's okay to rest. A kind meditation is waiting.", url: "/generate?mood=Sad" },
  ],
};
const BY_TIME = {
  morning: [
    { body: "Good morning. Start the day from calm, not rush." },
    { body: "Before the day begins: three slow breaths.", url: "/breathe" },
    { body: "Set the tone for today with a few quiet minutes." },
  ],
  midday: [
    { body: "Halfway through the day. Time for a calm reset.", url: "/breathe" },
    { body: "A short pause now makes the afternoon lighter." },
    { body: "Lunch break calm: five minutes, eyes closed." },
  ],
  evening: [
    { body: "The day is done. Let it go, slowly." },
    { body: "Wind down with rain, ocean or soft pads.", url: "/sounds" },
    { body: "Evening calm: a meditation written for how today felt." },
  ],
  night: [
    { body: "Time to rest. Delta waves help you drift off.", url: "/sounds?wave=delta" },
    { body: "Lights low, breath slow. Sleep is close.", url: "/breathe" },
    { body: "Let your mind float. Sleep music is ready.", url: "/sounds?wave=delta" },
  ],
};
const GENERAL = [
  { body: "Your quiet minutes are waiting." },
  { body: "A slow breath, a softer day. Shall we?" },
  { body: "Come back to now. Just a few minutes." },
  { body: "Small moments of calm add up. Here's today's.", url: "/breathe" },
  { body: "Your favourites are ready to replay anytime.", url: "/journey" },
];
const STYLE_TAIL = {
  spiritual: " Breathe in peace.",
  practical: " Five minutes, then back to it.",
};
const CHECKIN = [
  "How are you, really?",
  "Before the day ends: how are you feeling?",
  "One tap: how was today, really?",
  "Check in with yourself. How's your heart today?",
  "What did today ask of you? Tell Stillwater.",
  "Name today's feeling. It helps it soften.",
];

const slot = (hhmm) => {
  const h = Number(hhmm.split(":")[0]);
  return h < 11 ? "morning" : h < 16 ? "midday" : h < 21 ? "evening" : "night";
};
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);
const USED_KEY = "reminders_used_v2";

function buildPool(p, ctx, lastWave) {
  const pool = [];
  for (const r of ctx.reasons ?? []) pool.push(...(BY_REASON[r] ?? []), ...(BY_REASON[r] ?? [])); // weight their reasons
  pool.push(...BY_TIME[slot(p.dailyTime)]);
  const kids = (ctx.kids ?? []).filter((k) => k.name);
  if (kids.length) {
    const k = kids[0].name;
    pool.push(
      { body: `Bedtime with ${k}? A calm story is one tap away.`, url: "/kids" },
      { body: `Balloon breaths with ${k} make winding down fun.`, url: "/kids-breathing?game=balloon" },
      { body: "Big feelings today? Calm now helps little ones settle.", url: "/calm-now" },
    );
  }
  if (lastWave) {
    pool.push({ body: "Your favourite sound is ready when you are.", url: `/sounds?wave=${lastWave}` });
  }
  if (!pool.length || !(ctx.reasons ?? []).length) pool.push(...GENERAL);
  const first = ctx.name?.trim().split(" ")[0];
  return pool.map((m, i) => ({
    ...m,
    title: first && i % 3 === 0 ? `${first}, a moment for you` : "Stillwater",
    body: m.body + (ctx.style && STYLE_TAIL[ctx.style] && i % 2 === 0 ? STYLE_TAIL[ctx.style] : ""),
  }));
}
function run(p, ctx, lastWave, days = 14, openHour = 7.5) {
  let usedStore = "[]"; const out = [];
  for (let d = 0; d < days; d++) {
    const pool = buildPool(p, ctx, lastWave);
    let used = new Set(JSON.parse(usedStore));
    let fresh = pool.filter((m) => !used.has(hash(m.body)));
    if (fresh.length < 7) { used = new Set(); fresh = pool; }
    const seed = 20400 + d;
    const ordered = [...new Map(fresh.map((m) => [m.body, m])).values()].sort((x, y) => (hash(x.body) ^ seed) - (hash(y.body) ^ seed));
    const sched = ordered.slice(0, 7); sched.forEach((m) => used.add(hash(m.body)));
    usedStore = JSON.stringify([...used]);
    out.push(sched[0].body.slice(0, 28));
  }
  return out;
}
const P = { daily: true, dailyTime: "08:00" };
const show = (label, ctx, lw = null) => { const r = run(P, ctx, lw); console.log(label, "unique:", new Set(r).size, "/14\n  ", r.join(" | ")); };
show("no about:", {});
show("stress:", { reasons: ["stress"] });
show("sleep+parenting kids:", { reasons: ["sleep", "parenting"], kids: [{ name: "Maya", age: 5 }], style: "spiritual" }, "delta");
