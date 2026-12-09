// "The Ship That Rolled at the Dock" (SS Eastland, Chicago River, 24 July 1915): the timeline of an
// ~86.6 s vertical short, every cut timed to voice/words.json (228 words, last end 86.2 s).
// World layout (metres): river water y=0 for z>0; stone wharf y=0.6 for z in [-20,0]; hull 80 x 12 m
// at (0,0,8), deck y=3, upper deck y=5, lifeboats y=7; far bank / 1915 buildings z=55..90; the
// bookshelf analogy at (-200,0,0); the consequence desk at (6,0,-12); cranes at the original wharf
// in the golden coda (same hull, repainted grey).
// Camera grammar: hard cuts on place/time jumps, smootherstep glides 18-40 f, creeping holds,
// 7-frame sign-flipping impact kicks. No lens is ever inside the hull or a building: ship cameras stay
// on the wharf side (z <= -5) or the far side (z >= 17); analogy cameras hug (-195..-185, 1..3, -12..-6).
export const FPS = 30;
export const TOTAL = 2597; // 86.567 s: the narration's exact length (last word ends 86.2 s)
export const D0 = 0; // water datum
export type V3 = [number, number, number];

// ---------------- the place ----------------
export const WATER_Y = 0;
export const WHARF_Y = 0.6;
export const WHARF_Z0 = -20;
export const WHARF_Z1 = 0;
export const SHIP: V3 = [0, 0, 8];
export const SHIP_L = 80;
export const SHIP_B = 12;
export const DECK_Y = 3;
export const UPPER_Y = 5;
export const LIFEBYOY_Y = 7;
export const FAR_BANK_Z = 55;
export const BUILDING_Z1 = 90;
export const ANALOG: V3 = [-200, 0, 0];
export const DESK: V3 = [6, 0, -12];
export const CRANE: V3 = [0, 0, -12];

/** front-row faces the close lenses rack focus to (eyes, not feet) */
export const FOCUS = {
  hook: [-6, 4.4, 4] as V3,
  boarders: [-14, 5.7, 1] as V3,
  lifeboats: [4, 7.2, 4] as V3,
  rescue: [-4, 1.7, -1] as V3,
  strollers: [4, 1.7, -4] as V3,
};

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

// ---------------- story physics (tau = story seconds) ----------------
export const LIST_1_T = 31.24;  // "listed" to one side
export const BALLAST_T = 34.32; // "ballast tanks to straighten her"
export const LIST_2_T = 36.78;  // "listed the other way"
/** small pre-capsize list: rotation.x, positive = toward the wharf side */
export const listAt = (tau: number) =>
  0.2 * smooth((tau - LIST_1_T) / 0.6) * (1 - smooth((tau - BALLAST_T) / 0.7))
  - 0.17 * smooth((tau - LIST_2_T) / 0.5) * (1 - smooth((tau - 38.3) / 0.5));

export const CAPSIZE_T = 39.0;  // "At 7.30, she rolled..." — the roll starts
export const ROLL_DUR = 1.2;
export const ROLL_MAX = 1.4;    // rad, on her side
/** hull rotation.x from upright to fully over */
export const rollAt = (tau: number) => ROLL_MAX * smooth((tau - CAPSIZE_T) / ROLL_DUR);

export const RIPPLE_T = 40.2;   // "rolled over into twenty feet of water"
/** splash envelope (0..1) and expanding ring radius (m) */
export const rippleAt = (tau: number) => {
  const dt = tau - RIPPLE_T;
  return dt <= 0 ? 0 : Math.min(1, dt / 0.1) * Math.exp(-dt * 0.55);
};
export const rippleRadius = (tau: number) => Math.max(0, (tau - RIPPLE_T) * 11);

export const COLLAPSE_T = 66.6; // "a few people lean to one side" (bookshelf starts to lean)
export const TIP_T = 68.1;      // "over it goes"
/** bookshelf lean and final tip, around x = -200 */
export const leanAt = (tau: number) => 0.5 * smooth((tau - COLLAPSE_T) / 0.9);
export const tipAt = (tau: number) => 1.25 * smooth((tau - TIP_T) / 0.85);

