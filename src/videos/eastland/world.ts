// "The Ship That Rolled at the Dock": the SS Eastland at a Chicago River wharf, 24 July 1915. One three.js
// world posed per frame from the story timeline. update(id, f, camera) poses everything for shot `id` at frame f
// (a pure function of id + f). World layout (metres): river water y = 0 for z > 0; stone wharf y = 0.6 for
// z in [-20, 0]; the far bank's 1915 skyline at z = 55..90; the Eastland at (0, 0, 8), 80 m along x by 12 m
// beam along z, rolling onto its side in shot 7, raised as a grey gunboat for shots 15-17.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { staticFile } from "remotion";
import { Batch, boxGeo, V, lam, quad, Kit, Ray, kitClone, buildTown, flagTex, D0 } from "./build";
import { ctex, rep, cobbleHD, stoneHD, brick, beam, planksHD, waterNear, waterFar, cloudHD } from "./paint";
import { Pen } from "./toon";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, LFB, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage, CamInfo } from "./cast";
import {
  FPS, SHOTS, camAt, smooth, FOREGROUND, ShotDef, CAPSIZE_T, RAISE_T, COLLAPSE_T,
} from "./story";

// ---------------- contract constants ----------------
const WATER_Y = 0;
const WHARF_Y = D0;             // 0.6
const SHIP_Z = 8;
const ROLL = 1.4;               // rad, fully on its side
const PLACE_X = -200, PLACE_Z = 0; // the bookshelf / bowl analogy set, far west
const DESK_X = 6, DESK_Z = -12; // the engineer's desk

// ---------------- assets ----------------
const KENNEY = ["tree_oak", "tree_detailed", "tree_cone", "plant_bushLarge", "plant_bushDetailed", "hedge", "grass_large", "grass",
  "lantern", "cart", "stall-red", "stall-bench", "banner-red", "canoe", "windmill"];
let kitP: Promise<Kit> | null = null;
export const loadKit = () => {
  if (!kitP) {
    const loader = new GLTFLoader();
    kitP = Promise.all(KENNEY.map((n) => loader.loadAsync(staticFile(`bridge/kenney/${n}.glb`)).then((g) => [n, g.scene] as const).catch(() => [n, null] as const)))
      .then((list) => Object.fromEntries(list.filter((e) => e[1]).map(([n, s]) => [n, s!])) as Kit);
  }
  return kitP;
};

const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
/** per-shot sun override (camera-relative az: 180 = behind the lens = front light) */
const SUN_SHOT: Record<number, { az?: number; el?: number }> = {
  1: { az: 160 }, 2: { az: 165 }, 3: { az: 165 }, 4: { az: 160 }, 5: { az: 155 }, 6: { az: 165 },
  7: { az: 155 }, 8: { az: 160 }, 9: { az: 155 }, 10: { az: 170 }, 11: { az: 165 }, 12: { az: 170, el: 22 },
  13: { az: 160 }, 14: { az: 165 }, 15: { az: 170 }, 16: { az: 170 }, 17: { az: 150, el: 14 },
};
const smokeTex = () => ctex("smoke", 256, 256, (g) => {
  const p = new Pen(g);
  for (const [x, y, r, c] of [[90, 150, 60, "#8f8d96"], [150, 120, 70, "#a3a1aa"], [170, 165, 55, "#8f8d96"], [120, 100, 50, "#b4b2ba"]] as const) p.ell(x, y, r, r * 0.85, c, 0);
});

/** every lens position of the film looking at its subject: centre, sides and top of frame (houses there are left out) */
const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a; f < s.b; f += 10) {
    const c = camAt(s.id, Math.max(0, f)), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.5]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

type Mats = Record<string, THREE.Material>;

