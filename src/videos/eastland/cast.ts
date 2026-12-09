// The cast as lit flat sprites in the 3D world (engine from the bridge/angers shorts, staging for the
// 1915 Eastland disaster). Each frame every character asks for a drawing (a key + a draw call); the pool keeps one
// canvas per distinct drawing. Characters are yaw-only billboards shaded by cardShade(); standing ones get a
// soft multiply contact blob. Effects are unlit cards. Cards, effects and blobs live on the NOINK layer.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, townsfolk, KID, OFFICER, fxShadow, fxContact, fxSplash, INK,
  Outfit, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, SHOTS, V3, clamp01, WATER_Y, WHARF_Y, SHIP, DECK_Y, UPPER_Y, CAPSIZE_T, COLLAPSE_T, RAISE_T,
} from "./story";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
const ROOTS = new Set<THREE.Object3D>();

/** lit flat character: cardShade() material, receives shadows, drawn after the contact blobs (renderOrder 1) */
export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
/** unlit effect card: hard cut-out (ink drawings), soft see-through (dust, mist) or a multiply ground blob */
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    }
    else { this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0; }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean };
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };
export type Stage = { places: Place[]; fx: FxPlace[] };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
const FOLK = [0, 1, 2, 3, 4, 5].map((v) => townsfolk(v));
const seedOf = (i: number) => ((i * 5 + 3) % 7) + 1;
/** drawing resolution by distance: [canvas w, h, scale from the 600 x 1000 design] */
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" = "day";
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};
/** front / side view for someone at (x, z) facing along (dx, dz) */
const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: c < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};
const LEAD = 2 / FPS;
const LID = [0.5, 1, 1, 0.5];
const lidAt = (t: number, i: number) => {
  const f = Math.round(t * FPS);
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1): Place => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = seedOf(who.i);
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return { key, x, y, z, scale, mirror, draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)), size: [w, h, k] };
};

const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h;
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c,
      w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc,
    w: 0.52 * sc, h: 0.4 * sc, flat: true, rot });
};

// ---------------- world contract (shared with the world agent) ----------------
/** re-exported from story.ts so either module can be the single source of truth */
export { WATER_Y, WHARF_Y, DECK_Y, UPPER_Y, CAPSIZE_T, COLLAPSE_T, RAISE_T };
/** ship centre (0, 0, 8), 80 m along x, 12 m beam along z */
export const SHIP_C: V3 = SHIP;
export const ROOF_Y = 7; // lifeboats bolted on top

const ease = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const mixN = (a: number, b: number, k: number) => a + (b - a) * k;

// ---------------- outfits ----------------
const FOLK_OUT = FOLK;
const HOLIDAY: Outfit[] = [0, 1, 2, 3, 4, 5].map((v) => {
  const base = townsfolk(v);
  return v % 2
    ? { ...base, jacket: ["#e9ddc7", "#e2d2c3", "#dfe8f2"][v % 3], pants: "#6a7180",
        dress: ["#f4e4bd", "#eed9e5", "#dae8f4"][v % 3], hat: "bonnet" }
    : { ...base, jacket: ["#efe7d3", "#dce7f1", "#e6ddc9"][v % 3], pants: "#6a7180", hat: "cap", cap: "#e8d193" };
});
const WORKER: Outfit[] = [0, 1, 2, 3].map((v) => ({
  ...FOLK_OUT[v], jacket: ["#4a5a63", "#6a5a49", "#405363", "#5d5248"][v], pants: "#3b3f4a",
  boots: "#2e2723", hat: "cap", cap: "#7d7365", belt: "#4a3426", build: v === 1 ? "stout" : "adult",
}));
const NAVY: Outfit[] = [0, 1, 2].map((v) => ({
  ...FOLK_OUT[v], jacket: "#4a5a72", pants: "#39435a", boots: "#2a2622", hat: "cap", cap: "#39465c",
  skin: FOLK_OUT[v].skin,
}));
const ENGINEER: Outfit = { ...OFFICER, hat: null, sword: false, sash: undefined, jacket: "#4b5964", build: "stout" };
const INSPECTOR: Outfit = { ...FOLK_OUT[0], jacket: "#3f4a5a", hat: "tophat" };

