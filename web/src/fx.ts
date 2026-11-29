import * as THREE from "three";
import { Collision } from "./collision";
import type { DeathCause } from "./analytics";

// ------------------------------------------------------------------ particles

const MAX_P = 2500;

/** One draw call for every spark, ember, smoke puff and ash flake. */
export class Particles {
  points: THREE.Points;
  private pos = new Float32Array(MAX_P * 3);
  private vel = new Float32Array(MAX_P * 3);
  private col = new Float32Array(MAX_P * 4);
  private size = new Float32Array(MAX_P);
  private life = new Float32Array(MAX_P);
  private maxLife = new Float32Array(MAX_P);
  private drag = new Float32Array(MAX_P);
  private grav = new Float32Array(MAX_P);
  private baseSize = new Float32Array(MAX_P);
  private baseCol = new Float32Array(MAX_P * 4);
  private next = 0;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { scale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = min(size * scale / max(-mv.z, 0.5), 48.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec4 vC;
        void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d));
          if (a <= 0.01) discard; gl_FragColor = vec4(vC.rgb * vC.a * a, 1.0); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  setScale(viewportH: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = viewportH * 0.9;
  }

  emit(p: THREE.Vector3, v: THREE.Vector3, color: THREE.Color, alpha: number, size: number, life: number, drag = 1.5, grav = -9) {
    const i = this.next;
    this.next = (this.next + 1) % MAX_P;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.baseCol.set([color.r, color.g, color.b, alpha], i * 4);
    this.baseSize[i] = size;
    this.life[i] = this.maxLife[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
  }

  burst(p: THREE.Vector3, n: number, color: THREE.Color, speed: number, size: number, life: number, up = 0, grav = -9, alpha = 1) {
    const v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1 + up, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.7));
      this.emit(p, v, color, alpha, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), 2, grav);
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX_P; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.max(this.life[i] / this.maxLife[i], 0);
      const dr = Math.exp(-this.drag[i] * dt);
      const i3 = i * 3;
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr + this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.02) { this.pos[i3 + 1] = 0.02; this.vel[i3 + 1] *= -0.3; }
      const i4 = i * 4;
      this.col[i4] = this.baseCol[i4]; this.col[i4 + 1] = this.baseCol[i4 + 1]; this.col[i4 + 2] = this.baseCol[i4 + 2];
      this.col[i4 + 3] = this.baseCol[i4 + 3] * k;
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * k);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ flash lights

export class Flashes {
  private lights: THREE.PointLight[] = [];
  private i = 0;
  constructor(scene: THREE.Scene, n: number) {
    for (let k = 0; k < n; k++) {
      const l = new THREE.PointLight(0xffffff, 0, 14, 2);
      scene.add(l);
      this.lights.push(l);
    }
  }
  flash(p: THREE.Vector3, color: number, intensity: number, dist = 14) {
    if (!this.lights.length) return;
    const l = this.lights[this.i];
    this.i = (this.i + 1) % this.lights.length;
    l.position.copy(p); l.color.setHex(color); l.intensity = intensity; l.distance = dist;
  }
  update(dt: number) {
    for (const l of this.lights) l.intensity *= Math.exp(-dt * 18);
  }
}

// ------------------------------------------------------------------ projectiles

export interface Shot {
  pos: THREE.Vector3; vel: THREE.Vector3; life: number; damage: number;
  friendly: boolean; mesh: THREE.Mesh; alive: boolean;
  /** Who fired an enemy shot. Cleared when the shot is reused. */
  cause?: DeathCause;
}

export type HitTest = (from: THREE.Vector3, to: THREE.Vector3, friendly: boolean, shot: Shot) => boolean;

export class Projectiles {
  shots: Shot[] = [];
  private pool: Shot[] = [];
  private geoP = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6).rotateX(Math.PI / 2);
  private geoE = new THREE.SphereGeometry(0.22, 10, 8);
  private matP = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.85, 0.4).multiplyScalar(3), toneMapped: false });
  private matE = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.15, 0.25).multiplyScalar(3), toneMapped: false });
  private from = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private col: Collision, private parts: Particles) {}

  fire(p: THREE.Vector3, dir: THREE.Vector3, speed: number, damage: number, friendly: boolean, life = 1.6) {
    let s = this.pool.pop();
    if (!s) {
      s = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, damage: 0, friendly, mesh: new THREE.Mesh(), alive: true };
    }
    s.mesh.geometry = friendly ? this.geoP : this.geoE;
    s.mesh.material = friendly ? this.matP : this.matE;
    s.pos.copy(p); s.vel.copy(dir).normalize().multiplyScalar(speed);
    s.life = life; s.damage = damage; s.friendly = friendly; s.alive = true; s.cause = undefined;
    s.mesh.position.copy(p);
    s.mesh.lookAt(p.clone().add(s.vel));
    this.scene.add(s.mesh);
    this.shots.push(s);
    return s;
  }

  update(dt: number, hit: HitTest) {
    for (const s of this.shots) {
      if (!s.alive) continue;
      this.from.copy(s.pos);
      s.pos.addScaledVector(s.vel, dt);
      s.life -= dt;
      // world
      const t = this.col.raycast(this.from, s.pos);
      const end = t < 1 ? this.from.clone().lerp(s.pos, t) : s.pos;
      if (hit(this.from, end, s.friendly, s)) { s.alive = false; continue; }
      if (t < 1 || s.pos.y <= 0.02) {
        this.parts.burst(end, 8, s.friendly ? new THREE.Color(1, 0.7, 0.3) : new THREE.Color(1, 0.2, 0.3), 6, 0.25, 0.35, 0.5);
        s.alive = false; continue;
      }
      if (s.life <= 0) { s.alive = false; continue; }
      s.mesh.position.copy(s.pos);
      if (!s.friendly && Math.random() < 0.5) this.parts.emit(s.pos, new THREE.Vector3(), new THREE.Color(1, 0.2, 0.3), 0.6, 0.35, 0.25, 1, 0);
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (!s.alive) { this.scene.remove(s.mesh); this.shots.splice(i, 1); this.pool.push(s); }
    }
  }
}

// ------------------------------------------------------------------ ambient ash

export class Ash {
  points: THREE.Points;
  private n = 900;
  private pos: Float32Array;
  constructor(scene: THREE.Scene, count = 900) {
    this.n = count;
    this.pos = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i++) this.pos.set([(Math.random() - 0.5) * 60, Math.random() * 30, (Math.random() - 0.5) * 60], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.PointsMaterial({ color: 0xcfc2b0, size: 0.07, transparent: true, opacity: 0.55, depthWrite: false });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  update(dt: number, center: THREE.Vector3, t: number) {
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;
      this.pos[i3] += Math.sin(t * 0.3 + i) * 0.4 * dt + 0.6 * dt;
      this.pos[i3 + 1] -= (0.5 + (i % 7) * 0.08) * dt;
      this.pos[i3 + 2] += Math.cos(t * 0.27 + i * 1.3) * 0.4 * dt;
      // wrap around the camera
      for (const [a, c, r] of [[0, center.x, 30], [2, center.z, 30]] as [number, number, number][]) {
        const d = this.pos[i3 + a] - c;
        if (d > r) this.pos[i3 + a] -= r * 2; else if (d < -r) this.pos[i3 + a] += r * 2;
      }
      if (this.pos[i3 + 1] < 0) this.pos[i3 + 1] += 30;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