// ---------------- painted textures ----------------
/** riveted steel plate for the hull (and, in grey, the raised gunboat): vertical seams, rivet rows, soot runs */
const hullPlate = (key: string, base: string, seam: string, dot: string, rust: boolean) => ctex(key, 512, 512, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${0.02 + 0.05 * r()})`; g.fillRect(r() * 512, r() * 512, 2 + 3 * r(), 2 + 3 * r()); }
  if (rust) for (let i = 0; i < 22; i++) {
    g.fillStyle = `rgba(${80 + 40 * r() | 0},${56 + 20 * r() | 0},${30 + 12 * r() | 0},${0.14 + 0.24 * r()})`;
    const x = r() * 512; g.fillRect(x, r() * 280, 5 + 18 * r(), 80 + 240 * r());
  }
  for (const x of [0, 256]) { g.fillStyle = seam; g.fillRect(x, 0, 8, 512); g.fillStyle = "rgba(255,255,255,.10)"; g.fillRect(x + 8, 0, 3, 512); }
  for (let row = 0; row < 6; row++) for (let i = 0; i < 18; i++) {
    const x = 18 + i * 28, y = 34 + row * 82;
    g.fillStyle = dot; g.beginPath(); g.arc(x, y, 4.2, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.arc(x - 1.3, y - 1.3, 1.6, 0, 7); g.fill();
  }
});

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];
  private clouds: THREE.Mesh[] = [];
  // the Eastland (pivot at (0,0,8), rolls about local x)
  private ship = new THREE.Group();
  private hull: THREE.Mesh;
  private turret = new THREE.Group();
  private gangplanks = new THREE.Group();
  private smoke: THREE.Sprite[] = [];
  // the analogy set and the desks
  private bowlTable = new THREE.Group();
  private bookshelf = new THREE.Group();
  private desk = new THREE.Group();
  private M: Mats = {};
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root, M: Mats = this.M;
    // ---- sky + light (identical rig to the bridge/angers/molasses shorts) ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- materials ----
    const b = new Batch();
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD(), color: "#ffe3c4" }));
    M.stone = lam("stoneHD", () => ({ map: stoneHD() }));
    M.brick = lam("brick", () => ({ map: rep(brick(), 3, 3) }));
    M.wood = lam("wood", () => ({ map: beam() }));
    M.deck = lam("shipDeck", () => ({ map: planksHD() }));
    M.iron = twoTone(new THREE.MeshPhongMaterial({ color: "#343944", specular: "#8a8a8a", shininess: 60 }), 0.15);
    M.steel = twoTone(new THREE.MeshPhongMaterial({ color: "#7d8088", specular: "#b0b0b0", shininess: 45 }), 0.15);
    M.hull = twoTone(new THREE.MeshPhongMaterial({ color: "#ffffff", map: hullPlate("hullPlate", "#7b7466", "#4f4a3e", "#c6beae", true), specular: "#8a8a8a", shininess: 48, side: THREE.DoubleSide }), 0.12);
    M.hullGrey = twoTone(new THREE.MeshPhongMaterial({ color: "#ffffff", map: hullPlate("hullGrey", "#6e7983", "#4a525c", "#aeb8c0", false), specular: "#9aa0a8", shininess: 52, side: THREE.DoubleSide }), 0.12);
    M.paper = lam("paper", () => ({ color: "#f0e5cc" }));
    M.flag = new THREE.MeshBasicMaterial({ map: flagTex(), side: THREE.DoubleSide }); // unlit: a painted flag facing a side sun

    // ---- stone wharf (y = 0.6, z in [-20,0]) and the ground behind it ----
    b.add(quadUp(-320, 320, -20, 0, 160, 5, WHARF_Y), M.cobble);
    b.add(quadUp(-320, 320, -230, -20, 160, 52, WHARF_Y), M.stone);
    b.add(wallQuad(-320, 320, 0, -1.4, WHARF_Y, 1), M.stone);
    b.add(boxGeo(V(-320, -1.4, -0.01), V(320, WHARF_Y + 0.05, 0.45), 2), M.stone); // coping along the water
    // the timber landing and the crowd platform the picnickers stand on
    b.add(boxGeo(V(-46, WHARF_Y, -7), V(46, WHARF_Y + 0.16, -0.3), 2), M.deck);
    b.add(boxGeo(V(-34, WHARF_Y + 0.16, -6.5), V(34, WHARF_Y + 0.5, -3.2), 2), M.deck);
    // mooring bollards kept off the centre of the wharf (cameras work around x = 0)
    for (const x of [-56, -42, -28, 28, 42, 56])
      b.add(new THREE.CylinderGeometry(0.22, 0.27, 0.7, 10).translate(0, 0.35, 0), M.iron, new THREE.Matrix4().makeTranslation(x, WHARF_Y, -1.2));
    b.build(R);

    // ---- river water (y = 0 for z > 0), own mesh so the marks can drift ----
    const wNear = waterNear(), wFar = waterFar();
    for (const t of [wNear, wFar]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.needsUpdate = true; }
    this.WU = {
      wNearC: { value: new THREE.Color() }, wMidC: { value: new THREE.Color() }, wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() }, wTrough: { value: new THREE.Color() }, wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.5, 0.56, 0.72) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
    };
    // NB: the base colour is the river's own blue, not white - if the chunk names below ever stop matching three's
    // Lambert chunks the water still renders as water instead of a glaring white plane.
    const waterM = new THREE.MeshLambertMaterial({ color: 0x3c5566 });
    waterM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.WU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", WATER_DECL)
        .replace("#include <map_fragment>", WATER_COL)
        .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB)
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis);\n  reflectedLight.indirectDiffuse = vec3(0.0);");
    };
    waterM.customProgramCacheKey = () => "harbour1";
    const wm = new THREE.Mesh(quadUp(-700, 700, 0, 700, 350, 350, WATER_Y), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- the Eastland: 80 m x 12 m, hull y = -2..6, decks at 3 and 5, boats on the roof at 7 ----
    this.ship.position.set(0, 0, SHIP_Z);
    this.hull = new THREE.Mesh(hullGeo(), M.hull);
    this.hull.castShadow = true; this.hull.receiveShadow = true;
    this.ship.add(this.hull);
    {
      const sb = new Batch();
      sb.add(boxGeo(V(-36, 3, -5.4), V(36, 3.12, 5.4), 2), M.deck);          // main deck
      sb.add(boxGeo(V(-24, 5, -4.2), V(24, 5.12, 4.2), 2), M.deck);           // upper deck
      sb.add(boxGeo(V(-20, 5, -3.6), V(20, 7, 3.6), 2), M.wood);              // deckhouse
      sb.add(boxGeo(V(-20.4, 7, -4), V(20.4, 7.2, 4), 2), M.steel);           // its roof (lifeboats sit here)
      sb.add(boxGeo(V(16, 7, -2.6), V(23, 10, 2.6), 2), M.wood);              // pilothouse
      sb.add(boxGeo(V(15.7, 10, -3), V(23.3, 10.2, 3), 2), M.steel);
      for (const s of [-1, 1]) {                                              // gunwale + rail stanchions
        const z = s * 5.9;
        sb.add(boxGeo(V(-20, 6.1, z - 0.12), V(20, 6.45, z + 0.12), 2), M.iron);
        for (let x = -20; x <= 20; x += 3.3) sb.add(boxGeo(V(x - 0.09, 6.1, z - 0.09), V(x + 0.09, 7.0, z + 0.09), 2), M.iron);
      }
      const boat = new THREE.SphereGeometry(1, 14, 10);
      for (const x of [-15, -9, -3, 3, 9, 15]) for (const z of [-2.5, 2.5])
        sb.add(boat, M.wood, new THREE.Matrix4().compose(V(x, 7.42, z), new THREE.Quaternion(), V(2.3, 0.45, 0.62)));
      for (const x of [-11, 11]) {                                            // the two smokestacks
        sb.add(new THREE.CylinderGeometry(1.05, 1.25, 6, 16, 1, true).translate(0, 3, 0), M.iron, new THREE.Matrix4().makeTranslation(x, 5, 1.5));
        sb.add(new THREE.CylinderGeometry(1.14, 1.14, 0.5, 16).translate(0, 0.25, 0), M.wood, new THREE.Matrix4().makeTranslation(x, 11, 1.5));
      }
      sb.build(this.ship);
    }
    // the stern flagpole: period-correct US 1915 colours on an unlit material
    {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 6, 8), lam("flagPoleS", () => ({ color: "#e8e0cb" })));
      pole.position.set(-37, 9, 0); this.ship.add(pole);
      this.ship.add(new THREE.Mesh(quad(V(-37, 11.8, 0), V(-31.4, 11.8, 0), V(-31.4, 9.6, 0), V(-37, 9.6, 0)), M.flag));
    }
    // USS Wilmette's little gun turret, only on the raised/repainted ship (shots 15-17)
    {
      const t = new THREE.Group(); t.position.set(4, 6, 0);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, 1.3, 16), M.steel); base.position.y = 0.65;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 5, 12).rotateZ(Math.PI / 2), M.iron);
      barrel.position.set(2.4, 0.85, 0);
      t.add(base, barrel); t.visible = false; this.turret = t; this.ship.add(t);
    }
    // stack smoke on NOINK (matches the cards/sprites contract)
    for (const x of [-11, 11]) for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color: new THREE.Color(0.85, 0.83, 0.87), transparent: true, depthWrite: false, opacity: 0.55, fog: false }));
      sp.position.set(x + i * 1.1, 11.6 + i * 1.9, 1.5 + i * 0.4); sp.scale.setScalar(3 + i * 1.5);
      sp.layers.set(NOINK); this.smoke.push(sp); this.ship.add(sp);
    }
    R.add(this.ship);

    // ---- gangplanks from the timber landing to the main deck (gone once she rolls) ----
    {
      const gb = new Batch();
      for (const x of [-26, -12, 12, 26])
        gb.add(quad(V(x - 0.9, WHARF_Y + 0.16, -0.3), V(x + 0.9, WHARF_Y + 0.16, -0.3), V(x + 0.9, 3, 2.6), V(x - 0.9, 3, 2.6)), M.deck);
      gb.build(this.gangplanks);
      R.add(this.gangplanks);
    }

    // ---- the analogy set at x=-200, z=0: table + low bowl (shot 10), top-heavy bookshelf (11-12) ----
    {
      const g = new Batch();
      g.add(quadUp(PLACE_X - 18, PLACE_X + 18, PLACE_Z - 14, PLACE_Z + 14, 9, 7, WHARF_Y), M.stone);
      g.build(R);
      const tb = new Batch();
      tb.add(boxGeo(V(PLACE_X - 1.3, WHARF_Y + 0.7, PLACE_Z - 0.7), V(PLACE_X + 1.3, WHARF_Y + 0.8, PLACE_Z + 0.7), 2), M.wood);
      for (const dx of [-1.2, 1.2]) for (const dz of [-0.6, 0.6])
        tb.add(boxGeo(V(PLACE_X + dx - 0.07, WHARF_Y, PLACE_Z + dz - 0.07), V(PLACE_X + dx + 0.07, WHARF_Y + 0.7, PLACE_Z + dz + 0.07), 2), M.wood);
      tb.build(this.bowlTable);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.55, 0.22, 24), lam("bowl", () => ({ color: "#c9d8d4" })));
      bowl.position.set(PLACE_X, WHARF_Y + 0.91, PLACE_Z); this.bowlTable.add(bowl);
      const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.78, 24), lam("bowlWater", () => ({ color: "#5fa6c4" })));
      liquid.rotation.x = -Math.PI / 2; liquid.position.set(PLACE_X, WHARF_Y + 1.03, PLACE_Z); this.bowlTable.add(liquid);
      this.bowlTable.visible = false; R.add(this.bowlTable);

      const shelf = new THREE.Group(); shelf.position.set(PLACE_X, WHARF_Y, PLACE_Z); // pivot at its base
      const sbb = new Batch();
      sbb.add(boxGeo(V(-1.6, 0, -0.5), V(1.6, 0.22, 0.5), 2), M.wood);
      sbb.add(boxGeo(V(-1.6, 0, -0.5), V(-1.38, 6.4, 0.5), 2), M.wood);
      sbb.add(boxGeo(V(1.38, 0, -0.5), V(1.6, 6.4, 0.5), 2), M.wood);
      sbb.add(boxGeo(V(-1.6, 6.2, -0.5), V(1.6, 6.4, 0.5), 2), M.wood);
      for (let yy = 0.9; yy < 6.2; yy += 1.05) sbb.add(boxGeo(V(-1.45, yy, -0.45), V(1.45, yy + 0.12, 0.45), 2), M.wood);
      const bookCols = ["#7a3e3a", "#3d5a72", "#b08a4a", "#4a6b48", "#8a5a8a"];
      for (let i = 0; i < 10; i++) { // the weight is all at the TOP - that's the whole point of the analogy
        const bx = -1.3 + i * 0.27;
        sbb.add(boxGeo(V(bx, 5.3, -0.3), V(bx + 0.21, 6.05, 0.3), 0), lam("book" + i, () => ({ color: bookCols[i % bookCols.length] })));
      }
      sbb.build(shelf);
      shelf.visible = false; this.bookshelf = shelf; R.add(shelf);
    }

    // ---- the engineer's desk and sealed plans (shots 13-14) ----
    {
      const db = new Batch();
      db.add(boxGeo(V(DESK_X - 1.0, WHARF_Y + 0.7, DESK_Z - 0.55), V(DESK_X + 1.0, WHARF_Y + 0.8, DESK_Z + 0.55), 2), M.wood);
      for (const dx of [-0.9, 0.9]) for (const dz of [-0.45, 0.45])
        db.add(boxGeo(V(DESK_X + dx - 0.07, WHARF_Y, DESK_Z + dz - 0.07), V(DESK_X + dx + 0.07, WHARF_Y + 0.7, DESK_Z + dz + 0.07), 2), M.wood);
      db.add(boxGeo(V(DESK_X - 0.5, WHARF_Y + 0.8, DESK_Z - 0.3), V(DESK_X + 0.4, WHARF_Y + 0.82, DESK_Z + 0.3), 0), M.paper);
      db.build(this.desk);
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 16), lam("seal", () => ({ color: "#9e2d26" })));
      seal.position.set(DESK_X + 0.3, WHARF_Y + 0.84, DESK_Z); this.desk.add(seal);
      this.desk.visible = false; R.add(this.desk);
    }

    // ---- the 1915 city across the river (sight-line culling of any building in front of a lens) ----
    buildTown(R, kit, sightLines());

    // ---- foreground framing objects ----
    for (const fg of FOREGROUND) {
      const o = kitClone(kit, fg.kit, fg.s ?? 1);
      if (!o) continue;
      o.position.set(...fg.pos); o.rotation.y = fg.yaw ?? 0; o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b }); R.add(o);
    }
  }

  /** camera-relative sun, frozen per shot */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const ss = s as ShotDef & { sunAz?: number; sunEl?: number };
    const az = THREE.MathUtils.degToRad(ss.sunAz ?? SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(ss.sunEl ?? SUN_SHOT[id]?.el ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light];
    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 2200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    // ---- light rig ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0;
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog, sun disc, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    const W = this.WU, wc = K.water;
    untone(wc.near, W.wNearC.value); untone(wc.mid, W.wMidC.value); untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value); untone(wc.trough, W.wTrough.value); untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade); W.wTime.value = t;

    // ---- the Eastland: capsize in shot 7, on her side through 14, raised & grey for 15-17 ----
    const cap = smooth((t - CAPSIZE_T + 0.1) / 2.0);
    const raised = id >= 15;
    const lift = raised ? smooth((t - RAISE_T + 0.9) / 1.8) : 0;
    const side = id >= 7 && id <= 14 ? cap : raised ? 1 - lift : 0;
    this.ship.rotation.x = -ROLL * side; // toward the wharf (-z)
    this.ship.position.set(0, 0.25 * lift, SHIP_Z);
    this.hull.material = raised ? this.M.hullGrey : this.M.hull;
    this.turret.visible = raised;
    for (const sp of this.smoke) sp.visible = id < 7;
    this.gangplanks.visible = id < 7;

    // ---- the analogies and the desk ----
    this.bowlTable.visible = id === 10;
    this.bookshelf.visible = id === 11 || id === 12;
    this.bookshelf.rotation.z = (id === 11 || id === 12) ? smooth((t - COLLAPSE_T + 0.7) / 1.4) * 1.25 : 0;
    this.desk.visible = id === 13 || id === 14;

    // ---- foreground framing objects ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;
    // ---- cast (cards + water-splash Fx are staged by cast.ts; world.ts never draws cards) ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = s.light === "golden" ? "#ffcf9e" : "#ffffff";
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      if (a.mat.emissiveMap) a.mat.emissive.set(tint);
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const ef = this.fx(fi++);
      ef.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      ef.use(!!p.soft);
      ef.mesh.visible = true;
      ef.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) ef.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { ef.mesh.quaternion.copy(cam.quaternion); ef.mesh.rotateZ(p.rot ?? 0); }
      ef.mesh.scale.set(p.w, p.h, 1);
      fused.push(ef);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const ef of fused) ef.bind();
    return focus;
  }
}

const WATER_DECL = `#include <common>
varying vec3 vWP;
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime;`;
const WATER_COL = `
  vec3 wV = vWP - cameraPosition;
  float wd = length(wV);
  float wDep = asin(clamp(-wV.y / wd, 0.0, 1.0));
  float wf = 1.0 - smoothstep(0.0, 0.42, wDep);
  vec3 wc = mix(mix(wNearC, wMidC, smoothstep(0.0, 0.55, wf)), wFarC, smoothstep(0.55, 1.0, wf));
  vec2 wp = vWP.xz + vec2(0.35 * wTime, 0.0);
  vec4 mk = mix(texture2D(wNearTex, wp / 8.0), texture2D(wFarTex, wp / 40.0 + 0.37), smoothstep(25.0, 90.0, wd));
  wc = mix(wc, wTrough, mk.g * 0.6);
  wc = mix(wc, wCrest, mk.r * 0.7);
  wc = mix(wc, wGlint, mk.b * (0.3 + 0.5 * wf));
  diffuseColor.rgb = wc;`;

/** horizontal quad facing up at height y covering x0..x1, z0..z1 (z0 < z1) */
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, y: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
/** quay wall from y0 to y1 at z, facing +-z (dir) */
function wallQuad(x0: number, x1: number, z: number, y0: number, y1: number, dir: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4, v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
/** the Eastland's hull: an open, tapered shell, 80 m long, 12 m beam, y = -2 .. 6 */
function hullGeo() {
  const xs = [-40, -36, -20, 0, 20, 36, 40];
  const top = [1.2, 3.4, 6, 6, 6, 3.4, 1.2];
  const bot = [0.8, 2.2, 4.2, 4.6, 4.2, 2.2, 0.8];
  const yT = 6, yB = -2;
  const pos: number[] = [], uv: number[] = [];
  let u = 0;
  const face = (a: number[], b: number[], c: number[], d: number[], v1 = 1) => {
    for (const p of [a, b, c, a, c, d]) pos.push(p[0], p[1], p[2]);
    uv.push(0, 0, u, 0, u, v1, 0, 0, u, v1, 0, v1);
    u += 1;
  };
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1], t0 = top[i], t1 = top[i + 1], b0 = bot[i], b1 = bot[i + 1];
    face([x0, yB, b0], [x1, yB, b1], [x1, yT, t1], [x0, yT, t0]);        // starboard
    face([x1, yB, -b1], [x0, yB, -b0], [x0, yT, -t0], [x1, yT, -t1]);    // port
    face([x0, yB, -b0], [x1, yB, -b1], [x1, yB, b1], [x0, yB, b0], 0.35); // bottom
  }
  const i0 = 0, iL = xs.length - 1;
  face([xs[i0], yB, -bot[i0]], [xs[i0], yB, bot[i0]], [xs[i0], yT, top[i0]], [xs[i0], yT, -top[i0]]);
  face([xs[iL], yB, bot[iL]], [xs[iL], yB, -bot[iL]], [xs[iL], yT, -top[iL]], [xs[iL], yT, top[iL]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