// ---------------- drawn hand props and effects (no text, no new faces) ----------------
const sack = (p: Pen) => {
  p.poly([[52, 40], [148, 40], [172, 108], [150, 196], [50, 196], [28, 108]], "#c3ac82", 9);
  p.stroke([[64, 44], [78, 22], [100, 12], [122, 22], [136, 44]], 7, "#8a7655");
  p.stroke([[54, 108], [146, 108]], 5, "#9d8763");
  p.dot(74, 156, 4, "#8a7655"); p.dot(126, 156, 4, "#8a7655");
};
const wrench = (p: Pen) => {
  p.band([[100, 188], [100, 64]], "#9aa3ac", 24, 4, "round");
  p.poly([[72, 78], [72, 26], [92, 26], [108, 60], [128, 26], [148, 26], [148, 78], [124, 78], [100, 48], [76, 78]], "#9aa3ac", 5);
};
const plan = (p: Pen) => {
  p.poly([[16, 12], [224, 12], [224, 188], [16, 188]], "#f4ecd6", 7);
  for (let i = 1; i < 5; i++) p.stroke([[16 + i * 42, 12], [16 + i * 42, 188]], 3, "#b8b09b");
  for (let i = 1; i < 4; i++) p.stroke([[16, 12 + i * 44], [224, 12 + i * 44]], 3, "#b8b09b");
  p.stroke([[44, 108], [64, 134], [176, 134], [200, 108]], 7, "#5d7182");
  p.stroke([[120, 72], [120, 134]], 6, "#5d7182");
};
const calculator = (p: Pen) => {
  p.poly([[28, 16], [172, 16], [172, 184], [28, 184]], "#d9d6c8", 7);
  p.poly([[40, 30], [160, 30], [160, 84], [40, 84]], "#eef1e6", 4);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    p.ell(56 + c * 36, 108 + r * 24, 10, 8, r === 2 && c === 2 ? "#c9773f" : "#8b928d", 3);
};
const clipboard = (p: Pen) => {
  p.poly([[36, 28], [164, 28], [164, 236], [36, 236]], "#8a6a48", 7);
  p.poly([[48, 52], [152, 52], [152, 224], [48, 224]], "#f4eedc", 4);
  p.poly([[76, 16], [124, 16], [124, 44], [76, 44]], "#7d848c", 5);
  for (let i = 0; i < 5; i++) p.stroke([[58, 78 + i * 28], [142, 78 + i * 28]], 3, "#9aa0a6");
};
const paper = (p: Pen) => {
  p.poly([[34, 24], [166, 24], [166, 236], [34, 236]], "#f7f2e4", 6);
  p.stroke([[50, 72], [150, 72]], 4, "#b9b2a1");
  p.stroke([[50, 104], [138, 104]], 4, "#b9b2a1");
  p.poly([[166, 24], [138, 24], [166, 56]], "#d9d2c0", 3);
};
const gull = (p: Pen, pose: number) => {
  const y = 86 + 16 * pose, tip = 178 + 6 * pose;
  p.line([[22, y + 26], [100, y - 12], [tip, y + 26]], "#f7f8f5", 12, false);
  p.line([[22, y + 26], [100, y - 12], [tip, y + 26]], INK, 4, false);
};
const whistle = (p: Pen, pose: number) => {
  for (let i = 0; i < 3; i++) {
    const x = 96 + i * 8, r = 34 + i * 26 + 6 * pose;
    p.arc(x, 112, r, r * 0.72, 212, 328, 7);
    p.dot(x + r * 0.92, 112 - r * 0.25, 5);
  }
};

