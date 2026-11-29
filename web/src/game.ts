import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildCity, CELL, districtAt, GRID, HALF, ROAD, themeAt, THEMES, type City, type Plaza } from "./city";
import { Ash, Flashes, Particles, Projectiles, type Shot } from "./fx";
import { Input, goFullscreen } from "./input";
import { audio } from "./audio";
import type { Models } from "./models";
import { Player, WEAPONS, type Upgrades, type WeaponId } from "./player";
import { Enemy, type EnemyKind, type World } from "./enemies";
import { Hud, worldToScreen, type MapMarker } from "./hud";
import { Screens, upgradeCost } from "./screens";
import { makeCache, makeLoot, makeSafehouse, makeSky, makeTower, setTowerState, type Cache, type Loot, type LootKind, type Tower } from "./world";
import { clamp, damp, flatDist, lerp } from "./util";
import { Progression, type Bounty } from "./progression";
import { Shards, type Core, type Pick } from "./shards";
import { bindSession, consent, first, markWake, secondsSinceWake, setAnalytics, track, trackSetting, type DeathCause } from "./analytics";

const QUALITY = [
  { pr: 0.75, shadows: false, bloom: false, ash: 300, flashes: 0 },
  { pr: 1.0, shadows: false, bloom: true, ash: 500, flashes: 2 },
  { pr: 1.35, shadows: true, bloom: true, ash: 800, flashes: 3 },
  { pr: 2.0, shadows: true, bloom: true, ash: 1000, flashes: 4 },
];
const SAVE_KEY = "rustwake-save-v1";
const DAY_LENGTH = 420; // seconds per full day/night cycle

interface Save { towers: string[]; scrap: number; up: Upgrades; safehouse: string; kills: number; time: number; won: boolean; weapons?: WeaponId[]; weapon?: WeaponId }

type Mode = "title" | "play" | "pause" | "dead" | "bench" | "victory" | "map" | "perk";

