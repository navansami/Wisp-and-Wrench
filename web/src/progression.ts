/**
 * The "one more run" layer: XP & level-up perks (reset each life), kill combos,
 * threat level, rotating bounties and lifetime records (persisted).
 */
import type { EnemyKind } from "./enemies";

// ------------------------------------------------------------------ perks

export interface Mods {
  dmg: number; rate: number; crit: number; drain: number; hp: number; dashCd: number;
  magnet: number; scrap: number; punch: number; leech: number; chain: number; volatile: number;
}
export const baseMods = (): Mods => ({ dmg: 1, rate: 1, crit: 0, drain: 1, hp: 0, dashCd: 1, magnet: 1, scrap: 1, punch: 1, leech: 0, chain: 0, volatile: 0 });

export interface Perk { id: string; name: string; icon: string; desc: string; max: number; rarity: "common" | "rare" | "epic"; apply: (m: Mods) => void }

export const PERKS: Perk[] = [
  { id: "hollow", name: "Hollow Points", icon: "✦", desc: "+20% weapon damage", max: 5, rarity: "common", apply: m => { m.dmg += 0.2; } },
  { id: "overclock", name: "Overclock", icon: "⚡", desc: "+15% fire rate", max: 5, rarity: "common", apply: m => { m.rate += 0.15; } },
  { id: "frame", name: "Reinforced Frame", icon: "⛨", desc: "+25 max integrity, fully repaired", max: 5, rarity: "common", apply: m => { m.hp += 25; } },
  { id: "cells", name: "Efficient Cells", icon: "▮", desc: "Battery drains 20% slower", max: 3, rarity: "common", apply: m => { m.drain *= 0.8; } },
  { id: "magnet", name: "Magnet Coil", icon: "◎", desc: "Pull loot from 60% further away", max: 2, rarity: "common", apply: m => { m.magnet += 0.6; } },
  { id: "scavenger", name: "Scavenger", icon: "⚙", desc: "+35% scrap from every pickup", max: 3, rarity: "common", apply: m => { m.scrap += 0.35; } },
  { id: "crit", name: "Critical Systems", icon: "✷", desc: "+10% chance for 2.5× critical hits", max: 4, rarity: "rare", apply: m => { m.crit += 0.1; } },
  { id: "fist", name: "Thunder Fist", icon: "✊", desc: "+60% punch damage", max: 3, rarity: "rare", apply: m => { m.punch += 0.6; } },
  { id: "afterburner", name: "Afterburner", icon: "»", desc: "Dash recharges 30% faster", max: 2, rarity: "rare", apply: m => { m.dashCd *= 0.7; } },
  { id: "leech", name: "Leech Protocol", icon: "♥", desc: "Every kill repairs 4 integrity", max: 3, rarity: "rare", apply: m => { m.leech += 4; } },
  { id: "chain", name: "Static Discharge", icon: "ϟ", desc: "Hits can arc lightning to a nearby enemy", max: 3, rarity: "epic", apply: m => { m.chain += 1; } },
  { id: "volatile", name: "Volatile Rounds", icon: "✺", desc: "Enemies you kill explode, hurting others", max: 2, rarity: "epic", apply: m => { m.volatile += 1; } },
];

// ------------------------------------------------------------------ bounties

export type BountyType = "kill" | "punch" | "blast" | "combo" | "elite" | "scrap" | "relay" | "threat" | "shards" | "core" | "trail";
export interface Bounty { type: BountyType; kind?: EnemyKind; goal: number; progress: number; reward: number; text: string }

const KIND_NAMES: Record<EnemyKind, string> = { rogue: "rogue units", drone: "drones", seeker: "seekers", enforcer: "Enforcers" };