// ---------------- shared staging helpers ----------------
const gulls = (out: Stage, t: number) => {
  for (let i = 0; i < 3; i++) {
    const pose = Math.floor(((t * 2.2 + i * 0.7) % 3 + 3) % 3);
    const x = -30 + i * 22 + 2.5 * Math.sin(t * 0.2 + i);
    const y = 11 + 2 * hh(i, 7) + 0.7 * Math.sin(t * 0.9 + i);
    const z = -8 + i * 7;
    out.fx.push({ key: `gull${pose}`, cw: 220, ch: 160, draw: (p) => gull(p, pose), x, y, z, w: 1.5, h: 1.05, rot: 0.08 * Math.sin(t * 1.5 + i) });
  }
};
const papers = (out: Stage, t: number, count = 3) => {
  for (let i = 0; i < count; i++) {
    const u = (t * 0.16 + hh(i, 11)) % 1;
    const x = -24 + 48 * hh(i, 12) + 5 * u;
    const y = 2.4 + 7 * u;
    const z = 2 + 8 * hh(i, 13) + 2 * u;
    out.fx.push({ key: "paper", cw: 200, ch: 260, draw: paper, x, y, z, w: 0.28, h: 0.36, rot: t * (1.2 + hh(i, 14)) + i });
  }
};
type Facing = [number, number];
const place = (cam: CamInfo, out: Stage, i: number, o: Outfit, okey: string, x: number, y: number, z: number,
  facing: Facing, fo: FrontOpts, so: SideOpts = {}, scale = 0.95, shadow = true, roll = 0) => {
  const p = person(cam, { i, o, okey }, x, y, z, viewOf(cam, x, z, facing[0], facing[1]), fo, so, scale);
  if (roll) p.roll = roll;
  out.places.push(p);
  if (shadow) blob(out, x, y, z, scale);
};

// ---------------- the Eastland crowd by shot ----------------
/** shots 1-2: the company picnic — straw hats and light suits queueing at the gangplanks, families on the decks */
const picnic = (cam: CamInfo, t: number, out: Stage) => {
  let n = 0;
  for (const lx of [-26, -13, 0, 13, 26]) for (let j = 0; j < 3; j++) {
    const i = n++;
    const x = lx + (hh(i, 1) - 0.5) * 1.2, z = -6.4 + j * 2.0;
    const ph = (t * 0.62 + hh(i, 2)) % 1;
    const fo: FrontOpts = { phase: ph, expr: j === 2 ? "smile_closed" : "neutral", mode: "stroll", look: 0, blink: lidAt(t, i), lift: 42 };
    const so: SideOpts = { phase: ph, expr: "neutral", mode: "march", blink: 0, stomp: 0.6, stride: 0.55 };
    place(cam, out, i, HOLIDAY[i % 6], `h${i % 6}`, x, WHARF_Y, z, [0, 1], fo, so, 0.95);
  }
  const rows: [number, number][] = [[DECK_Y, 3.4], [DECK_Y, 6.0], [UPPER_Y, 8.4], [UPPER_Y, 11.4]];
  for (const [y, z] of rows) for (let k = 0; k < 6; k++) {
    const i = n++;
    const x = -25 + k * 10 + (hh(i, 3) - 0.5) * 1.4;
    const kid = i % 7 === 3;
    const fo: FrontOpts = { phase: 0, expr: kid ? "grin" : (i % 4 ? "smile_closed" : "neutral"), mode: "stand",
      look: (hh(i, 4) - 0.5) * 0.4, blink: lidAt(t, i), lift: 40, ...(kid ? { wave: 0.3 } : {}) };
    place(cam, out, i, kid ? KID : HOLIDAY[i % 6], kid ? "kid" : `h${i % 6}`, x, y, z, [0, -1], fo, {}, kid ? 0.8 : 0.95);
  }
  gulls(out, t); papers(out, t, 2);
};

