import * as THREE from "three";
import { Animator, attachToBone, cloneStatic, makeRobot, type Models } from "./models";
import type { Collision } from "./collision";
import type { Particles, Projectiles, Flashes } from "./fx";
import type { Player } from "./player";
import { audio } from "./audio";
import { damp, dampAngle, flatDist } from "./util";
import { W10_PACK_M } from "./tuning";
import type { DeathCause } from "./analytics";

export type EnemyKind = "rogue" | "drone" | "enforcer" | "seeker";

const STATS: Record<EnemyKind, { hp: number; speed: number; radius: number; height: number; scrap: number; sight: number }> = {
  rogue: { hp: 55, speed: 5.6, radius: 0.45, height: 1.75, scrap: 3, sight: 38 },
  drone: { hp: 30, speed: 7, radius: 0.7, height: 0.8, scrap: 2, sight: 44 },
  enforcer: { hp: 340, speed: 2.7, radius: 1.0, height: 3.1, scrap: 14, sight: 40 },
  seeker: { hp: 16, speed: 9.5, radius: 0.4, height: 0.7, scrap: 1, sight: 34 },
};

export interface World {
  col: Collision;
  parts: Particles;
  shots: Projectiles;
  flashes: Flashes;
  player: Player;
  dropLoot(at: THREE.Vector3, scrap: number, battery: boolean): void;
  onKill(e: Enemy): void;
  cameraShake(a: number): void;
  explode(at: THREE.Vector3, radius: number, playerDmg: number, enemyDmg: number, cause?: DeathCause): void;
}

const seekerShell = new THREE.MeshStandardMaterial({ color: "#26282c", roughness: 0.35, metalness: 0.8, emissive: new THREE.Color("#ff2030"), emissiveIntensity: 0 });
const seekerGeo = new THREE.IcosahedronGeometry(0.34, 1);
const spikeGeo = new THREE.ConeGeometry(0.07, 0.28, 5);

export class Enemy {
  root = new THREE.Group();
  body: THREE.Object3D;
  anim?: Animator;
  mixer?: THREE.AnimationMixer;
  hp: number;
  maxHp: number;
  alive = true;
  alert = false;
  vel = new THREE.Vector3();
  facing = Math.random() * Math.PI * 2;
  cd = 1 + Math.random();
  dead = 0;            // seconds since death
  flash = 0;
  wander = new THREE.Vector3();
  orbit = Math.random() < 0.5 ? 1 : -1;
  burst = 0;
  attackT = -1;
  hover = 3.5 + Math.random() * 2;
  armed = -1;
  elite = false;
  lastSrc: "shot" | "punch" | "blast" = "shot";
  private baseEmissive: THREE.Color[] = [];
  private core?: THREE.MeshBasicMaterial;
  spawnFade = 0;
  removed = false;
  private visorMats: THREE.MeshStandardMaterial[] = [];
  private t = Math.random() * 10;

