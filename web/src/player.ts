import * as THREE from "three";
import { Animator, attachToBone, cloneStatic, makeRobot, type Models } from "./models";
import type { Input } from "./input";
import type { Collision } from "./collision";
import { audio } from "./audio";
import { clamp, damp, dampAngle } from "./util";
import { baseMods, type Mods } from "./progression";
import type { DeathCause } from "./analytics";

export interface Upgrades { damage: number; rate: number; armor: number; battery: number }

export type WeaponId = "blaster" | "scatter" | "repeater";
export interface WeaponDef {
  id: WeaponId; name: string; interval: number; damage: number; pellets: number; spread: number;
  speed: number; life: number; battery: number; size: number; model: "blaster" | "heavyBlaster"; tint?: string; cost: number; desc: string;
}
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  blaster: { id: "blaster", name: "Arc Blaster", interval: 0.16, damage: 14, pellets: 1, spread: 0.02, speed: 95, life: 0.6, battery: 0.45, size: 0.5, model: "blaster", cost: 0, desc: "Reliable, accurate, auto-aims." },
  scatter: { id: "scatter", name: "Scatter Cannon", interval: 0.62, damage: 9, pellets: 7, spread: 0.13, speed: 70, life: 0.33, battery: 1.6, size: 0.62, model: "blaster", tint: "#ff6a3a", cost: 60, desc: "Seven-shot burst. Devastating up close." },
  repeater: { id: "repeater", name: "Repeater", interval: 0.075, damage: 8, pellets: 1, spread: 0.05, speed: 110, life: 0.55, battery: 0.28, size: 0.7, model: "heavyBlaster", cost: 90, desc: "Hose the street. Melts drones." },
};

export interface PlayerHooks {
  findTarget(origin: THREE.Vector3, dir: THREE.Vector3): { point: THREE.Vector3; id: object } | null;
  shoot(from: THREE.Vector3, dir: THREE.Vector3, damage: number, speed: number, life: number, first: boolean): void;
  melee(center: THREE.Vector3, facing: THREE.Vector3, damage: number): number;
  onDamaged(amount: number): void;
  onDeath(): void;
  /** Fired the first time battery hits 0 in this life. */
  onBatteryEmpty(): void;
}

export class Player {
  root = new THREE.Group();
  body: THREE.Object3D;
  anim: Animator;
  mixer: THREE.AnimationMixer;
  vel = new THREE.Vector3();
  facing = 0;
  grounded = true;
  alive = true;
  hp = 100;
  battery = 100;
  scrap = 0;
  up: Upgrades = { damage: 0, rate: 0, armor: 0, battery: 0 };
  invuln = 0;
  safe = false;          // inside a safehouse zone
  target: { point: THREE.Vector3; id: object } | null = null;

  private fireCd = 0;
  private meleeCd = 0;
  private meleeT = -1;
  private dashT = 0;
  private dashCd = 0;
  private dashDir = new THREE.Vector3();
  private stepT = 0;
  private oneShot = 0;     // time remaining in a one-shot anim
  private muzzle = new THREE.Object3D();
  private muzzleFlash!: THREE.Mesh;
  private rigs = new Map<WeaponId, { rig: THREE.Group; muzzle: THREE.Object3D }>();
  weapon: WeaponId = "blaster";
  mods: Mods = baseMods();
  owned: WeaponId[] = ["blaster"];
  private lowBatteryWarned = false;
  private batteryEmptySent = false;
  /** Killing blow for the anonymous death event. Not persisted. */
  lastCause: DeathCause | null = null;

  get maxHp() { return 100 + this.up.armor * 25 + this.mods.hp; }
  get maxBattery() { return 100 + this.up.battery * 35; }
  get wpn() { return WEAPONS[this.weapon]; }
  get damage() { return this.wpn.damage * (1 + this.up.damage * 0.3) * this.mods.dmg; }
  get fireInterval() { return this.wpn.interval / (1 + this.up.rate * 0.22) / this.mods.rate; }