/** shots 4 and 6: boarding crowds; by shot 6 the ship lists, then rights, then lists the other way */
const boarders = (cam: CamInfo, t: number, out: Stage, id: number) => {
  const list = id === 6
    ? (t < 33 ? ease((t - 30.7) / 1.6) : t < 35.3 ? 1 - ease((t - 33.0) / 2.3) : ease((t - 36.2) / 1.4))
    : 0;
  let n = 0;
  for (const lx of [-28, -17, -6, 5, 16, 27]) for (let j = 0; j < 3; j++) {
    const i = n++;
    const x = lx + (hh(i, 1) - 0.5) * 1.1, z = -6.2 + j * 2.0;
    const ph = (t * 1.05 + hh(i, 2)) % 1;
    const fo: FrontOpts = { phase: ph, expr: j === 2 ? "smile_closed" : "neutral", mode: "march", look: 0,
      blink: lidAt(t, i), lift: 58, tilt: 3 * list };
    const so: SideOpts = { phase: ph, expr: "neutral", mode: "march", blink: 0, stomp: 0.85, stride: 0.7 };
    place(cam, out, i, HOLIDAY[i % 6], `h${i % 6}`, x, WHARF_Y, z, [0, 1], fo, so, 0.95);
  }
  const rows: [number, number][] = [[DECK_Y, 2.8], [DECK_Y, 5.0], [UPPER_Y, 2.6], [UPPER_Y, 7.6], [UPPER_Y, 10.6]];
  for (const [y, z] of rows) for (let k = 0; k < 6; k++) {
    const i = n++;
    const x = -34 + k * 10 + (hh(i, 3) - 0.5) * 1.3;
    const fo: FrontOpts = { phase: 0, expr: i % 5 ? "neutral" : "nervous", mode: "stand",
      look: (hh(i, 4) - 0.5) * 0.4, blink: lidAt(t, i), lift: 40, tilt: (i % 2 ? 7 : -7) * list };
    place(cam, out, i, HOLIDAY[i % 6], `h${i % 6}`, x, y, z, [0, -1], fo, {}, 0.95);
  }
  papers(out, t, list > 0 ? 4 : 2);
};

/** shot 5: dock workers bolting lifeboats on the roof and hauling concrete sacks up the gangplanks */
const workers = (cam: CamInfo, t: number, out: Stage) => {
  let n = 0;
  for (let k = 0; k < 5; k++) {
    const i = n++;
    const x = -12 + k * 8 + (hh(i, 1) - 0.5), z = 3.2 + 2.6 * hh(i, 2);
    const hit = (Math.sin(t * 5.5 + i * 1.7) + 1) / 2;
    const fo: FrontOpts = { phase: 0, expr: "neutral", mode: "stand", look: 0, blink: lidAt(t, i), lift: 40, prop: ["hammer", hit] };
    place(cam, out, i, WORKER[i % 4], `w${i % 4}`, x, ROOF_Y, z, [0, -1], fo, {}, 0.92);
    out.fx.push({ key: "wrench", cw: 200, ch: 200, draw: wrench, x: x + 0.55, y: ROOF_Y + 1.05, z: z - 0.2,
      w: 0.24, h: 0.24, rot: 0.4 * hit - 0.2 });
  }
  for (let k = 0; k < 4; k++) {
    const i = n++;
    const x = -18 + k * 11, z = -3.5 - 2 * hh(i, 3), y = WHARF_Y;
    const ph = (t * 0.8 + hh(i, 4)) % 1;
    const fo: FrontOpts = { phase: ph, expr: "neutral", mode: "march", look: 0, blink: lidAt(t, i), lift: 50 };
    const so: SideOpts = { phase: ph, expr: "neutral", mode: "march", blink: 0, stomp: 0.9, stride: 0.6 };
    place(cam, out, i, WORKER[(i + 1) % 4], `w${(i + 1) % 4}`, x, y, z, [0, 1], fo, so, 0.95);
    out.fx.push({ key: "sack", cw: 220, ch: 220, draw: sack, x: x + 0.5, y: y + 1.05, z: z + 0.2, w: 0.52, h: 0.52, rot: -0.12 });
  }
  gulls(out, t);
};