export class Game implements World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  composer!: EffectComposer;
  bloom!: UnrealBloomPass;
  city: City;
  col;
  parts: Particles;
  shots: Projectiles;
  flashes: Flashes;
  ash: Ash;
  input: Input;
  player: Player;
  hud: Hud;
  screens: Screens;
  sky = makeSky();
  enemies: Enemy[] = [];
  loot: Loot[] = [];
  caches: Cache[] = [];
  towers: Tower[] = [];
  safehouses: ReturnType<typeof makeSafehouse>[] = [];
  spire: Plaza;
  mode: Mode = "title";
  quality = 2;
  yaw = Math.PI * 0.75;
  pitch = -0.18;
  camDist = 5;
  shake = 0;
  clock = new THREE.Clock();
  time = 0;
  dayT = 0.15;          // 0..1 through the day
  save: Save;
  kills = 0;
  finale: { t: number; active: boolean; done: boolean } = { t: 0, active: false, done: false };
  private spawnT = 0;
  private frameTimes: number[] = [];
  private qualityCheckT = 0;
  private hintFlags = new Set<string>();
  private camForward = new THREE.Vector3();
  private lastSafe = false;
  private district = "";
  private lastNoise = 0;
  prog = new Progression();
  private slowT = 0;
  private pool = new Map<EnemyKind, Enemy[]>();
  private shadowsOn: boolean | null = null;
  private targetCache: { e: Enemy | null; t: number } = { e: null, t: -1 };
  private stuck = { t: 0, last: new THREE.Vector3() };
  // district atmosphere, smoothly blended as you move
  private atmo = { fog: new THREE.Color("#7a5238"), density: 1, light: new THREE.Color("#c9a27a"), ambient: { embers: 0, spores: 0, rain: 0 } };
  private lastMarkers: MapMarker[] = [];
  shards: Shards;
  private safeSpots: { x: number; z: number }[] = [];
  /** A life is open from wake/reboot until death, victory, abandon, or restart. */
  private runOpen = false;
  private reportedBoot = false;

  private openMap() {
    if (this.mode !== "play") return;
    this.mode = "map";
    document.exitPointerLock?.();
    this.input.showTouch(false);
    const caches = this.caches.filter(c => !c.open).map(c => ({ x: c.pos.x, z: c.pos.z, color: "#f4c542", shape: "dot" as const, size: 4 }));
    const cores = this.shards.cores.filter(c => !c.taken).map(c => ({ x: c.pos.x, z: c.pos.z, color: "#ffc23c", shape: "star" as const, size: 6 }));
    this.hud.drawFullMap(this.player.pos.x, this.player.pos.z, this.yaw, [...this.lastMarkers.filter(m => m.shape !== "dot" && m.shape !== "star"), ...caches, ...cores]);
    this.hud.showMap(true);
    audio.play("ui");
  }

  private closeMap() {
    if (this.mode !== "map") return;
    this.hud.showMap(false);
    this.resume();
  }

  constructor(private canvas: HTMLCanvasElement, ui: HTMLElement, private models: Models) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.input = new Input(canvas, ui);
    this.quality = this.input.touch ? 1 : 2;
    try { const q = localStorage.getItem("rustwake-quality"); if (q !== null) this.quality = +q; } catch { /* storage blocked */ }

    this.city = buildCity(7);
    this.col = this.city.collision;
    this.scene.add(this.city.group, this.sky.mesh);
    this.scene.fog = new THREE.FogExp2(0x6b4a36, 0.011);
    // cheap image-based lighting so metal robots read instead of going black
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();
    this.parts = new Particles(this.scene);
    this.shots = new Projectiles(this.scene, this.col, this.parts);
    this.flashes = new Flashes(this.scene, QUALITY[this.quality].flashes);
    this.ash = new Ash(this.scene, QUALITY[this.quality].ash);

    for (const p of this.city.plazas) {
      if (p.kind === "tower") { const t = makeTower(p, this.col); this.towers.push(t); this.scene.add(t.group); }
      if (p.kind === "safehouse") { const s = makeSafehouse(p, this.col); this.safehouses.push(s); this.scene.add(s.group); }
    }
    this.spire = this.city.plazas.find(p => p.kind === "spire")!;
    this.placeCaches();
    this.safeSpots = this.safehouses.map(s => ({ x: s.plaza.x, z: s.plaza.z }));
    this.shards = new Shards(this.scene, this.col, this.prog.meta.cores);

    this.player = new Player(models, this.scene, this.col, {
      findTarget: (o, d) => this.findTarget(o, d),
      shoot: (from, dir, dmg, speed, life, first) => this.playerShoot(from, dir, dmg, speed, life, first),
      melee: (c, f, dmg) => this.melee(c, f, dmg),
      onDamaged: a => { this.hud.hurt(a); this.cameraShake(0.15 + a / 60); navigator.vibrate?.(30); },
      onDeath: () => this.onPlayerDeath(),
      onBatteryEmpty: () => track("battery_dead", { t_b: secondsSinceWake() }),
    });
    this.hud = new Hud(ui, this.city.minimap);
    this.input.onFullscreenError = msg => this.hud.hint(msg, 6);
    this.hud.mapEl.addEventListener("click", () => this.closeMap());
    document.getElementById("minimap")!.addEventListener("click", () => this.openMap());
    this.screens = new Screens(ui);
    this.save = this.loadSave();
    this.applySave(false);
    this.hud.show(false);
    this.input.showTouch(false);

    this.setupComposer();
    this.applyQuality();
    this.prewarm();
    addEventListener("resize", () => this.resize());
    this.resize();
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.mode === "play") this.pause(); });
    bindSession(() => ({
      relays: this.towers.filter(t => t.state === "online").length,
      runOpen: this.runOpen,
      closeRun: () => { this.runOpen = false; },
    }));
    this.titleScreen();
  }

  // ================================================================ setup

  private setupComposer() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.4, 1.35);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  private applyQuality() {
    const q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
    if (this.shadowsOn !== q.shadows) {
      // toggling shadows changes shader variants; only then do we pay for a recompile
      const first = this.shadowsOn === null;
      this.shadowsOn = q.shadows;
      this.renderer.shadowMap.enabled = q.shadows;
      this.city.sun.castShadow = q.shadows;
      if (!first) this.scene.traverse(o => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach(x => (x.needsUpdate = true)); else if (m) m.needsUpdate = true;
      });
    }
    this.bloom.enabled = q.bloom;
    try { localStorage.setItem("rustwake-quality", String(this.quality)); } catch { /* ignore */ }
    this.resize();
  }

  private resize() {
    const w = innerWidth, h = innerHeight;
    // UI scale: phones in landscape (with browser chrome) can be < 340px tall
    const k = clamp(Math.min(h / 430, w / 820), 0.58, 1.15);
    document.documentElement.style.setProperty("--k", k.toFixed(3));
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    // wider FOV in portrait so you can still see around you
    this.camera.fov = w < h ? 78 : 62;
    this.camera.updateProjectionMatrix();
    this.parts.setScale(h * this.renderer.getPixelRatio());
    this.camDist = w < h ? 6.4 : this.input.touch ? 5.4 : 5;
  }

  private placeCaches() {
    // supply caches scattered on sidewalks — rewards exploring every district
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < GRID; i++)
      for (let j = 0; j < GRID; j++) {
        if (rnd() < 0.45) continue;
        const cx = (i - (GRID - 1) / 2) * CELL, cz = (j - (GRID - 1) / 2) * CELL;
        const side = Math.floor(rnd() * 4), off = (rnd() - 0.5) * 30, edge = CELL / 2 - ROAD / 2 - 1.2;
        const x = cx + (side === 0 ? edge : side === 1 ? -edge : off), z = cz + (side === 2 ? edge : side === 3 ? -edge : off);
        const p = new THREE.Vector3(x, 0, z);
        const test = p.clone();
        this.col.resolve(test, 0.7, 1, 0.3);
        if (test.distanceTo(p) > 0.05) continue;
        const c = makeCache(p);
        c.mesh.rotation.y = rnd() * Math.PI;
        this.caches.push(c);
        this.scene.add(c.mesh);
      }
  }

  // ================================================================ save

  private loadSave(): Save {
    const fresh: Save = { towers: [], scrap: 0, up: { damage: 0, rate: 0, armor: 0, battery: 0 }, safehouse: "Safehouse A", kills: 0, time: 0, won: false };
    try {
      const s = localStorage.getItem(SAVE_KEY);
      if (s) return { ...fresh, ...JSON.parse(s) };
    } catch { /* ignore */ }
    return fresh;
  }

  private writeSave() {
    this.save.towers = this.towers.filter(t => t.state === "online").map(t => t.plaza.name);
    this.save.scrap = this.player.scrap;
    this.save.up = { ...this.player.up };
    this.save.kills = this.kills;
    this.save.weapons = [...this.player.owned];
    this.save.weapon = this.player.weapon;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* ignore */ }
  }

  private hasSave() {
    try { return localStorage.getItem(SAVE_KEY) !== null; } catch { return false; }
  }

  private applySave(fresh: boolean) {
    if (fresh) {
      this.save = { towers: [], scrap: 0, up: { damage: 0, rate: 0, armor: 0, battery: 0 }, safehouse: "Safehouse A", kills: 0, time: 0, won: false };
      try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    }
    for (const t of this.towers) setTowerState(t, this.save.towers.includes(t.plaza.name) ? "online" : "dormant");
    this.player.scrap = this.save.scrap;
    this.player.up = { ...this.save.up };
    this.kills = this.save.kills;
    this.player.owned = this.save.weapons?.length ? [...this.save.weapons] : ["blaster"];
    this.player.setWeapon(this.save.weapon && this.player.owned.includes(this.save.weapon) ? this.save.weapon : "blaster");
    this.finale = { t: 0, active: false, done: this.save.won };
    for (const e of this.enemies) this.release(e);
    this.enemies = [];
    for (const l of this.loot) this.scene.remove(l.mesh);
    this.loot = [];
    this.shards?.clear();
    this.player.reset(this.safehousePos(), true);
    this.yaw = Math.PI * 0.75;
  }

  private safehousePos() {
    const s = this.safehouses.find(s => s.plaza.name === this.save.safehouse) ?? this.safehouses[0];
    return new THREE.Vector3(s.plaza.x, 0, s.plaza.z + 1);
  }

  // ================================================================ flow

  private titleScreen() {
    this.mode = "title";
    this.hud.show(false);
    this.input.showTouch(false);
    this.screens.title(this.hasSave(), () => this.start(true), () => this.start(false), this.input.touch);
    if (!this.reportedBoot) {
      this.reportedBoot = true;
      track("boot_loaded", { ms_b: performance.now(), touch: this.input.touch });
    }
  }

  private start(fresh: boolean) {
    const fromTitle = this.mode === "title";
    // Pause → Restart also calls start(true). That is not a new wake, and it must not reset the session clock.
    if (fromTitle) {
      markWake();
      track("wake_clicked", { mode: fresh ? "new" : "continue" });
    } else if (this.runOpen) {
      this.runOpen = false;
      track("run_end", { end: "abandon", cause: null });
    }
    if (fresh && this.hasSave()) track("save_wiped", { from: fromTitle ? "title" : "pause" });
    audio.unlock();
    this.applySave(fresh);
    this.screens.hide();
    this.mode = "play";
    this.hud.show(true);
    this.input.enabled = true;
    this.input.showTouch(true);
    if (this.input.touch) {
      goFullscreen().then(err => { if (err) console.warn(err); });
    } else this.canvas.requestPointerLock?.();
    this.hud.toast(fresh ? "UNIT 7 ONLINE" : "REBOOTED", fresh ? "The Overseer owns these streets. Not you." : this.save.safehouse, 4);
    if (fresh) setTimeout(() => this.hud.hint(this.input.touch ? "Hold FIRE — it locks onto the nearest hostile" : "Click to fire · Q to punch · Shift to dash", 6), 4200);
    this.runOpen = true;
  }

  pause() {
    if (this.mode !== "play") return;
    this.mode = "pause";
    document.exitPointerLock?.();
    this.input.showTouch(false);
    this.screens.pause(() => this.resume(), () => { this.screens.hide(); this.start(true); }, audio.volume,
      (m, s) => audio.setVolumes(m, s), this.quality, q => { this.quality = q; this.applyQuality(); trackSetting("quality"); }, this.screens.bountyList(this.prog.meta.bounties) + this.collectionHtml(),
      { enabled: consent(), onChange: setAnalytics });
  }

  private collectionHtml() {
    const m = this.prog.meta, all = this.shards.cores;
    const rows = Object.keys(THEMES).map(d => {
      const inD = all.filter(c => c.district === d), got = inD.filter(c => c.taken).length;
      return `<li${got === inD.length ? ' class="done"' : ""}>${d}<span>${"◆".repeat(got)}${"◇".repeat(inD.length - got)}</span></li>`;
    }).join("");
    return `<div class="panel" style="width:min(380px,90vw)"><h2 style="font-size:16px">PRIME CORES ${all.filter(c => c.taken).length}/${all.length}</h2><ul class="blist cores">${rows}</ul><p class="small">${m.totalShards.toLocaleString()} shards collected · best ${m.bestScore.toLocaleString()} pts</p></div>`;
  }

  private resume() {
    this.screens.hide();
    this.mode = "play";
    this.input.showTouch(true);
    if (!this.input.touch) this.canvas.requestPointerLock?.();
  }

  private onPlayerDeath() {
    const cause = this.player.lastCause;
    first("first_death", { t_b: secondsSinceWake(), cause });
    if (this.runOpen) {
      this.runOpen = false;
      track("run_end", { end: "death", cause });
    }
    this.mode = "dead";
    const lost = Math.floor(this.player.scrap * 0.25);
    this.player.scrap -= lost;
    setTimeout(() => {
      document.exitPointerLock?.();
      this.input.showTouch(false);
      const best = this.prog.meta.bestScore;
      const summary = this.prog.endRun();
      this.player.mods = this.prog.mods;
      this.screens.runSummary(summary, best, lost, () => {
        this.screens.hide();
        for (const e of this.enemies) this.release(e);
        this.enemies = [];
        this.finale.active = false;
        for (const t of this.towers) if (t.state === "uplinking") { setTowerState(t, "dormant"); t.progress = 0; }
        this.player.reset(this.safehousePos(), true);
        this.writeSave();
        this.runOpen = true;
        this.mode = "play";
        this.input.showTouch(true);
        if (!this.input.touch) this.canvas.requestPointerLock?.();
      });
    }, 1800);
  }

  private openBench() {
    first("bench_first", { t_b: secondsSinceWake() });
    this.mode = "bench";
    document.exitPointerLock?.();
    this.input.showTouch(false);
    const refresh = () => this.screens.workbench(this.player.scrap, this.player.up, this.player.owned, k => {
      const c = upgradeCost(this.player.up[k]);
      this.player.scrap -= c;
      this.player.up[k]++;
      if (k === "armor") this.player.hp = this.player.maxHp;
      if (k === "battery") this.player.battery = this.player.maxBattery;
      audio.play("upgrade");
      this.writeSave();
      refresh();
    }, w => {
      this.player.scrap -= WEAPONS[w].cost;
      this.player.owned.push(w);
      this.player.setWeapon(w);
      audio.play("upgrade");
      this.hud.hint(this.input.touch ? "Tap SWAP to change weapons" : "Press X or scroll to swap weapons", 4);
      this.writeSave();
      refresh();
    }, () => this.resume());
    refresh();
  }

  // ================================================================ combat

  findTarget(origin: THREE.Vector3, dir: THREE.Vector3) {
    const c = this.targetCache;
    if (this.time - c.t < 0.12) return c.e && c.e.alive ? { point: c.e.center(), id: c.e } : null;
    const r = this.searchTarget(origin, dir);
    c.e = r ? (r.id as Enemy) : null;
    c.t = this.time;
    return r;
  }

  private searchTarget(origin: THREE.Vector3, dir: THREE.Vector3) {
    const touch = this.input.touch;
    const maxAng = touch ? 0.85 : 0.42, range = 42;
    const f = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    let best: Enemy | null = null, bestScore = Infinity;
    const eye = origin.clone().setY(origin.y + 1.3);
    for (const e of this.enemies) {
      if (!e.alive || e.spawnFade < 0.5) continue;
      const c = e.center();
      const to = c.clone().sub(origin).setY(0);
      const d = to.length();
      if (d > range || d < 0.01) continue;
      const ang = Math.acos(clamp(to.normalize().dot(f), -1, 1));
      if (ang > maxAng && d > 3) continue;
      const score = ang * 18 + d;
      if (score < bestScore && this.col.lineOfSight(eye, c)) { best = e; bestScore = score; }
    }
    return best ? { point: best.center(), id: best } : null;
  }

  private playerShoot(from: THREE.Vector3, dir: THREE.Vector3, dmg: number, speed: number, life: number, first: boolean) {
    this.shots.fire(from, dir, speed, dmg, true, life);
    if (!first) return;
    this.flashes.flash(from, 0xffb050, 1.2, 5);
    this.parts.burst(from, 2, new THREE.Color(1, 0.75, 0.35), 3, 0.06, 0.1, 0.2, 0);
    audio.play("shot");
    // gunfire is loud: anything within earshot comes looking
    if (this.time - this.lastNoise > 0.5) {
      this.lastNoise = this.time;
      for (const e of this.enemies) if (e.alive && !e.alert && flatDist(e.pos, this.player.pos) < 45) e.alert = true;
    }
  }

  private melee(center: THREE.Vector3, facing: THREE.Vector3, dmg: number) {
    let n = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const c = e.center();
      const to = c.clone().sub(center);
      if (to.length() > 1.9 + e.stats.radius) continue;
      if (to.clone().setY(0).normalize().dot(facing) < -0.2 && to.length() > 0.8) continue;
      e.hit(dmg, this.player.pos, this, "punch");
      if (e.kind === "drone") e.vel.add(facing.clone().multiplyScalar(10));
      else e.vel.add(facing.clone().multiplyScalar(e.kind === "enforcer" ? 2 : 9));
      this.parts.burst(c, 14, new THREE.Color(1, 0.85, 0.5), 7, 0.25, 0.4);
      n++;
    }
    for (const c of this.caches) {
      if (c.open) continue;
      if (c.pos.distanceTo(center.clone().setY(0)) < 1.9) { this.breakCache(c); n++; }
    }
    if (n) this.cameraShake(0.18);
    return n;
  }

  private shotHit = (from: THREE.Vector3, to: THREE.Vector3, friendly: boolean, s: Shot) => {
    const seg = to.clone().sub(from);
    const len = seg.length();
    if (len < 1e-5) return false;
    seg.divideScalar(len);
    const sphereHit = (c: THREE.Vector3, r: number) => {
      const t = clamp(c.clone().sub(from).dot(seg), 0, len);
      return from.clone().addScaledVector(seg, t).distanceToSquared(c) < r * r;
    };
    if (friendly) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const c = e.center();
        if (sphereHit(c, e.kind === "enforcer" ? 1.3 : e.kind === "drone" ? 0.85 : e.kind === "seeker" ? 0.6 : 0.75)) {
          e.hit(s.damage, from, this);
          this.hud.hitMarker(!e.alive);
          const chain = this.prog.mods.chain;
          if (chain && Math.random() < 0.12 + chain * 0.08) {
            let best: Enemy | null = null, bd = 9;
            for (const o of this.enemies) { if (o === e || !o.alive) continue; const d = o.center().distanceTo(c); if (d < bd) { bd = d; best = o; } }
            if (best) {
              const oc = best.center();
              for (let k = 0; k <= 10; k++) {
                const pt = c.clone().lerp(oc, k / 10).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5));
                this.parts.emit(pt, new THREE.Vector3(), new THREE.Color(0.5, 0.9, 1), 1, 0.3, 0.25, 0, 0);
              }
              best.hit(s.damage * (0.5 + chain * 0.15), c, this);
              audio.play("hit");
            }
          }
          this.parts.burst(c, 6, new THREE.Color(1, 0.8, 0.4), 6, 0.2, 0.3, 0.3);
          audio.play("hit", 0, flatDist(c, this.player.pos));
          return true;
        }
      }
      for (const c of this.caches) {
        if (!c.open && sphereHit(c.pos.clone().setY(0.4), 0.7)) { c.hp -= s.damage; if (c.hp <= 0) this.breakCache(c); return true; }
      }
    } else if (this.player.alive) {
      const pc = this.player.pos.clone().setY(this.player.pos.y + 1.0);
      if (sphereHit(pc, 0.6)) {
        this.player.hurt(s.damage, s.cause);
        this.parts.burst(pc, 10, new THREE.Color(1, 0.25, 0.25), 6, 0.25, 0.3);
        return true;
      }
    }
    return false;
  };

  private breakCache(c: Cache) {
    c.open = true;
    c.respawn = 180;
    c.mesh.visible = false;
    const at = c.pos.clone().setY(0.6);
    this.parts.burst(at, 20, new THREE.Color(1, 0.7, 0.2), 6, 0.3, 0.6, 0.5);
    audio.play("punch");
    this.dropLoot(at, 3 + Math.floor(Math.random() * 4), Math.random() < 0.7, Math.random() < 0.4);
    if (!this.hintFlags.has("cache")) { this.hintFlags.add("cache"); this.hud.hint("Supply caches respawn — remember where they are", 4); }
  }

  dropLoot(at: THREE.Vector3, scrap: number, battery: boolean, repair = false) {
    const add = (k: LootKind, amt: number) => { const l = makeLoot(k, at, amt); this.loot.push(l); this.scene.add(l.mesh); };
    for (let i = 0; i < scrap; i++) add("scrap", 1);
    if (battery) add("battery", 30);
    if (repair) add("repair", 30);
  }

  onKill(e: Enemy) {
    this.kills++;
    first("first_kill", { t_b: secondsSinceWake() });
    if (this.kills === 1) this.hud.hint("Enemies drop scrap — spend it at a safehouse workbench", 5);
    const { gained, call } = this.prog.kill(e.kind, e.elite);
    const sp = worldToScreen(e.center(), this.camera, innerWidth, innerHeight);
    if (sp) this.hud.popup(sp.x, sp.y, `+${gained}`, e.elite ? "#ffb020" : "#ffd9a8", e.elite || e.kind === "enforcer");
    if (call) { this.hud.announce(call); audio.play("upgrade"); }
    this.shards.burst(e.center(), e.elite ? 10 : e.kind === "enforcer" ? 8 : e.kind === "seeker" ? 2 : 3, e.elite);
    this.slowT = e.kind === "enforcer" || e.elite ? 0.16 : 0.05;
    const m = this.prog.mods;
    if (m.leech) this.player.hp = Math.min(this.player.maxHp, this.player.hp + m.leech);
    if (m.volatile && e.lastSrc !== "blast") {
      const at = e.center();
      setTimeout(() => this.explode(at, 2.5 + m.volatile, 0, 28 * m.volatile), 60);
    }
    const done: Bounty[] = [
      ...this.prog.bounty("kill", 1, e.kind),
      ...(e.lastSrc === "punch" ? this.prog.bounty("punch") : []),
      ...(e.lastSrc === "blast" ? this.prog.bounty("blast") : []),
      ...(e.elite ? this.prog.bounty("elite") : []),
      ...this.prog.bounty("combo", this.prog.combo, undefined, true),
    ];
    this.payBounties(done);
  }

  private onShard(p: Pick) {
    const pr = this.prog;
    const gained = pr.shard(p.prime);
    audio.chime(pr.streak - 1, p.prime);
    this.parts.burst(p.at, p.prime ? 22 : 6, p.prime ? new THREE.Color(1, 0.75, 0.2) : new THREE.Color(0.4, 0.95, 1), p.prime ? 6 : 3.5, 0.15, 0.3, 0.2, 0);
    const sp = worldToScreen(p.at, this.camera, innerWidth, innerHeight);
    if (sp) this.hud.popup(sp.x, sp.y, `+${gained}`, p.prime ? "#ffc23c" : "#8ff4ff", p.prime);
    if (!this.hintFlags.has("shard")) { this.hintFlags.add("shard"); this.hud.hint("Shards are points — grab them quickly to build a streak", 5); }
    const done = this.prog.bounty("shards");
    if (p.trailDone && p.trailSize >= 6) {
      const b = pr.bonus(20 * p.trailSize, 6);
      this.hud.announce(`TRAIL CLEAR +${b}`, "#8ff4ff");
      audio.play("trail");
      done.push(...pr.bounty("trail"));
    }
    if (pr.streak === 20 || pr.streak === 40 || pr.streak === 75) { this.hud.announce(`${pr.streak} SHARD STREAK`, "#8ff4ff"); this.prog.bonus(pr.streak * 15); }
    this.payBounties(done);
  }

  private onCore(c: Core) {
    const pr = this.prog, all = this.shards.cores;
    pr.meta.cores.push(c.id);
    const pts = pr.bonus(1500, 60);
    const inD = all.filter(x => x.district === c.district), got = inD.filter(x => x.taken).length;
    const total = all.filter(x => x.taken).length;
    const complete = got === inD.length;
    this.player.scrap += complete ? 190 : 40;
    this.hud.announce(complete ? "DISTRICT COMPLETE" : "PRIME CORE", "#ffc23c");
    this.hud.toast(`PRIME CORE ${total}/${all.length}`, complete ? `All ${inD.length} cores in ${c.district} · +${pts} · +⚙190` : `${c.district} ${got}/${inD.length} · +${pts} · +⚙40`, 5);
    const at = c.pos.clone().setY(1.6);
    this.parts.burst(at, 70, new THREE.Color(1, 0.75, 0.2), 9, 0.3, 0.9, 0.4, 0);
    this.flashes.flash(at, 0xffc23c, 6, 10);
    this.cameraShake(0.25);
    this.slowT = 0.2;
    audio.play("core");
    pr.saveMeta();
    this.payBounties(pr.bounty("core"));
    this.writeSave();
  }

  private updateShards(dt: number) {
    const pl = this.player, playing = this.mode === "play";
    this.shards.update(dt, this.time, pl.pos, pl.alive && playing, this.prog.mods.magnet, playing, this.safeSpots, this.input.touch ? 8 : 10, p => this.onShard(p));
    if (!playing || !pl.alive) return;
    const c = this.shards.checkCores(pl.pos);
    if (c) this.onCore(c);
    if (!this.hintFlags.has("core") && this.shards.cores.some(k => !k.taken && flatDist(k.pos, pl.pos) < 45)) {
      this.hintFlags.add("core");
      this.hud.hint("A gold beam marks a Prime Core — 27 are hidden across the city", 6);
    }
  }

  private payBounties(done: Bounty[]) {
    for (const b of done) {
      this.player.scrap += b.reward;
      this.prog.addXp(40);
      this.hud.toast("BOUNTY COMPLETE", `${b.text} · +⚙${b.reward}`, 3.5);
      audio.play("uplink");
    }
    if (done.length) this.writeSave();
  }

  private openPerks() {
    if (this.mode !== "play" || this.prog.pendingLevels <= 0) return;
    this.mode = "perk";
    document.exitPointerLock?.();
    this.input.showTouch(false);
    this.input.fire = false;
    const flash = document.createElement("div");
    flash.className = "levelflash";
    this.hud.el.appendChild(flash);
    setTimeout(() => flash.remove(), 900);
    audio.play("uplink");
    const lvl = this.prog.level - this.prog.pendingLevels + 1;
    // perk_opened is W5's event. Today the draft opens the moment XP crosses the
    // line, which is none of: lull, key, tap, safehouse, relay, tutorial.
    this.screens.perks(lvl, this.prog.rollPerks(), id => this.prog.perks.get(id) ?? 0, p => {
      const hpBefore = this.player.maxHp;
      this.prog.takePerk(p);
      this.player.mods = this.prog.mods;
      track("perk_chosen", { rarity: p.rarity });
      if (this.player.maxHp > hpBefore) this.player.hp = this.player.maxHp;
      this.screens.hide();
      this.mode = "play";
      if (this.prog.pendingLevels > 0) setTimeout(() => this.openPerks(), 250);
      else this.resume();
    });
  }

  cameraShake(a: number) { this.shake = Math.min(1, this.shake + a); }

  explode(at: THREE.Vector3, radius: number, playerDmg: number, enemyDmg: number, cause?: DeathCause) {
    this.parts.burst(at, 60, new THREE.Color(1, 0.5, 0.12), 13, 0.45, 0.8, 0.6);
    this.parts.burst(at, 26, new THREE.Color(1, 0.9, 0.6), 7, 0.9, 0.35, 0.3, 0);
    this.parts.burst(at, 20, new THREE.Color(0.3, 0.27, 0.25), 3.5, 1.8, 1.8, 1, 1.5, 0.35);
    this.flashes.flash(at, 0xff7a2c, 12, 14);
    const d = flatDist(at, this.player.pos);
    this.cameraShake(clamp(1.2 - d / 25, 0.1, 0.8));
    audio.play("explode", 0, d);
    if (d < radius && this.player.alive) {
      const amount = playerDmg * (1 - (d / radius) * 0.6);
      this.player.hurt(amount, playerDmg > 0 ? (cause ?? "explosion") : undefined);
      this.player.vel.add(this.player.pos.clone().sub(at).setY(0).normalize().multiplyScalar(9)).setY(5);
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const ed = e.center().distanceTo(at);
      if (ed < radius) e.hit(enemyDmg * (1 - (ed / radius) * 0.5), at, this, "blast");
    }
  }

  // ================================================================ spawning

  private isNight() { return this.dayT > 0.62 && this.dayT < 0.95; }

  private spawnAround(kind: EnemyKind, minD = 42, maxD = 68, near?: THREE.Vector3) {
    const c = near ?? this.player.pos;
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2, d = lerp(minD, maxD, Math.random());
      let x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
      // snap to the nearest road so spawns read as "coming down the street"
      const snap = (v: number) => { const k = Math.round((v + HALF) / CELL); return -HALF + k * CELL + (Math.random() - 0.5) * (ROAD - 4); };
      if (Math.random() < 0.5) x = snap(x); else z = snap(z);
      if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) continue;
      const p = new THREE.Vector3(x, 0, z), t = p.clone();
      this.col.resolve(t, 1.0, 3, 0.3);
      if (t.distanceTo(p) > 0.05) continue;
      if (this.safehouses.some(s => Math.hypot(s.plaza.x - x, s.plaza.z - z) < 40)) continue;
      const e = this.acquire(kind, p);
      this.enemies.push(e);
      return e;
    }
    return null;
  }

  private acquire(kind: EnemyKind, at: THREE.Vector3) {
    const list = this.pool.get(kind);
    const e = list?.pop();
    if (e) { e.reset(at, this.scene); return e; }
    return new Enemy(kind, this.models, this.scene, at);
  }

  private release(e: Enemy) {
    e.dispose(this.scene);
    e.alive = false;
    let list = this.pool.get(e.kind);
    if (!list) this.pool.set(e.kind, (list = []));
    if (!list.includes(e)) list.push(e);
  }

  /** Build a stock of enemies up front and compile every shader once, so spawning never hitches. */
  private prewarm() {
    const stock: [EnemyKind, number][] = [["rogue", 10], ["drone", 6], ["seeker", 8], ["enforcer", 2]];
    const made: Enemy[] = [];
    for (const [k, n] of stock) for (let i = 0; i < n; i++) {
      const e = new Enemy(k, this.models, this.scene, new THREE.Vector3(i * 3, 0, -HALF - 60));
      e.root.scale.setScalar(1);
      made.push(e);
    }
    // a few loot / shot meshes too so their programs are ready
    this.dropLoot(new THREE.Vector3(0, -50, 0), 1, true, true);
    this.renderer.compile(this.scene, this.camera);
    for (const e of made) this.release(e);
    for (const l of this.loot) this.scene.remove(l.mesh);
    this.loot = [];
  }

  private updateSpawns(dt: number) {
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 0.7;
    // despawn enemies that fell far behind; nudge idle ones toward the player so the streets feel hunted
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = flatDist(e.pos, this.player.pos);
      if (d > (e.alert ? 150 : 110)) { e.alive = false; e.removed = true; continue; }
      if (!e.alert && d < 75 && Math.random() < 0.18) e.wander.copy(this.player.pos).sub(e.pos).setY(0).normalize();
    }
    if (this.player.safe || this.finale.active) return;
    if (this.save.time < 15) return; // a short breather to learn the controls
    const online = this.towers.filter(t => t.state === "online").length;
    const night = this.isNight();
    const count = (k: EnemyKind) => this.enemies.filter(e => e.alive && e.kind === k).length;
    const early = this.save.time < 90 ? 0.7 : 1; // ramp up over the first minute and a half
    const want = {
      rogue: Math.round((7 + online * 1.5 + (night ? 4 : 0)) * early * (1 + (this.prog.heat - 1) * 0.2)),
      drone: Math.round((3 + online + (night ? 2 : 0)) * early),
      seeker: Math.round((3 + online + (night ? 2 : 0)) * early),
      enforcer: this.save.time > 150 || night || online >= 2 ? 1 + (online >= 4 ? 1 : 0) : 0,
    };
    const total = this.enemies.filter(e => e.alive).length;
    const cap = this.input.touch ? 16 : 22;
    if (total >= cap) return;
    const order = (["rogue", "drone", "seeker", "enforcer"] as EnemyKind[]).sort(() => Math.random() - 0.5);
    for (const k of order) {
      if (count(k) >= want[k]) continue;
      const lead = this.spawnAround(k, 30, 55);
      if (!lead) break;
      const hunting = Math.random() < 0.4;
      lead.alert = hunting;
      if (Math.random() < 0.03 + (this.prog.heat - 1) * 0.05) lead.setElite(true);
      // rogues and seekers travel in packs
      if (k === "rogue" || k === "seeker") {
        const pack = Math.min(cap - total - 1, Math.floor(Math.random() * 3) + 1);
        for (let i = 0; i < pack; i++) { const m = this.spawnAround(k, 1.5, 5, lead.pos); if (m) m.alert = hunting; }
      }
      break;
    }
  }

  // ================================================================ objectives

  private updateObjectives(dt: number) {
    const p = this.player.pos;
    // safehouses
    let inSafe = false;
    for (const s of this.safehouses) {
      s.coil.rotation.z += dt * 2;
      // the green marker column is for finding it from afar; fade it out up close
      const bd = Math.hypot(s.plaza.x - p.x, s.plaza.z - p.z);
      (s.beam.material as THREE.MeshBasicMaterial).opacity = clamp((bd - 15) / 40, 0, 1) * 0.12;
      if (Math.hypot(s.plaza.x - p.x, s.plaza.z - (p.z + 0)) < 6.5) {
        inSafe = true;
        if (this.save.safehouse !== s.plaza.name) { this.save.safehouse = s.plaza.name; this.writeSave(); this.hud.toast(s.plaza.name.toUpperCase(), "Checkpoint saved · Recharging", 3); }
      }
    }
    this.player.safe = inSafe;
    if (inSafe && !this.lastSafe) { audio.play("battery"); this.writeSave(); }
    this.lastSafe = inSafe;

    // relay towers
    let uplinking: Tower | null = null;
    let nearTower: Tower | null = null;
    for (const t of this.towers) {
      const d = Math.hypot(t.plaza.x - p.x, t.plaza.z - p.z);
      if (t.state === "dormant" && d < 9) nearTower = t;
      if (t.state === "uplinking") {
        uplinking = t;
        const inside = d < 16;
        if (inside) t.progress += dt / 40;
        t.waveT -= dt;
        if (t.waveT <= 0) {
          t.waveT = 7;
          const online = this.towers.filter(x => x.state === "online").length;
          const tp = new THREE.Vector3(t.plaza.x, 0, t.plaza.z);
          for (let i = 0; i < 2 + online; i++) { const r = Math.random(); const e = this.spawnAround(r < 0.3 ? "drone" : r < 0.5 ? "seeker" : "rogue", 26, 40, tp); if (e) e.alert = true; }
          if (online >= 2 && Math.random() < 0.5) { const e = this.spawnAround("enforcer", 28, 40, tp); if (e) e.alert = true; }
        }
        this.hud.uplinkProgress(true, t.progress, inside ? `UPLINKING ${t.plaza.name.toUpperCase()} — HOLD THE AREA` : "SIGNAL LOST — RETURN TO THE RELAY");
        if (t.progress >= 1) {
          setTowerState(t, "online");
          track("relay_online", { n: this.towers.filter(x => x.state === "online").length, t_b: secondsSinceWake() });
          this.prog.addXp(120);
          this.payBounties(this.prog.bounty("relay"));
          audio.play("uplink");
          this.cameraShake(0.3);
          const left = this.towers.filter(x => x.state !== "online").length;
          this.hud.toast("RELAY ONLINE", left ? `${left} relay${left > 1 ? "s" : ""} remain` : "All relays online — breach the Spire", 5);
          this.dropLoot(new THREE.Vector3(t.plaza.x, 2, t.plaza.z + 4), 12, true, true);
          this.writeSave();
        }
      }
    }
    if (!uplinking) this.hud.uplinkProgress(false);
    this.input.setButtonVisible("interact", !!nearTower && !uplinking || this.nearBench());
    if (nearTower && !uplinking) {
      if (!this.hintFlags.has(nearTower.plaza.name)) { this.hintFlags.add(nearTower.plaza.name); this.hud.hint(this.input.touch ? "Tap USE to start the uplink" : "Press E to start the uplink", 4); }
      if (this.input.take("interact")) {
        const n = this.towers.filter(x => x.state === "online").length + 1;
        setTowerState(nearTower, "uplinking");
        nearTower.progress = 0; nearTower.waveT = 1.5;
        track("relay_started", { n, t_b: secondsSinceWake() });
        audio.play("alarm");
        this.hud.toast("UPLINK STARTED", "The Overseer knows you're here. Hold the relay!", 4);
      }
    } else if (this.nearBench() && this.input.take("interact")) {
      this.openBench();
      return;
    }

    // the Spire finale
    const online = this.towers.filter(t => t.state === "online").length;
    const sd = Math.hypot(this.spire.x - p.x, this.spire.z - p.z);
    if (online === this.towers.length && !this.finale.done) {
      if (!this.finale.active && sd < 22) {
        this.finale.active = true; this.finale.t = 0;
        audio.play("alarm");
        this.hud.toast("BREACHING THE SPIRE", "Survive while the broadcast uploads", 5);
      }
      if (this.finale.active) {
        if (sd < 30) this.finale.t += dt;
        this.hud.uplinkProgress(true, this.finale.t / 75, sd < 30 ? "BROADCASTING — SURVIVE" : "TOO FAR — RETURN TO THE SPIRE");
        if (Math.floor(this.finale.t / 6) !== Math.floor((this.finale.t - dt) / 6)) {
          const sp = new THREE.Vector3(this.spire.x, 0, this.spire.z);
          for (let i = 0; i < 4; i++) { const r = Math.random(); const e = this.spawnAround(r < 0.35 ? "drone" : r < 0.55 ? "seeker" : "rogue", 24, 38, sp); if (e) e.alert = true; }
          if (Math.floor(this.finale.t / 6) % 3 === 0) { const e = this.spawnAround("enforcer", 26, 36, sp); if (e) e.alert = true; }
        }
        if (this.finale.t >= 75) {
          this.finale = { t: 0, active: false, done: true };
          this.save.won = true;
          this.writeSave();
          track("victory", { t_b: secondsSinceWake() });
          if (this.runOpen) {
            this.runOpen = false;
            track("run_end", { end: "victory", cause: null });
          }
          for (const e of this.enemies) if (e.alive) e.hit(9999, e.pos, this);
          this.city.beacons.color.setRGB(0.2, 0.9, 1).multiplyScalar(3);
          this.mode = "victory";
          document.exitPointerLock?.();
          this.input.showTouch(false);
          this.screens.victory(`${this.kills} hostiles scrapped · ${this.player.scrap} scrap · ${Math.floor(this.time / 60)} min`, () => this.resume());
        }
      }
    }

    // objective text
    let obj: string;
    if (this.finale.done) obj = "The city is listening. <em>Explore freely.</em>";
    else if (online === this.towers.length) obj = `Breach <em>The Spire</em> · ${Math.round(sd)}m`;
    else {
      const next = this.towers.filter(t => t.state !== "online").sort((a, b) => Math.hypot(a.plaza.x - p.x, a.plaza.z - p.z) - Math.hypot(b.plaza.x - p.x, b.plaza.z - p.z))[0];
      obj = `Reactivate relays <em>${online}/${this.towers.length}</em> · nearest ${Math.round(Math.hypot(next.plaza.x - p.x, next.plaza.z - p.z))}m`;
      if (this.player.battery < 25) obj = `<em style="color:#f4c542">Battery low</em> — find cells or a safehouse`;
    }
    this.hud.objective(obj);
  }

  private unstick(dt: number) {
    const pl = this.player, s = this.stuck;
    const pushing = Math.hypot(this.input.moveX, this.input.moveY) > 0.5 && this.mode === "play" && pl.alive;
    const moved = s.last.distanceTo(pl.pos);
    s.last.copy(pl.pos);
    if (!pushing || moved > dt * 0.8) { s.t = 0; return; }
    s.t += dt;
    if (s.t < 1.4) return;
    s.t = 0;
    for (let rad = 1; rad <= 8; rad += 1) for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const p = new THREE.Vector3(pl.pos.x + Math.cos(a) * rad, 0, pl.pos.z + Math.sin(a) * rad);
      const t = p.clone();
      this.col.resolve(t, 0.5, 1.6, 0.3);
      if (t.distanceTo(p) < 0.01) { pl.pos.copy(p); return; }
    }
  }

  private nearBench() {
    const p = this.player.pos;
    return this.safehouses.some(s => Math.hypot(s.plaza.x - 1.5 - p.x, s.plaza.z - 3 - p.z) < 3.2);
  }

  // ================================================================ loop

  private updateLoot(dt: number) {
    const pp = this.player.pos.clone().setY(this.player.pos.y + 0.8);
    for (const l of this.loot) {
      if (!l.alive) continue;
      l.t += dt;
      const d = l.mesh.position.distanceTo(pp);
      if (d < 4.5 * this.prog.mods.magnet && this.player.alive && l.t > 0.4) {
        l.vel.lerp(pp.clone().sub(l.mesh.position).normalize().multiplyScalar(14), 1 - Math.exp(-8 * dt));
      } else {
        l.vel.y -= 18 * dt;
        l.vel.x *= Math.exp(-2 * dt); l.vel.z *= Math.exp(-2 * dt);
      }
      l.mesh.position.addScaledVector(l.vel, dt);
      if (l.mesh.position.y < 0.25) { l.mesh.position.y = 0.25; l.vel.y = Math.abs(l.vel.y) * 0.3; }
      l.mesh.rotation.y += dt * 3; l.mesh.rotation.x += dt * 1.3;
      if (d < 0.8) {
        l.alive = false;
        this.scene.remove(l.mesh);
        if (l.kind === "scrap") {
          this.prog.scrapCarry += l.amount * this.prog.mods.scrap;
          const n = Math.floor(this.prog.scrapCarry);
          this.prog.scrapCarry -= n;
          this.player.scrap += n;
          audio.play("pickup");
          this.payBounties(this.prog.bounty("scrap", n));
        }
        if (l.kind === "battery") { this.player.battery = Math.min(this.player.maxBattery, this.player.battery + l.amount); audio.play("battery"); }
        if (l.kind === "repair") { this.player.hp = Math.min(this.player.maxHp, this.player.hp + l.amount); audio.play("repair"); }
      }
      if (l.t > 90) { l.alive = false; this.scene.remove(l.mesh); }
    }
    this.loot = this.loot.filter(l => l.alive);
    for (const c of this.caches) {
      if (!c.open) { (c.mesh.children[1] as THREE.Mesh).visible = Math.sin(this.time * 4 + c.pos.x) > 0; continue; }
      c.respawn -= dt;
      if (c.respawn <= 0 && flatDist(c.pos, this.player.pos) > 40) { c.open = false; c.hp = 20; c.mesh.visible = true; }
    }
  }

  private updateDayNight(dt: number) {
    this.dayT = (this.dayT + dt / DAY_LENGTH) % 1;
    // 0..0.55 day, 0.55..0.65 dusk, 0.65..0.92 night, 0.92..1 dawn
    const t = this.dayT;
    const night = t < 0.55 ? 0 : t < 0.65 ? (t - 0.55) / 0.1 : t < 0.92 ? 1 : 1 - (t - 0.92) / 0.08;
    const c = this.city;
    const dayFog = new THREE.Color("#7a5238"), nightFog = new THREE.Color("#1a1d2a");
    const fog = this.scene.fog as THREE.FogExp2;
    // blend toward the district the player is standing in
    const th = themeAt(this.player.pos.x, this.player.pos.z);
    const k = 1 - Math.exp(-dt * 0.8);
    this.atmo.fog.lerp(new THREE.Color(th.fog), k);
    this.atmo.light.lerp(new THREE.Color(th.light), k);
    this.atmo.density = lerp(this.atmo.density, th.fogDensity, k);
    for (const a of ["embers", "spores", "rain"] as const) this.atmo.ambient[a] = lerp(this.atmo.ambient[a], th.ambient === a ? 1 : 0, k);
    fog.color.copy(dayFog).lerp(this.atmo.fog, 0.75).lerp(nightFog.clone().lerp(this.atmo.fog, 0.3), night);
    fog.density = lerp(0.0105, 0.0135, night) * this.atmo.density;
    c.sun.intensity = lerp(2.4, 0.25, night);
    c.sun.color.set("#ffb27a").lerp(new THREE.Color("#7f9cff"), night);
    c.hemi.intensity = lerp(1.15, 0.45, night);
    c.hemi.color.copy(this.atmo.light).lerp(new THREE.Color("#46507a").lerp(this.atmo.light, 0.25), night);
    c.windows.emissiveIntensity = lerp(0.55, 1.5, night);
    c.streetLights.color.setRGB(1, 0.76, 0.48).multiplyScalar(lerp(0.6, 3.2, night));
    const sk = this.sky.mat.uniforms;
    sk.horizon.value.copy(fog.color).multiplyScalar(1.35).lerp(new THREE.Color("#2b2440").lerp(this.atmo.fog, 0.35), night);
    sk.zenith.value.set("#3b2d26").lerp(new THREE.Color("#07080d"), night);
    sk.sunColor.value.set("#ffb070").lerp(new THREE.Color("#5a6cff"), night * 0.9);
    const ang = t * Math.PI * 2;
    sk.sunDir.value.set(Math.cos(ang) * 0.7, 0.35 + Math.sin(ang) * 0.1 - night * 0.2, Math.sin(ang) * 0.7).normalize();
    sk.time.value = this.time;
    this.renderer.toneMappingExposure = lerp(1.0, 1.25, night);
    // neon flicker + beacon blink
    c.neon.opacity = 0.85 + Math.sin(this.time * 37) * 0.05 + (Math.random() < 0.01 ? -0.6 : 0);
    const blink = Math.sin(this.time * 3) > 0.6 ? 3 : 0.4;
    if (!this.finale.done) c.beacons.color.setRGB(blink, 0.08 * blink, 0.1 * blink);
    this.audioTension();
  }

  /** Smoke stacks, fires, toxic steam, plus the district's ambient particles. */
  private updateEmitters(dt: number) {
    const p = this.player.pos, cam = this.camera.position;
    const v = new THREE.Vector3(), at = new THREE.Vector3();
    const smoke = new THREE.Color(0.32, 0.29, 0.27), fire = new THREE.Color(1, 0.45, 0.1), flame = new THREE.Color(1, 0.8, 0.35), steam = new THREE.Color(0.45, 1, 0.35);
    const budget = this.quality <= 1 ? 0.5 : 1;
    for (const e of this.city.emitters) {
      const d = Math.abs(e.x - p.x) + Math.abs(e.z - p.z);
      if (d > 140) continue;
      if (e.kind === "smoke" && Math.random() < dt * 9 * budget) {
        at.set(e.x + (Math.random() - 0.5) * 1.5, e.y, e.z + (Math.random() - 0.5) * 1.5);
        v.set(1.2 + Math.random(), 2.5 + Math.random() * 1.5, 0.4);
        this.parts.emit(at, v, smoke, 0.22, 3.2 + Math.random() * 2, 6, 0.25, 0.4);
      } else if (e.kind === "fire" && d < 90) {
        if (Math.random() < dt * 30 * budget) {
          at.set(e.x + (Math.random() - 0.5) * 0.8, e.y, e.z + (Math.random() - 0.5) * 0.8);
          v.set((Math.random() - 0.5) * 0.6, 2.2 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6);
          this.parts.emit(at, v, Math.random() < 0.5 ? fire : flame, 0.9, 0.5 + Math.random() * 0.5, 0.6, 1.5, 2);
        }
        if (Math.random() < dt * 3) { at.set(e.x, e.y + 1.5, e.z); v.set(0.5, 2, 0.2); this.parts.emit(at, v, smoke, 0.15, 1.6, 3, 0.4, 0.5); }
      } else if (e.kind === "steam" && d < 70 && Math.random() < dt * 5 * budget) {
        at.set(e.x + (Math.random() - 0.5) * 2, e.y, e.z + (Math.random() - 0.5) * 2);
        v.set(0.2, 0.8 + Math.random() * 0.6, 0.1);
        this.parts.emit(at, v, steam, 0.18, 1.2 + Math.random(), 3, 0.6, 0.3);
      }
    }
    // ambient: embers rise, spores drift, rain falls
    const a = this.atmo.ambient;
    const spawn = (n: number, f: (pt: THREE.Vector3) => void) => {
      for (let i = 0; i < n; i++) { at.set(cam.x + (Math.random() - 0.5) * 40, 0, cam.z + (Math.random() - 0.5) * 40); f(at); }
    };
    if (a.embers > 0.05) spawn(Math.floor(a.embers * dt * 50 * budget + Math.random()), pt => {
      pt.y = Math.random() * 2; v.set((Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5);
      this.parts.emit(pt, v, fire, 0.9, 0.12, 3.5, 0.3, 0.4);
    });
    if (a.spores > 0.05) spawn(Math.floor(a.spores * dt * 30 * budget + Math.random()), pt => {
      pt.y = 0.5 + Math.random() * 6; v.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 0.4, (Math.random() - 0.5) * 0.5);
      this.parts.emit(pt, v, steam, 0.5, 0.14, 6, 0.1, 0);
    });
    if (a.rain > 0.05) spawn(Math.floor(a.rain * dt * 160 * budget + Math.random()), pt => {
      pt.y = 10 + Math.random() * 6; v.set(1.5, -22, 0.6);
      this.parts.emit(pt, v, new THREE.Color(0.55, 0.65, 0.75), 0.35, 0.07, 0.8, 0, -4);
    });
  }

  private audioTension() {
    const alert = this.enemies.filter(e => e.alive && e.alert).length;
    audio.setTension(clamp(alert / 5, 0, 1));
  }

  private updateCamera(dt: number) {
    const look = this.input.consumeLook();
    if (this.mode === "play") {
      const k = this.input.touch ? 0.0042 : 0.0026;
      this.yaw -= look.x * k;
      this.pitch = clamp(this.pitch - look.y * k, -0.75, 0.42);
    }
    const p = this.player.pos;
    const pivot = new THREE.Vector3(p.x, p.y + 1.55, p.z);
    const fwd = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const desired = pivot.clone().addScaledVector(fwd, -this.camDist).addScaledVector(right, 0.75).add(new THREE.Vector3(0, 0.35, 0));
    const hit = this.col.raycast(pivot, desired);
    const cam = hit < 1 ? pivot.clone().lerp(desired, Math.max(hit - 0.08, 0.1)) : desired;
    cam.y = Math.max(cam.y, 0.4);
    this.camera.position.lerp(cam, 1 - Math.exp(-25 * dt));
    if (this.shake > 0) {
      const s = this.shake * 0.25;
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(pivot.clone().addScaledVector(fwd, 10).addScaledVector(right, 0.75));
    this.camera.getWorldDirection(this.camForward);
    // keep the sun's shadow camera centred on the player
    const sun = this.city.sun;
    const sd = (this.sky.mat.uniforms.sunDir.value as THREE.Vector3);
    sun.target.position.copy(p);
    sun.position.copy(p).addScaledVector(sd.clone().setY(Math.max(sd.y, 0.45)).normalize(), 120);
    this.sky.mesh.position.copy(this.camera.position);
  }

  private updateHud(dt: number) {
    const pl = this.player;
    this.hud.setStats(pl.hp, pl.maxHp, pl.battery, pl.maxBattery, pl.scrap);
    const pr = this.prog;
    if (pr.update(dt, pl.safe)) {
      this.hud.announce(`THREAT ${"★".repeat(pr.heat)}`, "#ff5a3c");
      audio.play("alarm");
      if (pr.heat === 2) this.hud.hint("Threat rises the longer you stay out — more enemies, bigger rewards. Safehouses reset it.", 6);
      this.payBounties(pr.bounty("threat", pr.heat, undefined, true));
    }
    pr.bestCombo = Math.max(pr.bestCombo, pr.combo);
    this.hud.progress(pr.level, pr.xp / pr.xpNeeded(), pr.heat, pr.score);
    this.hud.combo(pr.combo, pr.comboMult, Math.max(pr.comboT, 0) / 3.5);
    const b = [...pr.meta.bounties].sort((x, y) => y.progress / y.goal - x.progress / x.goal)[0];
    if (b) this.hud.bounty(`<b>BOUNTY</b> ${b.text} · ${Math.min(b.progress, b.goal)}/${b.goal}`);
    if (pr.pendingLevels > 0 && this.mode === "play" && this.player.alive) this.openPerks();
    this.hud.weapon(pl.wpn.name, pl.owned.length);
    this.input.setButtonVisible("swap", pl.owned.length > 1);
    const dn = districtAt(pl.pos.x, pl.pos.z);
    if (dn !== this.district) { if (this.district) this.hud.district(dn, THEMES[dn].tag); this.district = dn; }
    this.hud.update(dt, pl.hp / pl.maxHp < 0.3);
    const t = pl.target;
    this.hud.lockOn(t ? worldToScreen(t.point, this.camera, innerWidth, innerHeight) : null);
    const markers: MapMarker[] = [];
    for (const tw of this.towers) markers.push({ x: tw.plaza.x, z: tw.plaza.z, color: tw.state === "online" ? "#46f0ff" : tw.state === "uplinking" ? "#ffb02d" : "#ff5a3c", shape: "diamond", size: 7 });
    for (const s of this.safehouses) markers.push({ x: s.plaza.x, z: s.plaza.z, color: "#4dff88", shape: "square", size: 5 });
    markers.push({ x: this.spire.x, z: this.spire.z, color: "#ff2d4a", shape: "ring", size: 9 });
    for (const c of this.caches) if (!c.open && flatDist(c.pos, pl.pos) < 70) markers.push({ x: c.pos.x, z: c.pos.z, color: "#f4c542", shape: "dot", size: 3 });
    for (const t of this.shards.trails) if (Math.hypot(t.cx - pl.pos.x, t.cz - pl.pos.z) < 70) markers.push({ x: t.cx, z: t.cz, color: "#8ff4ff", shape: "dot", size: 2.5 });
    for (const c of this.shards.cores) if (!c.taken && flatDist(c.pos, pl.pos) < 110) markers.push({ x: c.pos.x, z: c.pos.z, color: "#ffc23c", shape: "star", size: 6 });
    for (const e of this.enemies) if (e.alive && flatDist(e.pos, pl.pos) < 60) markers.push({ x: e.pos.x, z: e.pos.z, color: e.alert ? "#ff2d4a" : "#a33", shape: "dot", size: e.kind === "enforcer" ? 6 : 4 });
    this.hud.drawMap(pl.pos.x, pl.pos.z, this.yaw, markers, this.city.plazas);
    this.lastMarkers = markers;
  }

  private adaptQuality(dt: number) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    this.qualityCheckT += dt;
    if (this.qualityCheckT < 4 || this.frameTimes.length < 90) return;
    this.qualityCheckT = 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    if (avg > 1 / 38 && this.quality > 0) {
      this.quality--;
      this.applyQuality();
      this.frameTimes = [];
    }
  }

  tick = () => {
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.time += dt;
    if (this.input.take("pause")) { if (this.mode === "play") this.pause(); else if (this.mode === "pause") this.resume(); else if (this.mode === "map") this.closeMap(); }
    if (this.input.take("map")) { if (this.mode === "play") this.openMap(); else this.closeMap(); }
    const sim = this.mode === "play" || this.mode === "dead" || this.mode === "title";
    if (sim) {
      // hit-stop: a few frames of slow motion on kills sells the impact
      this.slowT = Math.max(0, this.slowT - dt);
      const simDt = this.mode === "title" ? dt * 0.4 : this.slowT > 0 ? dt * 0.25 : dt;
      if (this.mode === "title") this.yaw += dt * 0.05;
      this.updateDayNight(simDt);
      if (this.mode !== "title") {
        this.player.update(simDt, this.input, this.yaw, this.camForward, this.mode !== "play");
        this.unstick(simDt);
        for (const e of this.enemies) e.update(simDt, this, this.enemies);
        for (const e of this.enemies) if (e.removed) this.release(e);
        this.enemies = this.enemies.filter(e => !e.removed);
        this.shots.update(simDt, this.shotHit);
        this.updateLoot(simDt);
        this.updateShards(simDt);
        if (this.mode === "play") {
          this.updateObjectives(simDt);
          this.updateSpawns(simDt);
          this.updateHud(simDt);
          this.save.time += simDt;
        }
      } else this.player.mixer.update(dt);
      this.parts.update(simDt);
      this.flashes.update(simDt);
      this.ash.update(simDt, this.camera.position, this.time);
      if (this.mode !== "title") this.updateEmitters(simDt);
      this.updateCamera(dt);
    }
    if (this.mode === "play") this.adaptQuality(dt);
    if (this.bloom.enabled) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.tick);
  };
}

// keep tree-shakers honest about unused helpers
void damp;