export const RAISE_T = 78.3;    // "She was raised" — cranes take the strain
/** lift factor 0 (on the bottom) to 1 (clear of the water) */
export const raiseAt = (tau: number) => smooth((tau - (RAISE_T - 0.25)) / 1.3);

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type Crowd = "none" | "picnic" | "boarders" | "workers" | "runners" | "rescue" | "officials" | "strollers";
export type ShotDef = { id: number; a: number; b: number; light: Light; crowd: Crowd; tau: (t: number) => number };
export const SHOTS: ShotDef[] = [
  // 1   0- 250 hook: the ship already rolling at the dock (flash-forward); white flash at 210
  { id: 1, a: 0, b: 250, light: "day", crowd: "picnic", tau: (t) => 40.0 + 0.03 * t },
  // 2 250- 377 "a company picnic on the Chicago River"
  { id: 2, a: 250, b: 377, light: "day", crowd: "picnic", tau: () => 16.0 },
  // 3 377- 453 ship profile: the "Speed Queen of the Great Lakes"
  { id: 3, a: 377, b: 453, light: "day", crowd: "none", tau: () => 14.0 },
  // 4 453- 668 "2,500 people were aboard ... on the open upper decks"
  { id: 4, a: 453, b: 668, light: "day", crowd: "boarders", tau: (t) => 16.6 + 0.02 * (t - 15.1) },
  // 5 668- 888 "extra lifeboats and concrete were added up top"
  { id: 5, a: 668, b: 888, light: "day", crowd: "workers", tau: (t) => 23.6 + 0.03 * (t - 22.27) },
  // 6 888-1148 "listed to one side ... ballast ... listed the other way"
  { id: 6, a: 888, b: 1148, light: "day", crowd: "boarders", tau: (t) => t },
  // 7 1148-1334 "At 7.30, she rolled over" — the capsize
  { id: 7, a: 1148, b: 1334, light: "day", crowd: "runners", tau: (t) => t },
  // 8 1334-1427 "Luckily, the Eastland never left the dock"
  { id: 8, a: 1334, b: 1427, light: "day", crowd: "none", tau: () => 43.8 },
  // 9 1427-1566 "Unluckily, that is where 844 people died"
  { id: 9, a: 1427, b: 1566, light: "day", crowd: "rescue", tau: (t) => 47.6 + 0.05 * (t - 47.57) },
  // 10 1566-1680 analogy: a wide bowl, weight low (place B)
  { id: 10, a: 1566, b: 1680, light: "day", crowd: "none", tau: () => 54.0 },
  // 11 1680-1920 analogy: bookshelf loaded only on the top shelf
  { id: 11, a: 1680, b: 1920, light: "day", crowd: "none", tau: () => 57.5 },
  // 12 1920-2088 analogy: a few lean, and over it goes
  { id: 12, a: 1920, b: 2088, light: "day", crowd: "none", tau: (t) => t },
  // 13 2088-2220 "stability was calculated instead of guessed" (the desk)
  { id: 13, a: 2088, b: 2220, light: "day", crowd: "officials", tau: () => 71.2 },
  // 14 2220-2336 inspectors, lifeboat drills
  { id: 14, a: 2220, b: 2336, light: "day", crowd: "officials", tau: (t) => 73.4 + 0.04 * (t - 74.0) },
  // 15 2336-2435 "She was raised" — cranes at the wharf, golden
  { id: 15, a: 2336, b: 2435, light: "golden", crowd: "none", tau: (t) => t },
  // 16 2435-2510 grey gunboat USS Wilmette
  { id: 16, a: 2435, b: 2510, light: "golden", crowd: "none", tau: () => 80.2 },
  // 17 2510-2597 "thirty years training sailors ... never carried passengers again"
  { id: 17, a: 2510, b: TOTAL, light: "golden", crowd: "strollers", tau: () => 84.5 },
];
/** crossfades (frames) at softer scene changes; big place/time jumps are hard cuts: 7, 10, 13, 15 */
export const XFADE: Record<number, number> = { 2: 6, 3: 6, 4: 8, 5: 8, 6: 8, 8: 6, 9: 6, 11: 8, 12: 8, 14: 6, 16: 8, 17: 8 };
export const FLASH_AT = 210;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
const T = (f: number) => f / FPS;
/** push-in factor since f0: the subject grows ~rate per frame; `punch` raises it (with 8 f soft edges) for the first n frames */
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });

// ---- framings ----
// shot 1 (hook): a rolling 3/4 on the wharf side, closing on her side as the flash lands
const S1a = (f: number) => dolly([36, 6.0, -20], [0, 3.5, 7], pushK(f, 0, 0.0015), { fov: 48, roll: 0.07 });
const S1b = (f: number) => dolly([26, 4.6, -15], [0, 3.2, 6], pushK(f, 96, 0.0019), { fov: 44, roll: -0.06 });
const S1c = (f: number) => dolly([17, 3.4, -12], [-4, 2.8, 5], pushK(f, 180, 0.0022, 0.004, 28), { fov: 40, roll: 0.08 });
// shot 2: the river and the picnic from the far bank, then down onto the wharf
const S2a = (f: number) => dolly([-30, 7.0, 36], [0, 4.0, 6], pushK(f, 250, 0.0014), { fov: 50, roll: -0.03 });
const S2b = (f: number) => dolly([-19, 4.6, 27], [0, 4.2, 5], pushK(f, 310, 0.0018), { fov: 44, roll: 0.04 });
// shot 3: the whole hull in profile ("Speed Queen"), then the bow and her name
const S3a = (f: number) => dolly([-48, 11, -44], [0, 4, 6], pushK(f, 377, 0.0012), { fov: 54 });
const S3b = (f: number) => dolly([-30, 6, -28], [-10, 4, 6], pushK(f, 415, 0.0017), { fov: 46, roll: 0.075 });
// shot 4: gangplanks and the queue, then faces on the open upper deck
const S4a = (f: number) => dolly([10, 2.8, -9], [2, 4.0, 6], pushK(f, 453, 0.0016), { fov: 46 });
const S4b = (f: number) => dolly([-7, 2.4, -8], [-12, 4.6, 4], pushK(f, 540, 0.0018), { fov: 42, roll: -0.05 });
const S4c = (f: number) => dolly([-15, 4.2, -6], FOCUS.boarders, pushK(f, 610, 0.0022), { fov: 32, roll: 0.035 });
// shot 5: workers lifting the extra lifeboats and concrete up top
const S5a = (f: number) => dolly([12, 2.6, -11], [4, 6.5, 7], pushK(f, 668, 0.0015), { fov: 46 });
const S5b = (f: number) => dolly([6, 6.2, -8], [3, 7.2, 6], pushK(f, 780, 0.002), { fov: 36, roll: -0.08 });
// shot 6: the slow list, the ballast water, then the list the other way
const S6a = (f: number) => dolly([20, 3.6, -14], [0, 4, 7], pushK(f, 888, 0.0014), { fov: 46, roll: -0.07 });
const S6b = (f: number) => dolly([12, 3.0, -11], [0, 4, 7], pushK(f, 1000, 0.0018), { fov: 42, roll: 0.075 });
const S6c = (f: number) => dolly([-18, 3.4, -13], [0, 4, 7], pushK(f, 1080, 0.0018), { fov: 44, roll: -0.08 });
// shot 7 (capsize): 3/4 from the wharf, x 25..45, z -22..-13, never in the hull or the water
const S7a = (f: number) => dolly([42, 7.0, -22], [0, 4, 6], pushK(f, 1148, 0.0015), { fov: 48, roll: -0.07 });
const S7b = (f: number) => dolly([30, 4.8, -16], [0, 3.5, 6], pushK(f, 1230, 0.0019), { fov: 44, roll: 0.085 });
const S7c = (f: number) => dolly([25, 3.6, -13], [-2, 3.0, 5], pushK(f, 1300, 0.0022), { fov: 40, roll: -0.06 });
// shot 8: her on her side, twenty feet from the wharf
const S8a = (f: number) => dolly([12, 2.6, -13], [0, 2.6, 6], pushK(f, 1334, 0.0016), { fov: 46 });
const S8b = (f: number) => dolly([5, 2.0, -10], [0, 2.2, 5], pushK(f, 1390, 0.0019), { fov: 40, roll: 0.04 });
// shot 9: the rescue at the wharf edge, then the faces of the people pulling others out
const S9a = (f: number) => dolly([-14, 3.4, -15], [0, 1.8, 6], pushK(f, 1427, 0.0015), { fov: 48 });
const S9b = (f: number) => dolly([-6, 2.1, -7], FOCUS.rescue, pushK(f, 1510, 0.002), { fov: 34, roll: -0.075 });
// shots 10-12 (place B): the wide bowl, the loaded top shelf, the lean and the tip
const S10a = (f: number) => dolly([-187, 2.4, -10], [-200, 1.2, 0], pushK(f, 1566, 0.0016), { fov: 42 });
const S10b = (f: number) => dolly([-194, 1.7, -6.5], [-200, 1.0, 0], pushK(f, 1625, 0.0022), { fov: 32, roll: 0.035 });
const S11a = (f: number) => dolly([-186, 2.6, -11], [-200, 1.7, 0], pushK(f, 1680, 0.0014), { fov: 44 });
const S11b = (f: number) => dolly([-193, 3.0, -7.5], [-200, 2.6, 0], pushK(f, 1800, 0.0018), { fov: 34, roll: -0.08 });
const S12a = (f: number) => dolly([-185, 2.2, -12], [-200, 1.7, 0], pushK(f, 1920, 0.0015), { fov: 46, roll: 0.05 });
const S12b = (f: number) => dolly([-188, 1.8, -9], [-200, 1.3, 0], pushK(f, 2010, 0.0019), { fov: 42, roll: -0.085 });
const S12c = (f: number) => dolly([-191, 2.4, -8], [-200, 1.0, 0], pushK(f, 2050, 0.0022), { fov: 40, roll: 0.07 });
// shots 13-14: the calculation at the desk, then the drill on the boat
const S13a = (f: number) => dolly([12, 2.2, -5], [6, 1.25, -12], pushK(f, 2088, 0.0016), { fov: 38 });
const S13b = (f: number) => dolly([9.5, 1.8, -4], [6, 1.2, -12], pushK(f, 2150, 0.002), { fov: 34, roll: 0.03 });
const S14a = (f: number) => dolly([14, 2.6, -3], [6, 1.5, -12], pushK(f, 2220, 0.0015), { fov: 44 });
const S14b = (f: number) => dolly([15, 4.2, -9], [3, 6.4, 6], pushK(f, 2280, 0.0018), { fov: 46, roll: -0.06 });
// shots 15-17 (golden): the cranes lift her, the grey gunboat, sailors who never took passengers
const S15a = (f: number) => dolly([40, 6.5, -21], [0, 5.0, 6], pushK(f, 2336, 0.0015), { fov: 50, roll: -0.05 });
const S15b = (f: number) => dolly([27, 4.2, -15], [0, 5.0, 6], pushK(f, 2390, 0.0019), { fov: 42, roll: 0.07 });
const S16a = (f: number) => dolly([-46, 10, -40], [0, 5, 6], pushK(f, 2435, 0.0014), { fov: 54 });
const S16b = (f: number) => dolly([-30, 6, -23], [-18, 5, 6], pushK(f, 2475, 0.0018), { fov: 44, roll: 0.075 });
const S17a = (f: number) => dolly([12, 2.6, -12], [0, 5, 8], pushK(f, 2510, 0.0016), { fov: 46 });
const S17b = (f: number) => dolly([8, 2.0, -7], FOCUS.strollers, pushK(f, 2555, 0.0021), { fov: 34, roll: -0.07 });