/** shot 7: the roll — people slide toward the wharf edge and some jump clear, always ahead of the hull */
const runners = (cam: CamInfo, t: number, out: Stage) => {
  const roll = ease((t - 38.0) / 1.5);
  for (let i = 0; i < 12; i++) {
    const hero = i % 3 === 0;
    const x = -26 + i * 4.8 + (hh(i, 1) - 0.5) * 1.4;
    const z0 = 3.6 + 4.2 * hh(i, 2), y0 = z0 > 6 ? UPPER_Y : DECK_Y;
    const jump = hero ? ease((t - 38.5 - 0.45 * hh(i, 3)) / 1.0) : 0;
    const z = hero ? mixN(z0, -2.0 - 2 * hh(i, 4), jump) : mixN(z0, 1.1 + 0.6 * hh(i, 4), roll);
    const y = hero
      ? mixN(y0, WHARF_Y, jump) + (jump > 0 && jump < 1 ? 1.7 * Math.sin(Math.PI * jump) : 0)
      : mixN(y0, WHARF_Y + 0.35, roll);
    const flying = hero && jump > 0 && jump < 1;
    const expr = i % 4 === 1 ? "pained" : i % 4 === 2 ? "nervous" : "shock";
    const fo: FrontOpts = { phase: 0, expr, mode: flying ? "fall" : jump >= 1 ? "march" : "stand",
      look: 0, blink: lidAt(t, i + 30), lift: 50, tilt: -10 - 18 * roll, wave: i % 2 ? 0.5 : undefined };
    const so: SideOpts = { phase: (t * 2.1 + hh(i, 5)) % 1, expr, mode: "march", blink: 0, stomp: 1.3, stride: 0.8 };
    place(cam, out, i, HOLIDAY[i % 6], `h${i % 6}`, x, y, z, [0, -1], fo, so, 0.95, !flying, flying ? 0.35 : 0);
  }
  papers(out, t, 5);
  if (t > CAPSIZE_T - 0.2) for (let i = 0; i < 3; i++)
    out.fx.push({ key: "splash", cw: 800, ch: 800, draw: (p) => fxSplash(p, 0.55), x: -12 + i * 12, y: 0.04, z: 2.6 + 2 * hh(i, 6), w: 1.8, h: 1.8 });
};

/** shot 9: the upturned hull, people in the river, rescuers hauling them onto the wharf */
const rescue = (cam: CamInfo, t: number, out: Stage) => {
  for (let i = 0; i < 7; i++) {
    const x = -24 + i * 8, y = i % 2 ? UPPER_Y + 0.6 : DECK_Y + 0.4, z = i % 2 ? 13.0 : 11.2;
    const fo: FrontOpts = { phase: 0, expr: i % 3 ? "shock" : "nervous", mode: "stand", look: 0,
      blink: lidAt(t, i + 55), lift: 40, wave: 0.6 + 0.4 * Math.sin(t * 4 + i) };
    place(cam, out, i, HOLIDAY[(i + 2) % 6], `h${(i + 2) % 6}`, x, y, z, [0, -1], fo, {}, 0.95);
  }
  for (let i = 0; i < 5; i++) {
    const x = -14 + i * 7, z = 3.4 + 3.2 * hh(i, 2);
    const fo: FrontOpts = { phase: 0, expr: i % 2 ? "shock" : "pained", mode: "fall", look: 0, blink: lidAt(t, i + 70), lift: 30 };
    place(cam, out, i + 20, FOLK_OUT[(i + 3) % 6], `f${(i + 3) % 6}`, x, 0.03, z, [0, -1], fo, {}, 0.95, false, 1.28 + 0.1 * hh(i, 3));
    out.fx.push({ key: "splash", cw: 800, ch: 800, draw: (p) => fxSplash(p, 0.55), x, y: 0.04, z: z + 0.8, w: 1.6, h: 1.6 });
  }
  for (let i = 0; i < 5; i++) {
    const x = -10 + i * 5, z = -1.6 - 1.8 * hh(i, 4);
    const ph = (t * 1.5 + hh(i, 5)) % 1;
    const fo: FrontOpts = { phase: ph, expr: "stern", mode: i % 2 ? "march" : "stand", look: 0, blink: lidAt(t, i + 80), lift: 52 };
    const so: SideOpts = { phase: ph, expr: "stern", mode: "march", blink: 0, stomp: 1.0, stride: 0.85 };
    place(cam, out, i + 40, i % 2 ? WORKER[i % 4] : FOLK_OUT[2], i % 2 ? `w${i % 4}` : "f2", x, WHARF_Y, z, [0, 1], fo, so, 0.95);
  }
  papers(out, t, 4); gulls(out, t);
};

