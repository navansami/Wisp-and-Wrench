import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Collision } from "./collision";
import type { Plaza } from "./city";

// ------------------------------------------------------------------ sky

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      zenith: { value: new THREE.Color("#2a2420") },
      horizon: { value: new THREE.Color("#b0663a") },
      sunDir: { value: new THREE.Vector3(-0.5, 0.4, -0.3).normalize() },
      sunColor: { value: new THREE.Color("#ffb070") },
      time: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform vec3 zenith, horizon, sunDir, sunColor; uniform float time; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.1; a*=0.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 col = mix(horizon, zenith, pow(max(h, 0.0), 0.55));
        // smog bands
        vec2 uv = d.xz / max(d.y + 0.25, 0.05) * 0.6 + vec2(time * 0.004, 0.0);
        float smog = fbm(uv * 1.5);
        col = mix(col, horizon * 0.65, smoothstep(0.45, 0.85, smog) * 0.55 * smoothstep(-0.05, 0.5, d.y));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.12);
        col = mix(col, horizon, smoothstep(0.08, -0.12, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, mat };
}

// ------------------------------------------------------------------ relay towers

export interface Tower {
  plaza: Plaza;
  group: THREE.Group;
  lamp: THREE.MeshBasicMaterial;
  beam: THREE.Mesh;
  state: "dormant" | "uplinking" | "online";
  progress: number;
  waveT: number;
}

const steel = new THREE.MeshStandardMaterial({ color: "#3d4246", roughness: 0.6, metalness: 0.7 });

export function makeTower(p: Plaza, col: Collision): Tower {
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  const H = 34;
  const geos: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    const leg = new THREE.BoxGeometry(0.35, H, 0.35);
    // lean legs inward
    leg.translate(0, H / 2, 0);
    leg.rotateZ(-x * 0.022); leg.rotateX(z * 0.022);
    leg.translate(x, 0, z);
    geos.push(leg);
  }
  for (let y = 3; y < H; y += 3.2) {
    const w = 4 - (y / H) * 2.8;
    for (const [rx, rz, sx, sz] of [[0, w / 2, w, 0.15], [0, -w / 2, w, 0.15], [w / 2, 0, 0.15, w], [-w / 2, 0, 0.15, w]]) {
      geos.push(new THREE.BoxGeometry(sx || 0.15, 0.15, sz || 0.15).translate(rx, y, rz));
    }
  }
  geos.push(new THREE.CylinderGeometry(2.2, 2.2, 0.3, 16).rotateX(Math.PI / 2.6).translate(0, H - 4, 1.2)); // dish
  geos.push(new THREE.BoxGeometry(2.2, 1.3, 1.2).translate(0, 0.65, 3.6)); // console
  const mesh = new THREE.Mesh(mergeGeometries(geos.map(x => { x.deleteAttribute("uv"); return x; })), steel);
  mesh.castShadow = true;
  g.add(mesh);
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.12, 0.1).multiplyScalar(3), toneMapped: false });
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), lamp);
  light.position.y = H + 0.6;
  g.add(light);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.8), lamp);
  screen.position.set(0, 1.0, 4.21);
  g.add(screen);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.2, 2.5, 400, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.9, 1).multiplyScalar(1.5), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  beam.position.y = 200 + H;
  beam.visible = false;
  g.add(beam);
  col.addCentered(p.x, p.z, 4.6, 4.6, H, 0, "building");
  col.addCentered(p.x, p.z + 3.6, 2.2, 1.2, 1.3, 0, "clutter");
  return { plaza: p, group: g, lamp, beam, state: "dormant", progress: 0, waveT: 0 };
}

export function setTowerState(t: Tower, s: Tower["state"]) {
  t.state = s;
  if (s === "online") {
    t.lamp.color.setRGB(0.2, 0.95, 1).multiplyScalar(3);
    t.beam.visible = true;
  } else if (s === "uplinking") t.lamp.color.setRGB(1, 0.65, 0.15).multiplyScalar(3);
  else t.lamp.color.setRGB(1, 0.12, 0.1).multiplyScalar(3);
}