const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 96, dur: 36, s: S1b }, { f: 180, dur: 30, s: S1c }],
  2: [{ f: 250, s: S2a }, { f: 310, dur: 32, s: S2b }],
  3: [{ f: 377, s: S3a }, { f: 415, dur: 28, s: S3b }],
  4: [{ f: 453, s: S4a }, { f: 540, dur: 34, s: S4b }, { f: 610, dur: 28, s: S4c }],
  5: [{ f: 668, s: S5a }, { f: 780, dur: 36, s: S5b }],
  6: [{ f: 888, s: S6a }, { f: 1000, dur: 34, s: S6b }, { f: 1080, dur: 30, s: S6c }],
  7: [{ f: 1148, s: S7a }, { f: 1230, dur: 32, s: S7b }, { f: 1300, dur: 28, s: S7c }],
  8: [{ f: 1334, s: S8a }, { f: 1390, dur: 26, s: S8b }],
  9: [{ f: 1427, s: S9a }, { f: 1510, dur: 32, s: S9b }],
  10: [{ f: 1566, s: S10a }, { f: 1625, dur: 30, s: S10b }],
  11: [{ f: 1680, s: S11a }, { f: 1800, dur: 36, s: S11b }],
  12: [{ f: 1920, s: S12a }, { f: 2010, dur: 34, s: S12b }, { f: 2050, dur: 28, s: S12c }],
  13: [{ f: 2088, s: S13a }, { f: 2150, dur: 30, s: S13b }],
  14: [{ f: 2220, s: S14a }, { f: 2280, dur: 30, s: S14b }],
  15: [{ f: 2336, s: S15a }, { f: 2390, dur: 30, s: S15b }],
  16: [{ f: 2435, s: S16a }, { f: 2475, dur: 28, s: S16b }],
  17: [{ f: 2510, s: S17a }, { f: 2555, dur: 30, s: S17b }],
};