/** shots 13-14: engineer at the desk, inspector with a clipboard, then a lifeboat drill on the wharf */
const officials = (cam: CamInfo, t: number, out: Stage, id: number) => {
  const ex = 5.1, ez = -12.8;
  const ef: FrontOpts = { phase: 0, expr: "stern", mode: "sit", look: 0, blink: lidAt(t, 90), lift: 30 };
  out.places.push(person(cam, { i: 90, o: ENGINEER, okey: "eng" }, ex, WHARF_Y + 0.42, ez, { side: false, mirror: false }, ef, {}, 0.95));
  blob(out, ex, WHARF_Y, ez, 0.95, 0.7);
  out.fx.push({ key: "plan", cw: 240, ch: 200, draw: plan, x: 6.0, y: WHARF_Y + 0.85, z: -12.0, w: 1.0, h: 0.5, flat: true, rot: -0.06 });
  out.fx.push({ key: "calculator", cw: 200, ch: 220, draw: calculator, x: 5.7, y: WHARF_Y + 1.35, z: -12.4, w: 0.42, h: 0.5 });

  const ix = 3.3, iz = -11.2;
  const inf: FrontOpts = { phase: 0, expr: "neutral", mode: "stand", look: 0.15, blink: lidAt(t, 91), lift: 40 };
  place(cam, out, 91, INSPECTOR, "insp", ix, WHARF_Y, iz, [0, 1], inf, {}, 0.95);
  out.fx.push({ key: "clipboard", cw: 200, ch: 260, draw: clipboard, x: ix + 0.45, y: WHARF_Y + 1.2, z: iz + 0.1, w: 0.36, h: 0.46 });

  if (id === 14) for (let i = 0; i < 6; i++) {
    const x = -10 + i * 1.8, z = -6.0 - 0.5 * (i % 2);
    const fo: FrontOpts = { phase: 0, expr: "whistle", mode: "stand", look: 0, blink: lidAt(t, i + 100), lift: 40 };
    place(cam, out, i + 100, HOLIDAY[i % 6], `h${i % 6}`, x, WHARF_Y, z, [0, 1], fo, {}, 0.92);
    if (i % 2 === 0) {
      const pose = Math.floor(((t * 3 + i) % 3 + 3) % 3);
      out.fx.push({ key: `whistle${pose}`, cw: 220, ch: 220, draw: (p) => whistle(p, pose), x: x + 0.35, y: WHARF_Y + 1.9, z: z + 0.2, w: 0.5, h: 0.5 });
    }
  }
  gulls(out, t);
};

/** ending: a few small figures strolling the empty grey deck — nobody boards again */
const strollers = (cam: CamInfo, t: number, out: Stage) => {
  const spots: [number, number, number][] = [[4, WHARF_Y, -4], [-2, WHARF_Y, -5], [-6, DECK_Y, 5.5], [4, DECK_Y, 7.5]];
  spots.forEach(([x, y, z], i) => {
    const ph = (t * 0.42 + hh(i, 2)) % 1;
    const fo: FrontOpts = { phase: ph, expr: i === 0 ? "smile_closed" : "neutral", mode: "stroll", look: 0, blink: lidAt(t, i + 110), lift: 40 };
    const so: SideOpts = { phase: ph, expr: "neutral", mode: "march", blink: 0, stomp: 0.55, stride: 0.45 };
    place(cam, out, i + 110, NAVY[i % 3], `n${i % 3}`, x, y, z, [0, -1], fo, so, 0.85);
  });
  gulls(out, t);
};

// ---------------- frame dispatch ----------------
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const s = SHOTS[id - 1] as { light?: "day" | "golden"; crowd?: string } | undefined;
  LNAME = s?.light === "golden" ? "golden" : "day";
  const out: Stage = { places: [], fx: [] };
  const crowd = s?.crowd ?? "";
  const role = id === 1 || id === 2 ? "picnic"
    : id === 4 || id === 6 ? "boarders"
    : id === 5 ? "workers"
    : id === 7 ? "runners"
    : id === 9 ? "rescue"
    : id === 13 || id === 14 ? "officials"
    : id === 17 || crowd === "strollers" ? "strollers"
    : crowd;
  switch (role) {
    case "picnic": picnic(cam, t, out); break;
    case "boarders": boarders(cam, t, out, id); break;
    case "workers": workers(cam, t, out); break;
    case "runners": runners(cam, t, out); break;
    case "rescue": rescue(cam, t, out); break;
    case "officials": officials(cam, t, out, id); break;
    case "strollers": strollers(cam, t, out); break;
    default: break;
  }
  return out;
};
export { LID, LEAD, tier, viewOf, hh };
