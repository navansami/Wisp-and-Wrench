/**
 * Collectible points: glowing shard trails that keep appearing on the streets around you,
 * shards that burst out of destroyed enemies, and 27 hidden Prime Cores (3 per district).
 */
import * as THREE from "three";
import { CELL, DISTRICTS, GRID, HALF, ROAD } from "./city";
import type { Collision } from "./collision";

const CAP = 320;
const CYAN = new THREE.Color(0.35, 1.9, 2.4);
const GOLD = new THREE.Color(3.2, 2.0, 0.35);

interface Shard {
  pos: THREE.Vector3; vel: THREE.Vector3;
  alive: boolean; free: boolean; prime: boolean;
  trail: Trail | null; t: number; phase: number;
}
interface Trail { cx: number; cz: number; left: number; total: number }

export interface Pick { at: THREE.Vector3; prime: boolean; free: boolean; trailDone: boolean; trailSize: number }

export interface Core { id: string; district: string; pos: THREE.Vector3; group: THREE.Group; taken: boolean }

export class Shards {
  mesh: THREE.InstancedMesh;
  private list: Shard[] = [];
  trails: Trail[] = [];
  private spawnT = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private e = new THREE.Euler();
  private tmp = new THREE.Vector3();
  cores: Core[] = [];

  constructor(private scene: THREE.Scene, private col: Collision, taken: string[]) {
    const geo = new THREE.OctahedronGeometry(0.26, 0);
    geo.scale(1, 1.45, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < CAP; i++) {
      this.list.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), alive: false, free: false, prime: false, trail: null, t: 0, phase: Math.random() * 6 });
      this.mesh.setColorAt(i, CYAN);
      this.m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    scene.add(this.mesh);
    this.placeCores(taken);
  }

  get trailCount() { return this.trails.length; }

  private take(): { s: Shard; i: number } | null {
    for (let i = 0; i < CAP; i++) if (!this.list[i].alive) return { s: this.list[i], i };
    return null;
  }

  private add(x: number, y: number, z: number, prime: boolean, trail: Trail | null, free = false) {
    const r = this.take();
    if (!r) return null;
    const s = r.s;
    s.pos.set(x, y, z); s.vel.set(0, 0, 0);
    s.alive = true; s.free = free; s.prime = prime; s.trail = trail; s.t = 0;
    this.mesh.setColorAt(r.i, prime ? GOLD : CYAN);
    this.mesh.instanceColor!.needsUpdate = true;
    return s;
  }

  /** Shards that fly out of a destroyed enemy and home in on you. */
  burst(at: THREE.Vector3, n: number, prime = false) {
    for (let k = 0; k < n; k++) {
      const s = this.add(at.x, at.y + 0.4, at.z, prime && k === 0, null, true);
      if (!s) return;
      const a = Math.random() * Math.PI * 2, sp = 2.5 + Math.random() * 3;
      s.vel.set(Math.cos(a) * sp, 5 + Math.random() * 3, Math.sin(a) * sp);
    }
  }

  private free(x: number, z: number) {
    const p = this.tmp.set(x, 0, z), t = p.clone();
    this.col.resolve(t, 0.35, 2.2, 0.6);
    return t.distanceTo(p) < 0.05;
  }

  /** Lay a new trail on a street 25-80 m away. */
  private spawnTrail(px: number, pz: number, safe: { x: number; z: number }[]) {
    for (let tries = 0; tries < 10; tries++) {
      const a = Math.random() * Math.PI * 2, d = 25 + Math.random() * 55;
      let x = px + Math.sin(a) * d, z = pz + Math.cos(a) * d;
      const alongZ = Math.random() < 0.5; // trail runs along a north-south street
      const k = ((alongZ ? x : z) + HALF) / CELL;
      const line = -HALF + Math.min(GRID - 1, Math.max(1, Math.round(k))) * CELL;
      const lateral = (Math.random() - 0.5) * (ROAD - 5);
      if (alongZ) x = line + lateral; else z = line + lateral;
      if (Math.abs(x) > HALF - 20 || Math.abs(z) > HALF - 20) continue;
      if (this.trails.some(t => Math.hypot(t.cx - x, t.cz - z) < 22)) continue;
      if (safe.some(s => Math.hypot(s.x - x, s.z - z) < 12)) continue;
      const shape = Math.random();
      const pts: [number, number, number][] = [];
      if (shape < 0.18) {
        // ring around an intersection-ish point
        const n = 12, r = 4.2;
        for (let i = 0; i < n; i++) { const b = (i / n) * Math.PI * 2; pts.push([x + Math.cos(b) * r, 1.1, z + Math.sin(b) * r]); }
      } else {
        const n = 9 + Math.floor(Math.random() * 6), gap = 2.3, dir = Math.random() < 0.5 ? 1 : -1;
        const snake = shape < 0.5, arc = shape > 0.8;
        for (let i = 0; i < n; i++) {
          const u = (i - n / 2) * gap * dir;
          const side = snake ? Math.sin(i * 0.7) * 2.2 : 0;
          const mid = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
          const y = arc ? 1.1 + (1 - mid * mid) * 1.9 : 1.1;
          pts.push(alongZ ? [x + side, y, z + u] : [x + u, y, z + side]);
        }
      }
      const ok = pts.filter(([sx, , sz]) => Math.abs(sx) < HALF - 4 && Math.abs(sz) < HALF - 4 && this.free(sx, sz));
      if (ok.length < 6) continue;
      const trail: Trail = { cx: x, cz: z, left: 0, total: 0 };
      const prime = Math.random() < 0.14;
      ok.forEach(([sx, sy, sz], i) => {
        if (this.add(sx, sy, sz, prime && i === ok.length - 1, trail)) { trail.left++; trail.total++; }
      });
      if (trail.total) this.trails.push(trail);
      return;
    }
  }

  private kill(i: number) {
    const s = this.list[i];
    s.alive = false;
    this.m.makeScale(0, 0, 0);
    this.mesh.setMatrixAt(i, this.m);
  }

  clear() {
    for (let i = 0; i < CAP; i++) if (this.list[i].alive) this.kill(i);
    this.trails = [];
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Animate, magnetise and collect. `onPick` is called once per shard collected.
   * `magnet` scales the pull radius.
   */
  update(dt: number, time: number, player: THREE.Vector3, alive: boolean, magnet: number, active: boolean,
    safe: { x: number; z: number }[], want: number, onPick: (p: Pick) => void) {
    // keep the streets stocked
    if (active) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = 0.8;
        for (const t of this.trails) if (Math.hypot(t.cx - player.x, t.cz - player.z) > 125) t.left = -1;
        if (this.trails.some(t => t.left === -1)) {
          for (let i = 0; i < CAP; i++) { const s = this.list[i]; if (s.alive && s.trail && s.trail.left === -1) this.kill(i); }
          this.trails = this.trails.filter(t => t.left !== -1);
        }
        for (let k = 0; k < 3 && this.trails.length < want; k++) this.spawnTrail(player.x, player.z, safe);
      }
    }
    const px = player.x, py = player.y + 0.9, pz = player.z;
    const pull = 2.6 * magnet, pull2 = pull * pull;
    for (let i = 0; i < CAP; i++) {
      const s = this.list[i];
      if (!s.alive) continue;
      s.t += dt;
      const dx = px - s.pos.x, dy = py - s.pos.y, dz = pz - s.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (s.free) {
        const homing = s.t > 0.45 && alive && d2 < (pull2 * 9);
        if (homing) {
          const d = Math.sqrt(d2) || 1, sp = 16 + s.t * 6;
          s.vel.lerp(this.tmp.set(dx / d * sp, dy / d * sp, dz / d * sp), 1 - Math.exp(-9 * dt));
        } else {
          s.vel.y -= 16 * dt;
          s.vel.x *= Math.exp(-1.5 * dt); s.vel.z *= Math.exp(-1.5 * dt);
        }
        s.pos.addScaledVector(s.vel, dt);
        if (s.pos.y < 0.5) { s.pos.y = 0.5; s.vel.y = Math.abs(s.vel.y) * 0.45; }
        if (s.t > 25) { this.kill(i); continue; }
      } else if (alive && d2 < pull2) {
        const d = Math.sqrt(d2) || 1, k = Math.min(1, dt * (10 + (pull - d) * 6));
        s.pos.x += dx * k; s.pos.y += dy * k; s.pos.z += dz * k;
      }
      if (alive && d2 < 1.25 * 1.25 && (!s.free || s.t > 0.3)) {
        const at = s.pos.clone();
        const tr = s.trail;
        this.kill(i);
        let trailDone = false, size = 0;
        if (tr) {
          tr.left--;
          if (tr.left <= 0) { trailDone = true; size = tr.total; this.trails = this.trails.filter(t => t !== tr); }
        }
        onPick({ at, prime: s.prime, free: s.free, trailDone, trailSize: size });
        continue;
      }
      // spin + bob
      const bob = s.free ? 0 : Math.sin(time * 2.4 + s.phase + s.pos.x * 0.3) * 0.12;
      const blink = s.free && s.t > 20 && Math.sin(s.t * 20) > 0 ? 0 : 1;
      const sc = (s.prime ? 1.9 : 1) * blink * Math.min(1, s.t * 4 + (s.free ? 0.6 : 0));
      this.e.set(0, time * 2.6 + s.phase, 0);
      this.q.setFromEuler(this.e);
      this.s.setScalar(sc);
      this.m.compose(this.tmp.set(s.pos.x, s.pos.y + bob, s.pos.z), this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    // prime cores spin
    for (const c of this.cores) {
      if (c.taken) continue;
      const g = c.group;
      if (Math.abs(g.position.x - px) + Math.abs(g.position.z - pz) > 160) { g.visible = false; continue; }
      g.visible = true;
      g.children[0].rotation.y = time * 1.4;
      g.children[0].position.y = 1.6 + Math.sin(time * 2) * 0.15;
      g.children[1].rotation.z = time * 0.8;
      // beam fades as you get close so it doesn't blind you
      const bd = Math.hypot(g.position.x - px, g.position.z - pz);
      ((g.children[2] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0, (bd - 8) / 30)) * 0.22;
    }
  }

  /** Returns the core picked up this frame, if any. */
  checkCores(player: THREE.Vector3): Core | null {
    for (const c of this.cores) {
      if (c.taken) continue;
      if (Math.hypot(c.pos.x - player.x, c.pos.z - player.z) < 1.8) {
        c.taken = true;
        c.group.visible = false;
        this.scene.remove(c.group);
        return c;
      }
    }
    return null;
  }

  private placeCores(taken: string[]) {
    let seed = 4242;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const coreMat = new THREE.MeshBasicMaterial({ color: GOLD, toneMapped: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.0, 0.2), toneMapped: false, side: THREE.DoubleSide });
    const coreGeo = new THREE.IcosahedronGeometry(0.55, 0);
    const ringGeo = new THREE.TorusGeometry(0.95, 0.05, 6, 32);
    const beamGeo = new THREE.CylinderGeometry(0.5, 0.5, 60, 10, 1, true);
    beamGeo.translate(0, 30, 0);
    for (let dj = 0; dj < 3; dj++) for (let di = 0; di < 3; di++) {
      const name = DISTRICTS[dj][di];
      // cells inside this district (3x3 cells), pick 3 distinct ones
      const cells: [number, number][] = [];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cells.push([di * 3 + a, dj * 3 + b]);
      cells.sort(() => rnd() - 0.5);
      let placed = 0;
      for (const [i, j] of cells) {
        if (placed >= 3) break;
        const cx = (i - (GRID - 1) / 2) * CELL, cz = (j - (GRID - 1) / 2) * CELL;
        let pos: THREE.Vector3 | null = null;
        for (let t = 0; t < 12 && !pos; t++) {
          // sidewalk or alley spots along the block edge
          const side = Math.floor(rnd() * 4), off = (rnd() - 0.5) * 34, edge = CELL / 2 - ROAD / 2 - 1.6;
          const x = cx + (side === 0 ? edge : side === 1 ? -edge : off), z = cz + (side === 2 ? edge : side === 3 ? -edge : off);
          const p = new THREE.Vector3(x, 0, z), q = p.clone();
          this.col.resolve(q, 1.0, 2.5, 0.3);
          if (q.distanceTo(p) < 0.05) pos = p;
        }
        if (!pos) continue;
        const id = `${name}#${placed}`;
        placed++;
        const g = new THREE.Group();
        g.position.copy(pos);
        const core = new THREE.Mesh(coreGeo, coreMat);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 1.6; ring.rotation.x = Math.PI / 2.4;
        const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.2), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        g.add(core, ring, beam);
        const c: Core = { id, district: name, pos, group: g, taken: taken.includes(id) };
        if (!c.taken) this.scene.add(g);
        this.cores.push(c);
      }
    }
  }
}