  constructor(public kind: EnemyKind, models: Models, scene: THREE.Scene, at: THREE.Vector3) {
    const s = STATS[kind];
    this.hp = this.maxHp = s.hp;
    if (kind === "seeker") {
      this.body = new THREE.Group();
      const shell = new THREE.Mesh(seekerGeo, seekerShell.clone());
      shell.castShadow = true;
      this.visorMats.push(shell.material as THREE.MeshStandardMaterial);
      this.body.add(shell);
      for (let k = 0; k < 8; k++) {
        const s = new THREE.Mesh(spikeGeo, shell.material);
        const d = new THREE.Vector3(Math.sin(k * 2.4) * Math.cos(k), Math.cos(k * 2.4), Math.sin(k * 1.7)).normalize();
        s.position.copy(d).multiplyScalar(0.36);
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        this.body.add(s);
      }
      this.core = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.1, 0.1).multiplyScalar(3), toneMapped: false });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), this.core);
      core.position.z = 0.25;
      this.body.add(core);
      this.body.position.y = 0.38;
    } else if (kind === "drone") {
      this.body = cloneStatic(models.drone, 1.3);
      this.body.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.color.multiplyScalar(0.55);
          mat.emissive = new THREE.Color("#ff2030"); mat.emissiveIntensity = 0.25;
          m.material = mat;
          this.visorMats.push(mat);
        }
      });
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.1, 0.15).multiplyScalar(4), toneMapped: false }));
      eye.position.set(0, 0.25, 0.32);
      this.body.add(eye);
      at.y = this.hover;
    } else {
      const r = makeRobot(models, kind === "rogue" ? "rogue" : "enforcer", s.height);
      this.body = r.root;
      this.mixer = r.mixer;
      this.anim = new Animator(r.actions);
      this.anim.play("Idle", 0);
      this.mixer.setTime(Math.random() * 3);
      if (kind === "enforcer") {
        const hand = this.body.getObjectByName("Palm2.R");
        const gun = cloneStatic(models.heavyBlaster, 1.1);
        gun.rotation.y = Math.PI;
        if (hand) attachToBone(hand, gun, new THREE.Vector3(0, 0.1, 0.05));
      }
      this.body.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) this.visorMats.push(m.material as THREE.MeshStandardMaterial);
      });
    }
    this.root.add(this.body);
    this.root.position.copy(at);
    this.root.scale.setScalar(0.01);
    scene.add(this.root);
  }

  get pos() { return this.root.position; }
  get stats() { return STATS[this.kind]; }

  /** Center of mass for aiming / hit tests. */
  center(out = new THREE.Vector3()) {
    if (this.kind === "seeker") return out.copy(this.pos).setY(this.pos.y + 0.38);
    return out.copy(this.pos).setY(this.kind === "drone" ? this.pos.y + 0.2 : this.pos.y + this.stats.height * 0.55);
  }

  /** Gold elites: tougher, bigger, richer. */
  setElite(on: boolean) {
    if (!this.baseEmissive.length) this.baseEmissive = this.visorMats.map(m => m.emissive ? m.emissive.clone() : new THREE.Color());
    this.elite = on;
    this.maxHp = STATS[this.kind].hp * (on ? 2.6 : 1);
    this.hp = this.maxHp;
    this.visorMats.forEach((m, i) => { if (m.emissive) m.emissive.copy(on ? new THREE.Color("#ffb020") : this.baseEmissive[i]); });
  }

  hit(dmg: number, from: THREE.Vector3, w: World, src: "shot" | "punch" | "blast" = "shot") {
    if (!this.alive) return;
    this.lastSrc = src;
    this.hp -= dmg;
    this.alert = true;
    this.flash = 0.08;
    const push = this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(this.kind === "enforcer" ? 0.6 : 3);
    this.vel.add(push);
    if (this.hp <= 0) this.die(w);
  }

  private die(w: World) {
    this.alive = false;
    this.dead = 0;
    const c = this.center();
    if (this.kind === "seeker") {
      this.removed = true;
      w.dropLoot(c, this.stats.scrap * (this.elite ? 4 : 1), Math.random() < 0.15);
      w.onKill(this);
      w.explode(c, 4.5, 30, 60, "seeker");   // chain reactions welcome
      return;
    }
    const big = this.kind === "enforcer";
    w.parts.burst(c, big ? 70 : 30, new THREE.Color(1, 0.55, 0.15), big ? 14 : 9, 0.35, 0.9, 0.6);
    w.parts.burst(c, big ? 30 : 12, new THREE.Color(0.35, 0.3, 0.28), 4, 1.4, 1.6, 0.8, 1.5, 0.35);
    w.flashes.flash(c, 0xff8a3c, big ? 14 : 6, big ? 16 : 10);
    audio.play("explode", 0, flatDist(this.pos, w.player.pos));
    w.cameraShake(big ? 0.6 : 0.2);
    if (this.anim) this.anim.play("Death", 0.1, true, 1.3);
    w.dropLoot(c, this.stats.scrap * (this.elite ? 4 : 1), Math.random() < (big || this.elite ? 1 : 0.3));
    w.onKill(this);
  }

  update(dt: number, w: World, others: Enemy[]) {
    this.t += dt;
    this.mixer?.update(dt);
    this.spawnFade = Math.min(1, this.spawnFade + dt * 2);
    this.root.scale.setScalar(this.spawnFade);
    // hit flash on visor/emissive
    this.flash -= dt;
    const idle = this.elite ? 0.55 + Math.sin(this.t * 6) * 0.2 : this.kind === "drone" ? 0.25 : 0;
    for (const m of this.visorMats) if (m.emissive) m.emissiveIntensity = this.flash > 0 ? 2.5 : idle;
    if (this.elite) this.root.scale.multiplyScalar(1.18);

    if (!this.alive) {
      this.dead += dt;
      if (this.kind === "drone") {
        this.vel.y -= 20 * dt;
        this.pos.addScaledVector(this.vel, dt);
        this.body.rotation.x += dt * 6;
        if (this.pos.y < 0.3) this.pos.y = 0.3;
      } else if (this.dead > 1.4) this.pos.y -= dt * 0.8;
      if (this.dead > 2.6) this.removed = true;
      return;
    }

    const p = w.player;
    const toP = p.pos.clone().sub(this.pos);
    const dist = flatDist(p.pos, this.pos);
    const eye = this.center();
    const pc = p.pos.clone().setY(p.pos.y + 1.1);
    if (!this.alert && dist < this.stats.sight && p.alive && !p.safe) {
      if (Math.floor(this.t * 4) !== Math.floor((this.t - dt) * 4) && w.col.lineOfSight(eye, pc)) this.alert = true;
    }
    if (p.safe && dist > 18) this.alert = false;
    this.cd -= dt;

    const desired = new THREE.Vector3();
    let face = this.facing;

    if (this.kind === "seeker") {
      if (this.alert && p.alive) {
        desired.copy(toP).setY(0);
        if (desired.lengthSq() > 0.01) desired.normalize().multiplyScalar(this.armed >= 0 ? 2 : this.stats.speed);
        face = Math.atan2(toP.x, toP.z);
        if (dist < 2.3 && this.armed < 0) { this.armed = 0.55; audio.play("alarm"); }
      } else this.wanderGoal(desired, 1.5);
      if (this.armed >= 0) {
        this.armed -= dt;
        if (this.armed < 0) { this.hp = 0; this.die(w); return; }
      }
      const blink = this.armed >= 0 ? 30 : this.alert ? 10 : 3;
      if (this.core) this.core.color.setRGB(1, 0.1, 0.1).multiplyScalar(Math.sin(this.t * blink) > 0 ? 4 : 0.6);
      this.vel.x = damp(this.vel.x, desired.x, 6, dt);
      this.vel.z = damp(this.vel.z, desired.z, 6, dt);
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      this.pos.y = w.col.resolve(this.pos, 0.4, 0.7, 0.4);
      this.body.rotation.x += Math.hypot(this.vel.x, this.vel.z) * dt * 2.5;
      this.root.rotation.y = Math.atan2(this.vel.x, this.vel.z);
      return;
    } else if (this.kind === "drone") {
      if (this.alert && p.alive) {
        // orbit the player at range and strafe
        const ang = Math.atan2(this.pos.x - p.pos.x, this.pos.z - p.pos.z) + this.orbit * 0.6 * dt * 2;
        const R = 11;
        const goal = new THREE.Vector3(p.pos.x + Math.sin(ang) * R, 0, p.pos.z + Math.cos(ang) * R);
        desired.copy(goal.sub(this.pos)).setY(0);
        if (desired.length() > 1) desired.normalize().multiplyScalar(this.stats.speed);
        face = Math.atan2(toP.x, toP.z);
        if (Math.random() < dt * 0.3) this.orbit *= -1;
        if (this.cd <= 0 && dist < 32 && w.col.lineOfSight(eye, pc)) {
          this.cd = 1.5 + Math.random() * 0.8;
          const lead = p.vel.clone().multiplyScalar(dist / 24 * 0.5);
          const dir = pc.clone().add(lead).sub(eye).normalize();
          w.shots.fire(eye.clone().addScaledVector(dir, 0.6), dir, 24, 7, false, 2.5).cause = "drone";
          audio.play("enemyShot", 0, dist);
        }
      } else {
        this.wanderGoal(desired, 2.5);
        face = Math.atan2(desired.x, desired.z);
      }
      this.vel.x = damp(this.vel.x, desired.x, 3, dt);
      this.vel.z = damp(this.vel.z, desired.z, 3, dt);
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      const tmp = this.pos.clone().setY(0);
      w.col.resolve(tmp, 0.8, 30, 0);
      this.pos.x = tmp.x; this.pos.z = tmp.z;
      this.pos.y = damp(this.pos.y, this.hover + Math.sin(this.t * 2) * 0.4, 2, dt);
      this.body.rotation.z = -this.vel.x * 0.03;
    } else {
      const enforcer = this.kind === "enforcer";
      const reach = enforcer ? 3.2 : 1.7;
      if (this.alert && p.alive) {
        face = Math.atan2(toP.x, toP.z);
        if (enforcer && dist > 6) {
          // keep mid range, fire bursts
          if (dist > 14) desired.copy(toP).setY(0).normalize().multiplyScalar(this.stats.speed);
          if (this.cd <= 0 && dist < 30 && w.col.lineOfSight(eye, pc)) { this.cd = 2.8; this.burst = 4; }
        } else if (dist > reach) {
          desired.copy(toP).setY(0).normalize().multiplyScalar(this.stats.speed);
        } else if (this.cd <= 0 && this.attackT < 0) {
          this.cd = enforcer ? 2.2 : 1.15;
          this.attackT = enforcer ? 0.45 : 0.3;
          this.anim?.play("Punch", 0.08, true, enforcer ? 0.9 : 1.4);
        }
      } else {
        this.wanderGoal(desired, 1.6);
        if (desired.lengthSq() > 0.1) face = Math.atan2(desired.x, desired.z);
      }
      if (this.burst > 0 && this.cd < 2.8 - (4 - this.burst) * 0.18) {
        this.burst--;
        const muzzle = this.pos.clone().setY(this.pos.y + 2.1).addScaledVector(new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing)), 1.2);
        const dir = pc.clone().sub(muzzle).normalize();
        dir.x += (Math.random() - 0.5) * 0.08; dir.z += (Math.random() - 0.5) * 0.08;
        w.shots.fire(muzzle, dir, 26, 11, false, 2).cause = "enforcer";
        w.flashes.flash(muzzle, 0xff4020, 1.5, 6);
        audio.play("enemyShot", 0, dist);
      }
      if (this.attackT >= 0) {
        this.attackT -= dt;
        if (this.attackT < 0 && dist < reach + 0.8 && p.alive) {
          let cause: DeathCause = enforcer ? "enforcer" : "rogue";
          if (!enforcer) {
            for (const o of others) {
              if (o !== this && o.alive && o.kind === "rogue" && flatDist(o.pos, p.pos) < W10_PACK_M) { cause = "pack"; break; }
            }
          }
          p.hurt(enforcer ? 26 : 11, cause);
          p.vel.add(toP.clone().setY(0).normalize().multiplyScalar(enforcer ? 12 : 5));
          if (enforcer) {
            w.parts.burst(this.pos.clone().setY(0.2), 30, new THREE.Color(0.5, 0.45, 0.4), 8, 1, 0.8, 0.2, -2, 0.4);
            w.cameraShake(0.5);
          }
          audio.play("punch");
        }
      }
      // separation from other enemies
      for (const o of others) {
        if (o === this || !o.alive || o.kind === "drone") continue;
        const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
        const min = this.stats.radius + o.stats.radius + 0.3;
        if (d2 < min * min && d2 > 1e-4) { const d = Math.sqrt(d2); desired.x += (dx / d) * 3; desired.z += (dz / d) * 3; }
      }
      const a = this.attackT >= 0 ? 0 : 1;
      this.vel.x = damp(this.vel.x, desired.x * a, 8, dt);
      this.vel.z = damp(this.vel.z, desired.z * a, 8, dt);
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      this.pos.y = w.col.resolve(this.pos, this.stats.radius, this.stats.height, 0.55);
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (this.attackT < 0 && (this.anim?.current !== "Punch" || this.cd < (enforcer ? 1.5 : 0.6))) {
        if (hs > 3.5) this.anim?.play("Running", 0.2, false, hs / 6);
        else if (hs > 0.4) this.anim?.play("Walking", 0.2, false, enforcer ? 0.7 : 1);
        else this.anim?.play("Idle", 0.3);
      }
    }
    this.facing = dampAngle(this.facing, face, 8, dt);
    this.body.rotation.y = this.facing;
  }

  private wanderGoal(out: THREE.Vector3, speed: number) {
    if (this.wander.lengthSq() === 0 || Math.random() < 0.004) {
      const a = Math.random() * Math.PI * 2;
      this.wander.set(Math.sin(a), 0, Math.cos(a));
      if (Math.random() < 0.4) this.wander.multiplyScalar(0.0001);
    }
    out.copy(this.wander).multiplyScalar(speed);
  }

  /** Bring a pooled enemy back to life at a new spot (no re-cloning, no new GPU resources). */
  reset(at: THREE.Vector3, scene: THREE.Scene) {
    this.setElite(false);
    this.alive = true; this.alert = false; this.removed = false;
    this.vel.set(0, 0, 0); this.cd = 1 + Math.random(); this.dead = 0; this.flash = 0;
    this.wander.set(0, 0, 0); this.burst = 0; this.attackT = -1; this.armed = -1; this.spawnFade = 0;
    this.root.position.copy(at);
    this.root.rotation.set(0, 0, 0);
    if (this.kind === "drone") { this.root.position.y = this.hover; this.body.rotation.set(0, 0, 0); }
    if (this.kind === "seeker") this.body.rotation.x = 0;
    if (this.anim) {
      this.anim.actions.forEach(a => a.stop());
      this.anim.current = "";
      this.anim.play("Idle", 0);
    }
    this.root.scale.setScalar(0.01);
    scene.add(this.root);
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.root);
  }
}