export function makeBounty(level: number, exclude: BountyType[] = []): Bounty {
  const pool: (() => Bounty)[] = [
    () => { const kind = (["rogue", "drone", "seeker"] as EnemyKind[])[Math.floor(Math.random() * 3)]; const goal = 8 + Math.floor(Math.random() * 8) + level; return { type: "kill", kind, goal, progress: 0, reward: 30 + goal * 2, text: `Scrap ${goal} ${KIND_NAMES[kind]}` }; },
    () => { const goal = 2 + Math.floor(Math.random() * 2); return { type: "kill", kind: "enforcer", goal, progress: 0, reward: 80 + goal * 20, text: `Bring down ${goal} Enforcers` }; },
    () => { const goal = 4 + Math.floor(Math.random() * 4); return { type: "punch", goal, progress: 0, reward: 45 + goal * 4, text: `Finish ${goal} enemies with a punch` }; },
    () => { const goal = 5 + Math.floor(Math.random() * 6); return { type: "blast", goal, progress: 0, reward: 40 + goal * 4, text: `Kill ${goal} enemies with explosions` }; },
    () => { const goal = [8, 10, 12, 15][Math.floor(Math.random() * 4)]; return { type: "combo", goal, progress: 0, reward: 30 + goal * 5, text: `Reach a ${goal}× combo` }; },
    () => { const goal = 2 + Math.floor(Math.random() * 3); return { type: "elite", goal, progress: 0, reward: 60 + goal * 20, text: `Destroy ${goal} gold elites` }; },
    () => { const goal = 60 + Math.floor(Math.random() * 6) * 20; return { type: "scrap", goal, progress: 0, reward: Math.round(goal * 0.5), text: `Collect ${goal} scrap` }; },
    () => ({ type: "relay", goal: 1, progress: 0, reward: 70, text: "Bring a relay online" }),
    () => { const goal = 80 + Math.floor(Math.random() * 6) * 20; return { type: "shards", goal, progress: 0, reward: 30 + Math.round(goal * 0.4), text: `Collect ${goal} shards` }; },
    () => { const goal = 3 + Math.floor(Math.random() * 4); return { type: "trail", goal, progress: 0, reward: 35 + goal * 10, text: `Clear ${goal} full shard trails` }; },
    () => ({ type: "core", goal: 1, progress: 0, reward: 90, text: "Find a gold Prime Core" }),
    () => { const goal = 3 + Math.floor(Math.random() * 2); return { type: "threat", goal, progress: 0, reward: 50 + goal * 20, text: `Survive to Threat ${"★".repeat(goal)}` }; },
  ];
  for (let i = 0; i < 20; i++) {
    const b = pool[Math.floor(Math.random() * pool.length)]();
    if (!exclude.includes(b.type)) return b;
  }
  return pool[0]();
}

// ------------------------------------------------------------------ progression

const META_KEY = "rustwake-meta-v1";
export interface Meta { bestScore: number; bestCombo: number; bestLevel: number; totalKills: number; runs: number; bounties: Bounty[]; cores: string[]; totalShards: number }

/** How a life ended. W8 records "abandon" on Best Runs when Return to safehouse confirms. */
export type RunEnd = "death" | "abandon";
export interface RunSummary {
  score: number; level: number; kills: number; combo: number; shards: number;
  perks: [string, number][]; record: boolean; end: RunEnd;
}

export const SCORE: Record<EnemyKind, number> = { rogue: 100, drone: 90, seeker: 60, enforcer: 650 };
export const XP: Record<EnemyKind, number> = { rogue: 12, drone: 11, seeker: 7, enforcer: 70 };
export const COMBO_CALLS: [number, string][] = [[5, "KILLING SPREE"], [10, "RAMPAGE"], [15, "UNSTOPPABLE"], [25, "MACHINE GOD"], [40, "OVERSEER'S NIGHTMARE"]];

export class Progression {
  // per-life (run) state
  level = 1;
  xp = 0;
  score = 0;
  runKills = 0;
  combo = 0;
  comboT = 0;
  bestCombo = 0;
  perks = new Map<string, number>();
  mods = baseMods();
  pendingLevels = 0;
  heat = 1;
  heatT = 0;
  heatKills = 0;
  scrapCarry = 0;
  runShards = 0;
  streak = 0;
  streakT = 0;
  /** Last life, including `end: "abandon"` for Return to safehouse. W8 persists this; nothing writes `rustwake-runs-v1` yet. */
  lastSummary: RunSummary | null = null;
  meta: Meta;

  constructor() {
    const fresh: Meta = { bestScore: 0, bestCombo: 0, bestLevel: 1, totalKills: 0, runs: 0, bounties: [], cores: [], totalShards: 0 };
    try { this.meta = { ...fresh, ...JSON.parse(localStorage.getItem(META_KEY) || "{}") }; } catch { this.meta = fresh; }
    while (this.meta.bounties.length < 3) this.meta.bounties.push(makeBounty(1, this.meta.bounties.map(b => b.type)));
  }

  saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(this.meta)); } catch { /* ignore */ } }

  xpNeeded(level = this.level) { return Math.round(60 + 38 * Math.pow(level - 1, 1.3)); }
  get comboMult() { return Math.min(5, 1 + Math.floor(this.combo / 3) * 0.5); }
  get heatMult() { return 1 + (this.heat - 1) * 0.25; }

  /** Returns score gained and a combo call-out (if one was crossed). */
  kill(kind: EnemyKind, elite: boolean) {
    this.combo++;
    this.comboT = 3.5;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.runKills++;
    this.heatKills++;
    this.meta.totalKills++;
    const gained = Math.round(SCORE[kind] * (elite ? 3 : 1) * this.comboMult * this.heatMult);
    this.score += gained;
    this.addXp(XP[kind] * (elite ? 3 : 1));
    const call = COMBO_CALLS.find(([n]) => n === this.combo)?.[1] ?? null;
    return { gained, call };
  }

  /** A shard picked up: returns points gained. Quick pickups build a streak that's worth more. */
  shard(prime: boolean) {
    this.streak = this.streakT > 0 ? this.streak + 1 : 1;
    this.streakT = 1.6;
    this.runShards++;
    this.meta.totalShards++;
    const base = prime ? 250 : 10;
    const gained = Math.round(base * (1 + Math.min(this.streak, 30) * 0.1) * this.heatMult);
    this.score += gained;
    this.addXp(prime ? 12 : 1);
    return gained;
  }

  /** Bonus points (trail cleared, cores...). */
  bonus(points: number, xp = 0) {
    const gained = Math.round(points * this.heatMult);
    this.score += gained;
    if (xp) this.addXp(xp);
    return gained;
  }

  addXp(n: number) {
    this.xp += n;
    while (this.xp >= this.xpNeeded()) {
      this.xp -= this.xpNeeded();
      this.level++;
      this.pendingLevels++;
    }
  }

  /** Three distinct perk options, weighted toward commons. */
  rollPerks(): Perk[] {
    const avail = PERKS.filter(p => (this.perks.get(p.id) ?? 0) < p.max);
    const weight = (p: Perk) => p.rarity === "common" ? 6 : p.rarity === "rare" ? 3 : 1.4;
    const out: Perk[] = [];
    while (out.length < 3 && avail.length) {
      const total = avail.reduce((a, p) => a + weight(p), 0);
      let r = Math.random() * total;
      const i = avail.findIndex(p => (r -= weight(p)) <= 0);
      out.push(avail.splice(Math.max(i, 0), 1)[0]);
    }
    return out;
  }

  takePerk(p: Perk) {
    this.perks.set(p.id, (this.perks.get(p.id) ?? 0) + 1);
    p.apply(this.mods);
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
  }

  update(dt: number, safe: boolean) {
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.streakT > 0) { this.streakT -= dt; if (this.streakT <= 0) this.streak = 0; }
    if (safe) { this.heatT = 0; this.heatKills = 0; }
    else this.heatT += dt;
    const prev = this.heat;
    this.heat = Math.min(5, 1 + Math.floor(this.heatT / 70) + Math.floor(this.heatKills / 30));
    return this.heat > prev;
  }

  /** Advance bounties; returns the ones just completed (already replaced). */
  bounty(type: BountyType, amount = 1, kind?: EnemyKind, absolute = false): Bounty[] {
    const done: Bounty[] = [];
    this.meta.bounties.forEach((b, i) => {
      if (b.type !== type || (b.kind && b.kind !== kind)) return;
      b.progress = absolute ? Math.max(b.progress, amount) : b.progress + amount;
      if (b.progress >= b.goal) {
        done.push(b);
        this.meta.bounties[i] = makeBounty(this.level, this.meta.bounties.map(x => x.type));
      }
    });
    if (done.length) this.saveMeta();
    return done;
  }

  /**
   * Drop the current life (level, perks, combo, score, and the rest of the run).
   * Does not write `rustwake-meta-v1` and does not record a Best Run.
   */
  resetLife() {
    this.level = 1; this.xp = 0; this.score = 0; this.runKills = 0; this.combo = 0; this.comboT = 0; this.bestCombo = 0; this.runShards = 0; this.streak = 0; this.streakT = 0;
    this.perks.clear(); this.mods = baseMods(); this.pendingLevels = 0; this.heat = 1; this.heatT = 0; this.heatKills = 0;
  }

  /** End of a life: record bests, return the summary, reset the run. */
  endRun(end: RunEnd = "death") {
    const summary: RunSummary = { score: this.score, level: this.level, kills: this.runKills, combo: this.bestCombo, shards: this.runShards, perks: [...this.perks.entries()], record: this.score > this.meta.bestScore && this.score > 0, end };
    this.lastSummary = summary;
    this.meta.bestScore = Math.max(this.meta.bestScore, this.score);
    this.meta.bestCombo = Math.max(this.meta.bestCombo, this.bestCombo);
    this.meta.bestLevel = Math.max(this.meta.bestLevel, this.level);
    this.meta.runs++;
    this.saveMeta();
    this.resetLife();
    return summary;
  }
}
