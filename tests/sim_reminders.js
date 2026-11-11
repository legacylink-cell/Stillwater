// Simulates reminders.ts rotation: user opens app every day at 07:30, daily reminder at 08:00.
const BY_REASON = { stress: ["s1","s2","s3","s4","s5","s6"], sleep: ["z1","z2","z3","z4","z5"] };
const BY_TIME = { morning: ["m1","m2","m3"] };
const GENERAL = ["g1","g2","g3","g4","g5"];
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);
function buildPool(reasons, style) {
  const pool = [];
  for (const r of reasons) pool.push(...BY_REASON[r], ...BY_REASON[r]);
  pool.push(...BY_TIME.morning);
  if (!reasons.length) pool.push(...GENERAL);
  return pool.map((b, i) => (style && i % 2 === 0 ? b + "+tail" : b));
}
function run(reasons, style, days = 14) {
  let usedStore = [];
  const delivered = [];
  for (let d = 0; d < days; d++) {
    const pool = buildPool(reasons, style);
    let used = new Set(usedStore);
    let fresh = pool.filter((m) => !used.has(hash(m)));
    if (fresh.length < 7) { used = new Set(); fresh = pool; }
    const seed = 20400 + d;
    const ordered = [...new Set(fresh)].sort((x, y) => (hash(x) ^ seed) - (hash(y) ^ seed));
    const sched = ordered.slice(0, 7);
    sched.forEach((m) => used.add(hash(m)));
    usedStore = [...used];
    delivered.push(sched[0]); // today's 08:00 notification (app opened at 07:30, later ones get cancelled tomorrow)
  }
  return delivered;
}
console.log("no reasons      :", run([], null).join(" "));
console.log("stress          :", run(["stress"], null).join(" "));
console.log("stress+sleep    :", run(["stress", "sleep"], null).join(" "));
console.log("sleep spiritual :", run(["sleep"], "spiritual").join(" "));
