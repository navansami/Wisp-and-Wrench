import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Collision } from "./collision";
import { rng } from "./util";

export const GRID = 9;           // blocks per side
export const BLOCK = 46;         // block size incl. sidewalk (m)
export const ROAD = 16;          // road width (m)
export const CELL = BLOCK + ROAD; // 62
export const HALF = (GRID * CELL) / 2;

export type PlazaKind = "safehouse" | "tower" | "spire" | "plaza";
export interface Plaza { kind: PlazaKind; x: number; z: number; i: number; j: number; name: string }

export interface City {
  group: THREE.Group;
  collision: Collision;
  plazas: Plaza[];
  minimap: HTMLCanvasElement;
  neon: THREE.MeshBasicMaterial;     // animated flicker
  beacons: THREE.MeshBasicMaterial;  // rooftop blinkers
  windows: THREE.MeshStandardMaterial;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  streetLights: THREE.MeshBasicMaterial;
  emitters: Emitter[];
  water: THREE.MeshPhongMaterial;
}

export const blockCenter = (i: number, j: number) =>
  new THREE.Vector2((i - (GRID - 1) / 2) * CELL, (j - (GRID - 1) / 2) * CELL);

export const DISTRICTS = [
  ["Choke Yards", "Ashline", "Foundry Gate"],
  ["Rust Hollow", "Overseer Plaza", "Neon Shelf"],
  ["The Drowned Blocks", "Low Market", "Cinder Row"],
];
export function districtAt(x: number, z: number) {
  const f = (v: number) => Math.max(0, Math.min(2, Math.floor((v + HALF) / (HALF * 2 / 3))));
  return DISTRICTS[f(z)][f(x)];
}

export type Ambient = "ash" | "embers" | "spores" | "rain" | "none";
export interface Theme {
  tag: string;                 // subtitle shown on arrival
  tints: string[];             // facade palette
  height: number;              // building height multiplier
  ruin: number;                // chance a building is a ruin
  signs: number;               // chance of a neon sign per building
  strips: boolean;             // neon edge strips on towers
  fog: string; fogDensity: number;
  light: string;               // hemisphere sky tint
  ground: string;              // ground tint
  ambient: Ambient;
  water?: boolean;
  props?: "industrial" | "burned" | "toxic" | "regime" | "market" | "cinder" | "foundry";
}

export const THEMES: Record<string, Theme> = {
  "Choke Yards": { tag: "The smokestacks never sleep", tints: ["#8a6a52", "#7a6656", "#94765a"], height: 0.55, ruin: 0.15, signs: 0.2, strips: false, fog: "#8a5e3a", fogDensity: 1.3, light: "#d29a62", ground: "#9a8670", ambient: "ash", props: "industrial" },
  "Ashline": { tag: "Burned when the Overseer rose", tints: ["#4a4240", "#3e3a38", "#5a4a42"], height: 0.7, ruin: 0.55, signs: 0.08, strips: false, fog: "#6a3a26", fogDensity: 1.15, light: "#e08050", ground: "#5a5250", ambient: "embers", props: "burned" },
  "Foundry Gate": { tag: "Where the Overseer builds its army", tints: ["#5e666e", "#6a6e70", "#585e64"], height: 0.85, ruin: 0.08, signs: 0.25, strips: false, fog: "#76604a", fogDensity: 1.1, light: "#d0a070", ground: "#86807a", ambient: "ash", props: "foundry" },
  "Rust Hollow": { tag: "Nothing grows here anymore", tints: ["#7a5a3e", "#6e5236", "#806a4a"], height: 0.5, ruin: 0.42, signs: 0.12, strips: false, fog: "#5e6a3a", fogDensity: 1.25, light: "#b8c070", ground: "#76725a", ambient: "spores", props: "toxic" },
  "Overseer Plaza": { tag: "Every window is watching", tints: ["#3a424e", "#34404a", "#42484f"], height: 1.3, ruin: 0, signs: 0.3, strips: true, fog: "#4e3a40", fogDensity: 1.0, light: "#c07a80", ground: "#80828a", ambient: "none", props: "regime" },
  "Neon Shelf": { tag: "The lights stayed on. The people didn't", tints: ["#4a4458", "#3e4658", "#544a5e"], height: 1.15, ruin: 0.04, signs: 0.95, strips: true, fog: "#3e2c52", fogDensity: 1.1, light: "#9a70d0", ground: "#5e586c", ambient: "rain" },
  "The Drowned Blocks": { tag: "The sea came in and never left", tints: ["#5a6a6c", "#4e5e62", "#66706e"], height: 0.7, ruin: 0.35, signs: 0.3, strips: false, fog: "#3a5658", fogDensity: 1.35, light: "#80b0b0", ground: "#4e5c5e", ambient: "rain", water: true },
  "Low Market": { tag: "Scrap trades hands here — quietly", tints: ["#9a7a5a", "#a08060", "#8e7058"], height: 0.42, ruin: 0.1, signs: 0.7, strips: false, fog: "#7e5a3e", fogDensity: 1.0, light: "#e0a870", ground: "#9a8468", ambient: "ash", props: "market" },
  "Cinder Row": { tag: "The ground still burns", tints: ["#5a3a32", "#4e3430", "#64463a"], height: 0.6, ruin: 0.45, signs: 0.18, strips: false, fog: "#743424", fogDensity: 1.2, light: "#ff8050", ground: "#4a3e3a", ambient: "embers", props: "cinder" },
};
export const themeAt = (x: number, z: number) => THEMES[districtAt(x, z)];