// impact kicks: 7-frame sign-flipping image offsets (reference v14 grammar)
const KICKS: [number, number][] = [
  [39.62, 1.4], [40.24, 1.8], [40.98, 1.0], [68.18, 1.2], [78.2, 0.6],
];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens: depth of field (thin lens) ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: () => FOCUS.hook },     // rolling hook: faces sharp, river soft
  { f: 250, cInf: 0 },                              // river wide
  { f: 377, cInf: 0 },                              // Speed Queen profile
  { f: 453, cInf: 9 },                              // gangplanks
  { f: 540, cInf: 12, focus: () => FOCUS.boarders }, // front row on the deck
  { f: 668, cInf: 0 },                              // lifeboats wide
  { f: 780, cInf: 13, focus: () => FOCUS.lifeboats },
  { f: 888, cInf: 0 },                              // the list
  { f: 1148, cInf: 0 },                             // capsize wide
  { f: 1230, cInf: 10 },
  { f: 1334, cInf: 0 },                             // on her side
  { f: 1427, cInf: 8 },                             // rescue wide
  { f: 1510, cInf: 13, focus: () => FOCUS.rescue },
  { f: 1566, cInf: 12 },                            // the bowl
  { f: 1680, cInf: 0 },                             // the bookshelf
  { f: 1800, cInf: 13 },                            // the top shelf
  { f: 1920, cInf: 0 },                             // the lean
  { f: 2010, cInf: 10 },
  { f: 2088, cInf: 12 },                            // the calculation
  { f: 2150, cInf: 14 },                            // the inked numbers
  { f: 2220, cInf: 0 },                             // inspectors
  { f: 2280, cInf: 9 },                             // lifeboat drill
  { f: 2336, cInf: 0 },                             // cranes wide
  { f: 2390, cInf: 12 },                            // the raised hull
  { f: 2435, cInf: 0 },                             // gunboat profile
  { f: 2475, cInf: 12 },
  { f: 2510, cInf: 8 },                             // strollers
  { f: 2555, cInf: 13, focus: () => FOCUS.strollers },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

/** near framing objects (built outside prop()'s sight-line test, in front of the lens) */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [
  { a: 453, b: 540, kit: "stall-bench", pos: [8, 0.6, -9], s: 0.9, yaw: 0.4 },
  { a: 668, b: 760, kit: "lantern", pos: [11, 0.6, -8], s: 0.8 },
  { a: 888, b: 990, kit: "cart", pos: [16, 0.6, -12], s: 0.9, yaw: -0.3 },
  { a: 1334, b: 1427, kit: "plant_bushDetailed", pos: [13, 0.6, -11], s: 0.8 },
  { a: 1566, b: 1680, kit: "grass_large", pos: [-194, 0, -7], s: 0.7 },
  { a: 2088, b: 2220, kit: "stall-bench", pos: [11, 0.6, -5], s: 0.7, yaw: 0.2 },
  { a: 2510, b: TOTAL, kit: "tree_oak", pos: [16, 0.6, -14], s: 0.9 },
];