  constructor(models: Models, scene: THREE.Scene, private col: Collision, private hooks: PlayerHooks) {
    const r = makeRobot(models, "player", 1.7);
    this.body = r.root;
    this.mixer = r.mixer;
    this.anim = new Animator(r.actions);
    this.root.add(this.body);
    scene.add(this.root);
    // blaster in the right hand
    const hand = this.body.getObjectByName("Palm2.R") ?? this.body.getObjectByName("LowerArm.R");
    // gun + muzzle are authored in world meters, then compensated for the bone's scale
    this.muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.8, 0.4).multiplyScalar(4), toneMapped: false, transparent: true }));
    this.muzzleFlash.visible = false;
    for (const w of Object.values(WEAPONS)) {
      const rig = new THREE.Group();
      const gun = cloneStatic(models[w.model], w.size);
      gun.rotation.set(0, Math.PI, 0);
      if (w.tint) gun.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.color.set(w.tint!); m.material = mat; }
      });
      rig.add(gun);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.12, w.size * 0.9);
      rig.add(muzzle);
      rig.visible = w.id === "blaster";
      if (hand) attachToBone(hand, rig, new THREE.Vector3(0, 0.05, 0.02));
      else this.body.add(rig);
      this.rigs.set(w.id, { rig, muzzle });
    }
    this.setWeapon("blaster");
    void r.scale;
    this.anim.play("Idle");
  }

  get pos() { return this.root.position; }

  setWeapon(id: WeaponId) {
    this.weapon = id;
    for (const [k, v] of this.rigs) v.rig.visible = k === id;
    const r = this.rigs.get(id)!;
    this.muzzle = r.muzzle;
    r.muzzle.add(this.muzzleFlash);
  }

  cycleWeapon() {
    if (this.owned.length < 2) return false;
    const i = this.owned.indexOf(this.weapon);
    this.setWeapon(this.owned[(i + 1) % this.owned.length]);
    this.fireCd = 0.2;
    return true;
  }

  muzzleWorld(out = new THREE.Vector3()) {
    return this.muzzle.getWorldPosition(out);
  }

  reset(at: THREE.Vector3, full = true) {
    this.pos.copy(at);
    this.vel.set(0, 0, 0);
    this.alive = true;
    this.lastCause = null;
    this.batteryEmptySent = false;
    if (full) { this.hp = this.maxHp; this.battery = this.maxBattery; }
    this.anim.current = "";
    this.anim.actions.forEach(a => a.stop());
    this.anim.play("Idle", 0);
    this.invuln = 1.5;
  }

  hurt(amount: number, cause?: DeathCause) {
    if (!this.alive || this.invuln > 0) return;
    const dmg = amount * (1 - Math.min(this.up.armor * 0.08, 0.32));
    this.hp -= dmg;
    this.hooks.onDamaged(dmg);
    audio.play("hurt");
    if (cause && dmg > 0) this.lastCause = cause;
    if (this.hp <= 0) this.die();
  }

  private die() {
    this.alive = false;
    this.hp = 0;
    this.anim.play("Death", 0.15, true);
    audio.play("death");
    this.hooks.onDeath();
  }

  update(dt: number, input: Input, camYaw: number, camForward: THREE.Vector3, locked: boolean) {
    this.mixer.update(dt);
    this.muzzleFlash.visible = false;
    if (!this.alive) return;
    this.invuln = Math.max(0, this.invuln - dt);
    this.fireCd -= dt; this.meleeCd -= dt; this.dashCd -= dt; this.oneShot -= dt;

    // --- survival: the battery is your life support
    const drain = this.safe ? -12 : (0.32 + (input.sprint && (input.moveX || input.moveY) ? 0.25 : 0)) * this.mods.drain;
    this.battery = clamp(this.battery - drain * dt, 0, this.maxBattery);
    if (this.safe) this.hp = Math.min(this.maxHp, this.hp + 10 * dt);
    if (this.battery <= 0) {
      if (!this.batteryEmptySent) {
        this.batteryEmptySent = true;
        this.hooks.onBatteryEmpty();
      }
      this.hp -= 2.2 * dt;
      if (this.hp <= 0) { this.lastCause = "battery"; this.die(); }
    }
    if (this.battery < 20 && !this.lowBatteryWarned) { this.lowBatteryWarned = true; audio.play("alarm"); }
    if (this.battery > 30) this.lowBatteryWarned = false;

    // --- movement
    const mx = locked ? 0 : input.moveX, my = locked ? 0 : input.moveY;
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    // camera looks along -Z at yaw 0
    const wish = new THREE.Vector3(mx * cos - my * sin, 0, -mx * sin - my * cos);
    const mag = Math.min(wish.length(), 1);
    const lowPower = this.battery <= 0 ? 0.55 : 1;
    const speed = (input.sprint && mag > 0.7 ? 7.6 : 4.4) * lowPower;
    if (mag > 0.05) wish.normalize();

    if (!locked && input.take("dash") && this.dashCd <= 0) {
      this.dashDir.copy(mag > 0.05 ? wish : new THREE.Vector3(-Math.sin(this.facing), 0, -Math.cos(this.facing)).negate());
      if (mag <= 0.05) this.dashDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
      this.dashT = 0.2; this.dashCd = 1.1 * this.mods.dashCd; this.invuln = Math.max(this.invuln, 0.3);
      audio.play("dash");
    }
    input.setCooldown("dash", this.dashCd > 0);

    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vel.x = this.dashDir.x * 19; this.vel.z = this.dashDir.z * 19;
    } else {
      const accel = this.grounded ? 14 : 4;
      this.vel.x = damp(this.vel.x, wish.x * speed * mag, accel, dt);
      this.vel.z = damp(this.vel.z, wish.z * speed * mag, accel, dt);
    }

    if (!locked && input.take("jump") && this.grounded) {
      this.vel.y = 8.6; this.grounded = false;
      this.anim.play("Jump", 0.1, true, 1.4); this.oneShot = 0.5;
      audio.play("jump");
    }
    this.vel.y -= 24 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const ground = this.col.resolve(this.pos, 0.42, 1.6, 0.55);
    if (this.pos.y <= ground) {
      if (!this.grounded && this.vel.y < -6) audio.play("land");
      this.pos.y = ground; this.vel.y = 0; this.grounded = true;
    } else if (this.pos.y > ground + 0.05) this.grounded = false;

    // --- combat
    const firing = !locked && input.fire;
    this.target = firing || input.touch ? this.hooks.findTarget(this.pos, camForward) : null;
    if (firing && this.fireCd <= 0 && this.meleeT < 0) {
      if (this.battery >= 0.5) {
        const w = this.wpn;
        this.fireCd = this.fireInterval;
        this.battery -= w.battery;
        const from = this.muzzleWorld();
        const aim = this.target ? this.target.point.clone().sub(from) : camForward.clone().setY(camForward.y + 0.02);
        aim.normalize();
        for (let k = 0; k < w.pellets; k++) {
          const dir = aim.clone();
          dir.x += (Math.random() - 0.5) * w.spread * 2; dir.y += (Math.random() - 0.5) * w.spread; dir.z += (Math.random() - 0.5) * w.spread * 2;
          const crit = Math.random() < this.mods.crit;
          this.hooks.shoot(from, dir.normalize(), this.damage * (crit ? 2.5 : 1), w.speed, w.life, k === 0);
        }
        this.muzzleFlash.visible = true;
        this.muzzleFlash.scale.setScalar(0.7 + Math.random() * 0.6);
      } else if (this.fireCd <= 0) {
        this.fireCd = 0.3;
        audio.play("empty");
      }
    }
    if (!locked && input.take("swap") && this.cycleWeapon()) audio.play("ui");
    if (!locked && input.take("melee") && this.meleeCd <= 0) {
      this.meleeCd = 0.55; this.meleeT = 0.16;
      this.anim.play("Punch", 0.08, true, 1.7); this.oneShot = 0.45;
      audio.play("whoosh");
    }
    if (this.meleeT >= 0) {
      this.meleeT -= dt;
      if (this.meleeT < 0) {
        const f = new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
        const hits = this.hooks.melee(this.pos.clone().addScaledVector(f, 1.0).setY(this.pos.y + 1), f, 38 * (1 + this.up.damage * 0.3) * this.mods.punch);
        if (hits) audio.play("punch");
      }
    }

    // --- facing: aim when shooting, otherwise movement direction
    let face: number | null = null;
    if (firing || this.meleeT >= 0) {
      const d = this.target ? this.target.point.clone().sub(this.pos) : camForward.clone();
      face = Math.atan2(d.x, d.z);
    } else if (mag > 0.1 || this.dashT > 0) {
      const v = this.dashT > 0 ? this.dashDir : wish;
      face = Math.atan2(v.x, v.z);
    }
    if (face !== null) this.facing = dampAngle(this.facing, face, 16, dt);
    this.body.rotation.y = this.facing;

    // --- animation
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.oneShot <= 0) {
      if (!this.grounded) this.anim.play("Jump", 0.2, false, 0.6);
      else if (hs > 5.5) this.anim.play("Running", 0.15, false, hs / 7);
      else if (hs > 0.6) this.anim.play("Walking", 0.15, false, Math.max(hs / 3.2, 0.8));
      else this.anim.play("Idle", 0.25);
    }
    if (this.grounded && hs > 0.6) {
      this.stepT -= dt * hs;
      if (this.stepT <= 0) { this.stepT = 2.4; audio.play("step"); }
    }
    // tilt when dashing
    this.body.rotation.z = 0;
  }
}