export interface Emitter { x: number; y: number; z: number; kind: "smoke" | "fire" | "steam" }

const DISTRICT_NAMES = ["Ashline", "Cinder Row", "Low Market", "Foundry Gate", "The Drowned Blocks", "Rust Hollow", "Neon Shelf", "Choke Yards"];

// ------------------------------------------------------------------ textures

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function facadeTextures(r: ReturnType<typeof rng>) {
  const S = 1024, COLS = 16, ROWS = 24;
  const [c, g] = canvas(S, S);
  const [e, ge] = canvas(S, S);
  // weathered concrete
  g.fillStyle = "#5d5a55"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = r.int(60, 120);
    g.fillStyle = `rgba(${v},${v - 4},${v - 10},${r.range(0.04, 0.14)})`;
    g.fillRect(r.range(0, S), r.range(0, S), r.range(2, 30), r.range(2, 18));
  }
  // grime streaks
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(20,16,12,${r.range(0.05, 0.18)})`;
    g.fillRect(r.range(0, S), r.range(0, S), r.range(2, 6), r.range(40, 200));
  }
  ge.fillStyle = "#000"; ge.fillRect(0, 0, S, S);
  const cw = S / COLS, rh = S / ROWS;
  const warm = ["#ffb35c", "#ff9a3c", "#ffd08a"], cool = ["#5ce1ff", "#7af0e0"], hot = ["#ff3d7f", "#d35cff"];
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) {
      const wx = x * cw + cw * 0.18, wy = y * rh + rh * 0.22, ww = cw * 0.64, wh = rh * 0.56;
      g.fillStyle = "#14171b"; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = "rgba(120,140,150,0.25)"; g.fillRect(wx, wy, ww, 2);
      if (r.chance(0.07)) { // broken / boarded
        g.fillStyle = "#3a2c22"; g.fillRect(wx, wy, ww, wh);
        continue;
      }
      if (r.chance(0.22)) {
        const p = r.next();
        const col = p < 0.7 ? r.pick(warm) : p < 0.9 ? r.pick(cool) : r.pick(hot);
        ge.fillStyle = col; ge.globalAlpha = r.range(0.45, 1);
        ge.fillRect(wx, wy, ww, wh);
        ge.globalAlpha = 1;
        g.fillStyle = col; g.globalAlpha = 0.5; g.fillRect(wx, wy, ww, wh); g.globalAlpha = 1;
      }
    }
  const map = new THREE.CanvasTexture(c);
  const emi = new THREE.CanvasTexture(e);
  for (const t of [map, emi]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  map.colorSpace = emi.colorSpace = THREE.SRGBColorSpace;
  return { map, emi, metersW: 32, metersH: 64 };
}

function groundTexture() {
  const S = 1024, k = S / CELL; // px per meter
  const [c, g] = canvas(S, S);
  g.fillStyle = "#45464a"; g.fillRect(0, 0, S, S);
  const r = rng(99);
  for (let i = 0; i < 9000; i++) {
    const v = r.int(30, 70);
    g.fillStyle = `rgba(${v},${v},${v},${r.range(0.05, 0.2)})`;
    g.fillRect(r.range(0, S), r.range(0, S), r.range(1, 6), r.range(1, 6));
  }
  // cracks & oil
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = `rgba(10,10,10,${r.range(0.3, 0.6)})`; g.lineWidth = r.range(1, 3);
    g.beginPath(); let x = r.range(0, S), y = r.range(0, S); g.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += r.range(-40, 40); y += r.range(-40, 40); g.lineTo(x, y); }
    g.stroke();
  }
  // sidewalk (block area): block occupies [ROAD/2, ROAD/2 + BLOCK]
  const b0 = (ROAD / 2) * k, bs = BLOCK * k;
  g.fillStyle = "#6a6660"; g.fillRect(b0, b0, bs, bs);
  for (let i = 0; i < 4000; i++) {
    const v = r.int(55, 95);
    g.fillStyle = `rgba(${v},${v - 2},${v - 6},0.15)`;
    g.fillRect(b0 + r.range(0, bs), b0 + r.range(0, bs), r.range(2, 8), r.range(2, 8));
  }
  g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 2;
  for (let t = 0; t <= BLOCK; t += 2.5) {
    g.beginPath(); g.moveTo(b0 + t * k, b0); g.lineTo(b0 + t * k, b0 + bs); g.stroke();
    g.beginPath(); g.moveTo(b0, b0 + t * k); g.lineTo(b0 + bs, b0 + t * k); g.stroke();
  }
  g.strokeStyle = "#77746d"; g.lineWidth = 0.5 * k; g.strokeRect(b0, b0, bs, bs); // curb
  // lane markings (faded yellow dashes) along road centers at 0 and S
  g.strokeStyle = "rgba(210,170,60,0.55)"; g.lineWidth = 0.25 * k; g.setLineDash([3 * k, 3 * k]);
  for (const p of [0.5, S - 0.5]) {
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
  }
  g.setLineDash([]);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const SIGN_TEXT = ["OBEY", "OVERSEER\nWATCHES", "SCRAP\n= LIFE", "CURFEW\n22:00", "NO\nUNITS", "RECYCLE\nYOURSELF", "全", "ZONE 7", "COMPLY", "HOPE IS\nOBSOLETE", "OPEN", "電"];
const SIGN_COLORS = ["#ff2d6f", "#2df0ff", "#ffb02d", "#b45cff", "#58ff8a", "#ff4a2d"];

function signAtlas() {
  const W = 1024, H = 512, cols = 4, rows = 3, cw = W / cols, ch = H / rows;
  const [c, g] = canvas(W, H);
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  SIGN_TEXT.forEach((txt, i) => {
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, col = SIGN_COLORS[i % SIGN_COLORS.length];
    g.save();
    g.strokeStyle = col; g.lineWidth = 6; g.shadowColor = col; g.shadowBlur = 16;
    g.strokeRect(x + 10, y + 10, cw - 20, ch - 20);
    g.fillStyle = col; g.font = "700 46px 'Chakra Petch', Impact, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const lines = txt.split("\n");
    lines.forEach((l, k) => g.fillText(l, x + cw / 2, y + ch / 2 + (k - (lines.length - 1) / 2) * 48));
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, cols, rows };
}

// ------------------------------------------------------------------ geometry helpers

/** Box with UVs in meters so facade textures tile at real-world scale. */
function buildingBox(w: number, h: number, d: number, x: number, y: number, z: number, uOff: number, vOff: number, tint: THREE.Color, mw: number, mh: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // face order: +x, -x, +y, -y, +z, -z (4 verts each)
  for (let f = 0; f < 6; f++) {
    const fw = f < 2 ? d : w;
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      if (f === 2 || f === 3) { uv.setXY(i, 0.01, 0.01); continue; } // roof: dark corner
      uv.setXY(i, uv.getX(i) * (fw / mw) + uOff, uv.getY(i) * (h / mh) + vOff);
    }
  }
  const colors = new Float32Array(24 * 3);
  for (let i = 0; i < 24; i++) {
    const roof = i >= 8 && i < 16;
    const s = roof ? 0.45 : 1;
    colors.set([tint.r * s, tint.g * s, tint.b * s], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.translate(x, y + h / 2, z);
  return g;
}

function coloredBox(w: number, h: number, d: number, x: number, y: number, z: number, col: THREE.Color, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.deleteAttribute("uv");
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) colors.set([col.r, col.g, col.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (rotY) g.rotateY(rotY);
  g.translate(x, y + h / 2, z);
  return g;
}

function colorGeo(g: THREE.BufferGeometry, col: THREE.Color) {
  if (g.attributes.uv) g.deleteAttribute("uv");
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([col.r, col.g, col.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

// ------------------------------------------------------------------ city

export function buildCity(seed = 7): City {
  const r = rng(seed);
  const group = new THREE.Group();
  const col = new Collision();
  const plazas: Plaza[] = [];

  // --- choose special blocks
  const mid = (GRID - 1) / 2;
  const special = new Map<string, PlazaKind>();
  special.set(`${mid},${mid}`, "spire");
  const towers = [[1, 1], [7, 2], [2, 6], [6, 7], [4, 1]];
  towers.forEach(([i, j]) => special.set(`${i},${j}`, "tower"));
  const safes = [[1, 3], [6, 4], [3, 7], [5, 0]];
  safes.forEach(([i, j]) => special.set(`${i},${j}`, "safehouse"));
  for (let k = 0; k < 5; k++) {
    const i = r.int(0, GRID - 1), j = r.int(0, GRID - 1);
    if (!special.has(`${i},${j}`)) special.set(`${i},${j}`, "plaza");
  }
  let nameIx = 0;
  special.forEach((kind, key) => {
    const [i, j] = key.split(",").map(Number);
    const c = blockCenter(i, j);
    const name = kind === "spire" ? "The Spire" : kind === "safehouse" ? `Safehouse ${String.fromCharCode(65 + plazas.filter(p => p.kind === "safehouse").length)}` :
      kind === "tower" ? `Relay ${DISTRICT_NAMES[nameIx++ % DISTRICT_NAMES.length]}` : "Square";
    plazas.push({ kind, x: c.x, z: c.y, i, j, name });
  });

  // --- materials
  const fac = facadeTextures(r);
  const windows = new THREE.MeshStandardMaterial({
    map: fac.map, emissiveMap: fac.emi, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.6,
    roughness: 0.92, metalness: 0.05, vertexColors: true,
  });
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.2 });
  const neon = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beacons = new THREE.MeshBasicMaterial({ color: 0xff2030, toneMapped: false });
  const streetLights = new THREE.MeshBasicMaterial({ color: 0xffc27a, toneMapped: false });

  // --- ground
  const gt = groundTexture();
  const SIZE = GRID * CELL + 260;
  gt.repeat.set(SIZE / CELL, SIZE / CELL);
  // align: texture cell origin = road center line at x = -HALF
  gt.offset.set(((-SIZE / 2 + HALF) / CELL) % 1, ((-SIZE / 2 + HALF) / CELL) % 1);
  const groundGeo = new THREE.PlaneGeometry(SIZE, SIZE, 64, 64);
  {
    // vertex colours blend each district's ground tint (sampled around each vertex for soft borders)
    const pos = groundGeo.attributes.position, cols = new Float32Array(pos.count * 3), tmp = new THREE.Color(), acc = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = -pos.getY(i);
      acc.setRGB(0, 0, 0);
      for (const [dx, dz] of [[-12, -12], [12, -12], [-12, 12], [12, 12], [0, 0]]) acc.add(tmp.set(themeAt(x + dx, z + dz).ground));
      acc.multiplyScalar(1 / 5 / 0.62);
      cols.set([acc.r, acc.g, acc.b], i * 3);
    }
    groundGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  }
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ map: gt, roughness: 0.78, metalness: 0.1, vertexColors: true }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const bGeos: THREE.BufferGeometry[] = [];
  const pGeos: THREE.BufferGeometry[] = [];
  const nGeos: THREE.BufferGeometry[] = [];
  const beaconGeos: THREE.BufferGeometry[] = [];
  const lampGeos: THREE.BufferGeometry[] = [];
  const glowGeos: THREE.BufferGeometry[] = [];   // vertex-coloured emissive (neon strips, string lights, toxic pools, fissures)
  const emitters: Emitter[] = [];
  let T: Theme = THEMES["Low Market"];
  const glow = (g: THREE.BufferGeometry, col: string | THREE.Color, mul = 2.5) => {
    const c = new THREE.Color(col).multiplyScalar(mul);
    glowGeos.push(colorGeo(g.index ? g.toNonIndexed() : g, c));
    const last = glowGeos[glowGeos.length - 1];
    if (last.attributes.normal) last.deleteAttribute("normal");
  };
  const atlas = signAtlas();
  neon.map = atlas.tex;

  const concrete = [new THREE.Color("#a39d94"), new THREE.Color("#8f969a"), new THREE.Color("#a8917c"), new THREE.Color("#7d827a"), new THREE.Color("#9b8a8a")];
  const rust = new THREE.Color("#7a4a2c"), steel = new THREE.Color("#4b5257"), dark = new THREE.Color("#2b2d30");

  const addSign = (x: number, y: number, z: number, w: number, h: number, rotY: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const k = r.int(0, SIGN_TEXT.length - 1);
    const cu = (k % atlas.cols) / atlas.cols, cv = 1 - (Math.floor(k / atlas.cols) + 1) / atlas.rows;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, cu + uv.getX(i) / atlas.cols, cv + uv.getY(i) / atlas.rows);
    g.rotateY(rotY);
    g.translate(x, y, z);
    nGeos.push(g);
  };

  const addBuilding = (x: number, z: number, w: number, d: number, h: number, ruined: boolean) => {
    const tint = new THREE.Color(r.pick(T.tints)).lerp(r.pick(concrete), 0.25).multiplyScalar(r.range(0.85, 1.12));
    if (ruined) tint.multiplyScalar(0.75);
    bGeos.push(buildingBox(w, h, d, x, 0, z, r.next(), Math.floor(r.next() * 4) / 4, tint, fac.metersW, fac.metersH));
    col.addCentered(x, z, w, d, h, 0, "building");
    // setbacks on tall towers
    let top = h;
    if (!ruined && h > 40 && r.chance(0.7)) {
      const w2 = w * r.range(0.55, 0.8), d2 = d * r.range(0.55, 0.8), h2 = r.range(10, 40);
      bGeos.push(buildingBox(w2, h2, d2, x, h, z, r.next(), 0, tint, fac.metersW, fac.metersH));
      top = h + h2;
    }
    // rooftop clutter + blinking beacon
    if (!ruined) {
      for (let k = 0; k < r.int(1, 3); k++)
        pGeos.push(coloredBox(r.range(2, 5), r.range(1.5, 3.5), r.range(2, 5), x + r.range(-w / 4, w / 4), top, z + r.range(-d / 4, d / 4), steel));
      if (top > 35) {
        const ah = r.range(6, 16);
        pGeos.push(coloredBox(0.4, ah, 0.4, x, top, z, dark));
        beaconGeos.push(new THREE.SphereGeometry(0.7, 6, 4).translate(x, top + ah, z));
      }
    } else {
      // rubble at the base of ruined buildings
      for (let k = 0; k < 4; k++) {
        const rw = r.range(2, 5), rh = r.range(0.6, 1.6);
        const rx = x + r.range(-w / 2 - 2, w / 2 + 2), rz = z + r.range(-d / 2 - 2, d / 2 + 2);
        pGeos.push(coloredBox(rw, rh, rw, rx, 0, rz, tint.clone().multiplyScalar(0.7), r.range(0, 3)));
        col.addCentered(rx, rz, rw * 0.8, rw * 0.8, rh, 0, "clutter");
      }
    }
    // neon signs at street level
    // neon edge strips climbing the towers
    if (T.strips && !ruined && h > 25) {
      const col = r.pick(["#ff2d6f", "#2df0ff", "#b45cff", "#ff3df0", "#ff2030"]);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (r.chance(0.6))
        glow(new THREE.BoxGeometry(0.25, h * r.range(0.5, 0.95), 0.25).translate(x + sx * (w / 2 + 0.1), h * 0.45, z + sz * (d / 2 + 0.1)), col, 2.2);
      if (r.chance(0.5)) glow(new THREE.BoxGeometry(w + 0.4, 0.3, d + 0.4).translate(x, h - 0.5, z), col, 1.6);
    }
    if (r.chance(T.signs) && h > 10) {
      const side = r.int(0, 3);
      const sw = r.range(3, 6), sh = sw * 0.75, sy = r.range(5, 14);
      const off = 0.15;
      if (side === 0) addSign(x, sy, z + d / 2 + off, sw, sh, 0);
      if (side === 1) addSign(x, sy, z - d / 2 - off, sw, sh, Math.PI);
      if (side === 2) addSign(x + w / 2 + off, sy, z, sw, sh, Math.PI / 2);
      if (side === 3) addSign(x - w / 2 - off, sy, z, sw, sh, -Math.PI / 2);
    }
  };

  /** District set-pieces. Returns true when the block is fully claimed (no regular buildings). */
  const decorate = (cx: number, cz: number): boolean => {
    const inner = BLOCK - 8;
    const rx = () => cx + r.range(-inner / 2, inner / 2), rz = () => cz + r.range(-inner / 2, inner / 2);
    switch (T.props) {
      case "industrial":
      case "foundry": {
        // smokestacks
        for (let k = 0; k < r.int(1, 2); k++) {
          const x = rx(), z = rz(), h = r.range(26, 48), rad = r.range(1.4, 2.4);
          pGeos.push(colorGeo(new THREE.CylinderGeometry(rad * 0.8, rad, h, 12).translate(x, h / 2, z), new THREE.Color("#5e4a3e")));
          pGeos.push(colorGeo(new THREE.CylinderGeometry(rad * 0.85, rad * 0.85, 1.2, 12).translate(x, h - 3, z), new THREE.Color("#8a3a2a")));
          col.addCentered(x, z, rad * 2, rad * 2, h, 0, "building");
          emitters.push({ x, y: h, z, kind: "smoke" });
        }
        // container stacks
        const cc = ["#9a3a2a", "#2a5a7a", "#7a6a2a", "#3a6a4a", "#6a6a6a"];
        for (let k = 0; k < r.int(2, 4); k++) {
          const x = rx(), z = rz(), rot = r.chance(0.5) ? 0 : Math.PI / 2, n = r.int(1, 3);
          for (let s = 0; s < n; s++) pGeos.push(coloredBox(2.5, 2.6, 6.2, x, s * 2.6, z, new THREE.Color(r.pick(cc)), rot));
          col.addCentered(x, z, rot ? 6.2 : 2.5, rot ? 2.5 : 6.2, n * 2.6, 0, "building");
        }
        if (T.props === "foundry" && r.chance(0.6)) {
          // gantry crane over the block
          const x = cx, z = cz, h = 22;
          for (const s of [-1, 1]) {
            pGeos.push(coloredBox(1.2, h, 1.2, x + s * 14, 0, z - 10, new THREE.Color("#c89a2a")));
            pGeos.push(coloredBox(1.2, h, 1.2, x + s * 14, 0, z + 10, new THREE.Color("#c89a2a")));
            col.addCentered(x + s * 14, z - 10, 1.2, 1.2, h, 0, "pole");
            col.addCentered(x + s * 14, z + 10, 1.2, 1.2, h, 0, "pole");
          }
          pGeos.push(coloredBox(30, 1.6, 2, x, h, z - 10, new THREE.Color("#c89a2a")));
          pGeos.push(coloredBox(30, 1.6, 2, x, h, z + 10, new THREE.Color("#c89a2a")));
          pGeos.push(coloredBox(3, 2, 22, x + r.range(-10, 10), h - 1, z, new THREE.Color("#3a3a3a")));
        }
        return r.chance(0.35); // some blocks are pure yard
      }
      case "burned": {
        for (let k = 0; k < r.int(2, 4); k++) emitters.push({ x: rx(), y: 0.6, z: rz(), kind: "fire" });
        return false;
      }
      case "cinder": {
        // glowing fissures across the ground + fires
        for (let k = 0; k < r.int(3, 6); k++) {
          const x = rx(), z = rz(), len = r.range(4, 12);
          glow(new THREE.BoxGeometry(len, 0.06, r.range(0.15, 0.4)).rotateY(r.range(0, Math.PI)).translate(x, 0.04, z), "#ff5a1a", 2.4);
        }
        for (let k = 0; k < r.int(1, 3); k++) emitters.push({ x: rx(), y: 0.4, z: rz(), kind: "fire" });
        return false;
      }
      case "toxic": {
        for (let k = 0; k < r.int(2, 4); k++) {
          const x = cx + r.range(-BLOCK / 2, BLOCK / 2), z = cz + r.range(-BLOCK / 2, BLOCK / 2), rad = r.range(1.5, 4);
          glow(new THREE.CircleGeometry(rad, 18).rotateX(-Math.PI / 2).translate(x, 0.05, z), "#6aff3a", 1.1);
          emitters.push({ x, y: 0.2, z, kind: "steam" });
        }
        // junk piles
        for (let k = 0; k < r.int(1, 3); k++) {
          const x = rx(), z = rz();
          for (let s = 0; s < 5; s++) pGeos.push(coloredBox(r.range(1, 3), r.range(0.5, 1.5), r.range(1, 3), x + r.range(-2, 2), r.range(0, 1), z + r.range(-2, 2), new THREE.Color(r.pick(["#6a4a2a", "#5a5a52", "#7a5232"])), r.range(0, 3)));
          col.addCentered(x, z, 4, 4, 2, 0, "clutter");
        }
        return false;
      }
      case "regime": {
        // surveillance pylons at the block corners
        for (const [sx, sz] of [[-1, -1], [1, 1]]) {
          const x = cx + sx * (BLOCK / 2 - 2), z = cz + sz * (BLOCK / 2 - 2), h = r.range(14, 22);
          pGeos.push(coloredBox(1.4, h, 1.4, x, 0, z, new THREE.Color("#1c1e22")));
          glow(new THREE.BoxGeometry(1.5, h * 0.7, 0.2).translate(x, h * 0.5, z + 0.7), "#ff1a2a", 2.6);
          glow(new THREE.BoxGeometry(0.2, h * 0.7, 1.5).translate(x + 0.7, h * 0.5, z), "#ff1a2a", 2.6);
          col.addCentered(x, z, 1.4, 1.4, h, 0, "pole");
        }
        return false;
      }
      case "market": {
        if (!r.chance(0.45)) return false;
        // a market block: rows of stalls with tarps and string lights
        const tarps = ["#b8462a", "#2a7a8a", "#c8a02a", "#6a3a8a", "#3a8a4a"];
        for (let sx = -2; sx <= 2; sx++) for (let sz = -1; sz <= 1; sz += 2) {
          const x = cx + sx * 7.5, z = cz + sz * 6;
          for (const [px, pz] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.2], [1.6, 1.2]]) pGeos.push(coloredBox(0.15, 2.4, 0.15, x + px, 0, z + pz, dark));
          pGeos.push(coloredBox(4, 0.12, 3.2, x, 2.4, z, new THREE.Color(r.pick(tarps))));
          pGeos.push(coloredBox(3, 0.9, 1, x, 0, z - 0.8, new THREE.Color("#6a5240")));
          col.addCentered(x, z - 0.8, 3, 1, 0.9, 0, "clutter");
          if (r.chance(0.3)) emitters.push({ x: x + 1, y: 1.2, z: z + 0.5, kind: "steam" });
        }
        for (let k = -2; k <= 2; k++) {
          for (let b = 0; b < 12; b++) {
            const t = b / 11, x = cx - 18 + t * 36, sag = Math.sin(t * Math.PI) * 1.2;
            glow(new THREE.SphereGeometry(0.09, 5, 4).translate(x, 3.6 - sag, cz + k * 3), r.pick(["#ffd27a", "#ff9a5a", "#fff0c0"]), 2.6);
          }
        }
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const c = blockCenter(i, j);
      const kind = special.get(`${i},${j}`);
      const distC = Math.hypot(i - mid, j - mid) / mid; // 0 center .. ~1.4 corners
      if (kind === "spire") {
        // The Overseer's Spire
        const tint = new THREE.Color("#5a6168");
        bGeos.push(buildingBox(20, 120, 20, c.x, 0, c.y, 0, 0, tint, fac.metersW, fac.metersH));
        bGeos.push(buildingBox(13, 60, 13, c.x, 120, c.y, 0.5, 0, tint, fac.metersW, fac.metersH));
        pGeos.push(coloredBox(2, 40, 2, c.x, 180, c.y, dark));
        beaconGeos.push(new THREE.TorusGeometry(9, 0.6, 6, 32).rotateX(Math.PI / 2).translate(c.x, 150, c.y));
        beaconGeos.push(new THREE.TorusGeometry(6, 0.5, 6, 24).rotateX(Math.PI / 2).translate(c.x, 170, c.y));
        beaconGeos.push(new THREE.SphereGeometry(2, 8, 6).translate(c.x, 220, c.y));
        col.addCentered(c.x, c.y, 20, 20, 180, 0, "building");
        for (const [dx, dz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
          pGeos.push(coloredBox(3, 1.2, 3, c.x + dx, 0, c.y + dz, steel));
          col.addCentered(c.x + dx, c.y + dz, 3, 3, 1.2, 0, "clutter");
        }
        continue;
      }
      if (kind) {
        // open square: a few planters / barricades around the edge
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + r.range(-0.3, 0.3), rr = r.range(15, 19);
          const px = c.x + Math.cos(a) * rr, pz = c.y + Math.sin(a) * rr;
          pGeos.push(coloredBox(3.2, 0.9, 1, px, 0, pz, new THREE.Color("#8a857c"), -a));
          col.addCentered(px, pz, 2.4, 2.4, 0.9, 0, "clutter");
        }
        continue;
      }
      // regular block: split into lots
      T = themeAt(c.x, c.y);
      if (decorate(c.x, c.y)) continue;
      const lots = r.chance(0.35) ? 1 : r.chance(0.5) ? 2 : 4;
      const inner = BLOCK - 6;
      const tall = (14 + (1 - Math.min(distC, 1)) * 70) * T.height;
      const subs: [number, number, number, number][] = [];
      if (lots === 1) subs.push([c.x, c.y, inner, inner]);
      else if (lots === 2) {
        const vertical = r.chance(0.5);
        for (const s of [-1, 1]) subs.push(vertical ? [c.x + s * inner / 4, c.y, inner / 2 - 2, inner] : [c.x, c.y + s * inner / 4, inner, inner / 2 - 2]);
      } else for (const sx of [-1, 1]) for (const sz of [-1, 1]) subs.push([c.x + sx * inner / 4, c.y + sz * inner / 4, inner / 2 - 2, inner / 2 - 2]);
      for (const [x, z, w, d] of subs) {
        if (r.chance(0.08)) continue; // vacant lot
        const ruined = r.chance(T.ruin);
        const h = ruined ? r.range(5, 16) : r.range(tall * 0.45, tall * 1.25);
        addBuilding(x, z, w * r.range(0.82, 0.96), d * r.range(0.82, 0.96), h, ruined);
      }
    }

  // --- streets: lamps, wrecks, barriers, barrels
  const lampPole = new THREE.Color("#3a3d40");
  for (let a = 0; a <= GRID; a++) {
    const road = -HALF + a * CELL; // road centre line
    for (let t = -HALF + 12; t < HALF; t += 26) {
      for (const [x, z, rot] of [[road + ROAD / 2 - 1, t, Math.PI], [t, road + ROAD / 2 - 1, -Math.PI / 2]] as [number, number, number][]) {
        if (Math.abs(x) > HALF + 4 || Math.abs(z) > HALF + 4) continue;
        pGeos.push(coloredBox(0.25, 7, 0.25, x, 0, z, lampPole));
        const arm = new THREE.BoxGeometry(2.2, 0.18, 0.18);
        arm.translate(-1.1, 0, 0); arm.rotateY(rot); arm.translate(x, 7, z);
        pGeos.push(colorGeo(arm, lampPole));
        const head = new THREE.BoxGeometry(0.8, 0.15, 0.4);
        head.translate(-2.1, 0, 0); head.rotateY(rot); head.translate(x, 6.9, z);
        if (r.chance(0.75)) lampGeos.push(head); else pGeos.push(colorGeo(head, dark));
        col.addCentered(x, z, 0.3, 0.3, 7, 0, "pole");
      }
    }
    // clutter along this road
    for (let k = 0; k < 10; k++) {
      const along = r.range(-HALF + 8, HALF - 8);
      const across = road + r.range(-ROAD / 2 + 2, ROAD / 2 - 2);
      const vertical = r.chance(0.5);
      const x = vertical ? across : along, z = vertical ? along : across;
      if (Math.abs(x) > HALF || Math.abs(z) > HALF) continue;
      const roll = r.next();
      if (roll < 0.4) {
        // wrecked car
        const rot = (vertical ? 0 : Math.PI / 2) + r.range(-0.5, 0.5);
        const body = r.pick([rust, new THREE.Color("#3b4a52"), new THREE.Color("#5a3a33"), new THREE.Color("#55524a")]);
        pGeos.push(coloredBox(1.9, 0.9, 4.2, 0, 0.25, 0, body).rotateY(rot).translate(x, 0, z));
        pGeos.push(coloredBox(1.7, 0.7, 2.2, 0, 1.15, -0.2, body.clone().multiplyScalar(0.7)).rotateY(rot).translate(x, 0, z));
        const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
        col.addCentered(x, z, 1.9 * c + 4.2 * s, 1.9 * s + 4.2 * c, 1.85, 0, "car");
      } else if (roll < 0.7) {
        const rot = vertical ? Math.PI / 2 : 0;
        pGeos.push(coloredBox(3, 1.0, 0.7, x, 0, z, new THREE.Color("#8d8a84"), rot));
        col.addCentered(x, z, vertical ? 0.7 : 3, vertical ? 3 : 0.7, 1.0, 0, "barrier");
      } else {
        for (let b = 0; b < r.int(1, 3); b++) {
          const bx = x + r.range(-1.5, 1.5), bz = z + r.range(-1.5, 1.5);
          const toxic = r.chance(0.35);
          const g = new THREE.CylinderGeometry(0.4, 0.4, 1.1, 10).translate(bx, 0.55, bz);
          pGeos.push(colorGeo(g, toxic ? new THREE.Color("#4f6b2a") : rust));
          if (toxic) beaconGeos.push(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 10).translate(bx, 1.11, bz));
          col.addCentered(bx, bz, 0.8, 0.8, 1.1, 0, "barrel");
        }
      }
    }
  }

  // --- the Wall around the city
  const WALL_H = 26, wl = HALF + 10;
  for (const [x, z, w, d] of [[0, -wl, wl * 2 + 6, 3], [0, wl, wl * 2 + 6, 3], [-wl, 0, 3, wl * 2 + 6], [wl, 0, 3, wl * 2 + 6]]) {
    pGeos.push(coloredBox(w, WALL_H, d, x, 0, z, new THREE.Color("#3e4245")));
    col.addCentered(x, z, w, d, WALL_H, 0, "building");
  }
  for (let t = -wl; t <= wl; t += 30)
    for (const [x, z] of [[t, -wl], [t, wl], [-wl, t], [wl, t]])
      beaconGeos.push(new THREE.SphereGeometry(0.8, 6, 4).translate(x, WALL_H + 0.8, z));

  // --- merge into a handful of draw calls
  const buildings = new THREE.Mesh(mergeGeometries(bGeos), windows);
  buildings.castShadow = true; buildings.receiveShadow = true;
  const props = new THREE.Mesh(mergeGeometries(pGeos), propMat);
  props.castShadow = true; props.receiveShadow = true;
  const signs = new THREE.Mesh(mergeGeometries(nGeos), neon);
  const blink = new THREE.Mesh(mergeGeometries(beaconGeos.map(g => g.index ? g.toNonIndexed() : g).map(g => { g.deleteAttribute("uv"); g.deleteAttribute("normal"); return g; })), beacons);
  const lamps = new THREE.Mesh(mergeGeometries(lampGeos), streetLights);
  group.add(buildings, props, signs, blink, lamps);
  if (glowGeos.length) group.add(new THREE.Mesh(mergeGeometries(glowGeos), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  // the Drowned Blocks: a sheet of dark, reflective floodwater
  const water = new THREE.MeshPhongMaterial({ color: "#0c1c1f", specular: "#7a8c96", shininess: 70, transparent: true, opacity: 0.9 });
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const name = DISTRICTS[j][i];
    if (!THEMES[name].water) continue;
    const w = (HALF * 2) / 3, x0 = -HALF + i * w, z0 = -HALF + j * w;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, w), water);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(x0 + w / 2, 0.12, z0 + w / 2);
    sheet.receiveShadow = true;
    group.add(sheet);
  }

  // --- light
  const hemi = new THREE.HemisphereLight(0xc9a27a, 0x4a3f38, 1.1);
  group.add(new THREE.AmbientLight(0x8a7a70, 0.55));
  const sun = new THREE.DirectionalLight(0xffb27a, 2.2);
  sun.position.set(-60, 90, -40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  group.add(hemi, sun, sun.target);

  return { group, collision: col, plazas, minimap: drawMinimap(col, plazas), neon, beacons, windows, sun, hemi, streetLights, emitters, water };
}

function drawMinimap(col: Collision, plazas: Plaza[]) {
  const S = 512, k = S / (HALF * 2 + 40);
  const [c, g] = canvas(S, S);
  const toPx = (v: number) => (v + HALF + 20) * k;
  g.fillStyle = "#0d1013"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#24282c"; g.fillRect(toPx(-HALF), toPx(-HALF), HALF * 2 * k, HALF * 2 * k);
  for (const b of col.boxes) {
    if (b.tag !== "building") continue;
    g.fillStyle = b.maxY > 60 ? "#6a7076" : "#4a5056";
    g.fillRect(toPx(b.minX), toPx(b.minZ), (b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k);
  }
  for (const p of plazas) {
    if (p.kind !== "plaza") continue;
    g.fillStyle = "#30353a";
    g.fillRect(toPx(p.x - 18), toPx(p.z - 18), 36 * k, 36 * k);
  }
  return c;
}