// ------------------------------------------------------------------ safehouses

export function makeSafehouse(p: Plaza, col: Collision) {
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  const cont = new THREE.MeshStandardMaterial({ color: "#2f5a46", roughness: 0.7, metalness: 0.4 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = cont) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y + h / 2, z);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    return b;
  };
  // container shelter, open towards +z
  box(7, 0.2, 3, 0, 2.6, -3);
  box(7, 2.6, 0.2, 0, 0, -4.4);
  box(0.2, 2.6, 3, -3.4, 0, -3);
  box(0.2, 2.6, 3, 3.4, 0, -3);
  col.addCentered(p.x, p.z - 4.4, 7, 0.4, 2.8, 0, "building");
  col.addCentered(p.x - 3.4, p.z - 3, 0.4, 3, 2.8, 0, "building");
  col.addCentered(p.x + 3.4, p.z - 3, 0.4, 3, 2.8, 0, "building");
  const bench = box(2.2, 0.9, 1, -1.5, 0, -3.6, new THREE.MeshStandardMaterial({ color: "#6b5a46", roughness: 0.8 }));
  void bench;
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1, 0.5).multiplyScalar(2.5), toneMapped: false });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.3), glow);
  lamp.position.set(0, 2.5, -2.6);
  g.add(lamp);
  const charger = box(0.6, 1.6, 0.6, 1.8, 0, -3.8, steel);
  void charger;
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.06, 6, 16), glow);
  coil.position.set(1.8, 1.8, -3.8);
  g.add(coil);
  // soft green column so it's findable at night
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 70, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1, 0.45), transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.position.set(0, 38, -3);
  g.add(beam);
  const pl = new THREE.PointLight(0x4dff88, 2.5, 10, 2);
  pl.position.set(0, 2.2, -1.5);
  g.add(pl);
  return { plaza: p, group: g, coil, beam };
}

// ------------------------------------------------------------------ loot

export type LootKind = "scrap" | "battery" | "repair";

const lootGeo: Record<LootKind, THREE.BufferGeometry> = {
  scrap: new THREE.TorusGeometry(0.14, 0.06, 5, 6),
  battery: new THREE.CapsuleGeometry(0.11, 0.26, 4, 8),
  repair: new THREE.BoxGeometry(0.3, 0.3, 0.3),
};
const lootMat: Record<LootKind, THREE.MeshBasicMaterial> = {
  scrap: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.6, 0.25).multiplyScalar(1.6), toneMapped: false }),
  battery: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.2).multiplyScalar(2.2), toneMapped: false }),
  repair: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1, 0.9).multiplyScalar(2), toneMapped: false }),
};

export interface Loot { kind: LootKind; mesh: THREE.Mesh; vel: THREE.Vector3; t: number; amount: number; alive: boolean }

export function makeLoot(kind: LootKind, at: THREE.Vector3, amount: number, burst = true): Loot {
  const mesh = new THREE.Mesh(lootGeo[kind], lootMat[kind]);
  mesh.position.copy(at);
  const vel = burst ? new THREE.Vector3((Math.random() - 0.5) * 5, 4 + Math.random() * 3, (Math.random() - 0.5) * 5) : new THREE.Vector3();
  return { kind, mesh, vel, t: Math.random() * 10, amount, alive: true };
}

/** A supply cache: a crate with a blinking light that spills loot when broken open. */
export interface Cache { pos: THREE.Vector3; mesh: THREE.Group; hp: number; open: boolean; respawn: number }

export function makeCache(at: THREE.Vector3): Cache {
  const g = new THREE.Group();
  g.position.copy(at);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: "#4a4d3a", roughness: 0.7, metalness: 0.4 }));
  crate.position.y = 0.4;
  crate.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.82), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.7, 0.1).multiplyScalar(2), toneMapped: false }));
  stripe.position.y = 0.55;
  g.add(crate, stripe);
  return { pos: at.clone(), mesh: g, hp: 20, open: false, respawn: 0 };
}
