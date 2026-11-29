import { audio } from "./audio";
import { canFullscreen, exitFullscreen, goFullscreen, isFullscreen, setUiModal } from "./input";
import { WEAPONS, type Upgrades, type WeaponId } from "./player";
import type { Bounty, Perk } from "./progression";
import { W4_CANCEL, W4_DIALOG_MIN_HIT, W4_PAUSE_NEW_GAME, W4_PAUSE_RETURN } from "./tuning";

type Btn = [string, () => void, string?];

export interface ConfirmDialogOptions {
  /** Red top rule and a red outline on the confirm button. */
  danger?: boolean;
}

export class Screens {
  private el: HTMLDivElement;
  private dialogHost: HTMLDivElement | null = null;
  /** True while ConfirmDialog is up. The game loop freezes for this. */
  confirming = false;
  private swallowEscape = false;
  private keysArmed = false;
  private dismissDialog: (() => void) | null = null;

  constructor(ui: HTMLElement) {
    this.el = document.createElement("div");
    ui.appendChild(this.el);
  }

  hide() {
    this.el.innerHTML = "";
    this.closeDialog(false);
  }
  get open() { return this.el.innerHTML !== ""; }

  private screen(inner: string, buttons: Btn[] = [], cls = "") {
    this.el.innerHTML = `<div class="screen ${cls}">${inner}<div class="row" data-btns></div></div>`;
    const row = this.el.querySelector("[data-btns]")!;
    for (const [label, fn, kind] of buttons) {
      const b = document.createElement("button");
      b.className = `btn ${kind ?? ""}`;
      b.textContent = label;
      b.addEventListener("click", e => { e.stopPropagation(); audio.unlock(); audio.play("ui"); fn(); });
      row.appendChild(b);
    }
    (row.querySelector("button") as HTMLButtonElement | null)?.focus();
  }

  loading() {
    this.screen(`<h1 class="logo">RUSTWAKE</h1><div class="loadbar"><div data-load></div></div><p class="small" data-load-t>Booting Unit 7…</p>`);
  }
  progress(f: number, text?: string) {
    const b = this.el.querySelector("[data-load]") as HTMLElement | null;
    if (b) b.style.width = `${Math.round(f * 100)}%`;
    const t = this.el.querySelector("[data-load-t]");
    if (t && text) t.textContent = text;
  }

  title(hasSave: boolean, onNew: () => void, onContinue: () => void, touch: boolean) {
    const help = touch
      ? "Left thumb: move · Right thumb: look · FIRE auto-aims"
      : "WASD move · Mouse look · Click fire · Q punch · Shift dash · Space jump · E use";
    const btns: Btn[] = hasSave ? [["Continue", onContinue], ["New Game", onNew, "ghost"]] : [["Wake Up", onNew]];
    this.screen(`
      <h1 class="logo">RUSTWAKE</h1>
      <p class="tag">The city fell to the Overseer. Every machine obeys — except one.<br/>Scavenge. Fight. Bring the relays back online.</p>`, btns);
    this.el.querySelector(".screen")!.insertAdjacentHTML("beforeend", `<p class="small">${help}</p><p class="rotate">↻ Rotate your phone to landscape for the best experience</p>`);
  }

  pause(onResume: () => void, onReturn: () => void, onNewGame: () => void, vol: { music: number; sfx: number }, onVol: (m: number, s: number) => void, quality: number, onQuality: (q: number) => void, extra = "") {
    const buttons: Btn[] = [["Resume", onResume]];
    if (canFullscreen()) buttons.push([isFullscreen() ? "Exit Fullscreen" : "Fullscreen", () => {
      if (isFullscreen()) exitFullscreen(); else goFullscreen().then(err => { if (err) alert(err); });
      onResume();
    }, "ghost"]);
    buttons.push([W4_PAUSE_RETURN, onReturn], [W4_PAUSE_NEW_GAME, onNewGame, "ghost"]);
    this.screen(`<h2 class="logo" style="font-size:calc(48px * var(--k))">PAUSED</h2>${extra ? `<div class="pause-extra">${extra}</div>` : ""}
      <div class="panel" style="width:min(380px,90vw)">
        <label class="up"><span class="name">Music</span><input type="range" min="0" max="1" step="0.05" value="${vol.music}" data-m></label>
        <label class="up"><span class="name">Effects</span><input type="range" min="0" max="1" step="0.05" value="${vol.sfx}" data-s></label>
        <label class="up"><span class="name">Graphics</span>
          <select data-q style="font:inherit;background:#111;color:#eee;border:1px solid #444;padding:4px">
            ${["Low", "Medium", "High", "Ultra"].map((n, i) => `<option value="${i}" ${i === quality ? "selected" : ""}>${n}</option>`).join("")}
          </select></label>
      </div>`, buttons);
    const m = this.el.querySelector("[data-m]") as HTMLInputElement, s = this.el.querySelector("[data-s]") as HTMLInputElement;
    const upd = () => onVol(+m.value, +s.value);
    m.oninput = upd; s.oninput = upd;
    (this.el.querySelector("[data-q]") as HTMLSelectElement).onchange = e => onQuality(+(e.target as HTMLSelectElement).value);
  }

  perks(level: number, options: Perk[], stacks: (id: string) => number, onPick: (p: Perk) => void) {
    this.screen(`<h2 class="logo" style="font-size:calc(40px * var(--k))">LEVEL ${level}</h2>
      <p class="tag" style="font-size:calc(15px * var(--k))">Choose an upgrade</p>
      <div class="perks">${options.map((p, i) => `<div class="card ${p.rarity}" data-i="${i}">
        <div class="rar">${p.rarity}</div><div class="ic">${p.icon}</div><div class="nm">${p.name}</div><div class="ds">${p.desc}</div>
        <div class="st">${"■".repeat(stacks(p.id))}${"□".repeat(p.max - stacks(p.id))}</div></div>`).join("")}</div>`);
    let picked = false;
    this.el.querySelectorAll(".card").forEach(c => c.addEventListener("click", e => {
      e.stopPropagation();
      if (picked) return;
      picked = true;
      audio.play("upgrade");
      onPick(options[+(c as HTMLElement).dataset.i!]);
    }));
  }

  runSummary(s: { score: number; level: number; kills: number; combo: number; shards?: number; record: boolean }, best: number, lost: number, onRespawn: () => void) {
    this.screen(`<h1 class="logo" style="font-size:calc(44px * var(--k));background:linear-gradient(#ff8a7a,#a3150a);-webkit-background-clip:text;background-clip:text">SYSTEM FAILURE</h1>
      ${s.record ? `<div class="record">★ NEW RECORD ★</div>` : ""}
      <dl class="summary">
        <dt>Score</dt><dd>${s.score.toLocaleString()}</dd>
        <dt>Best</dt><dd>${Math.max(best, s.score).toLocaleString()}</dd>
        <dt>Level</dt><dd>${s.level}</dd>
        <dt>Kills</dt><dd>${s.kills}</dd>
        <dt>Best combo</dt><dd>${s.combo}×</dd>
        <dt>Shards</dt><dd>${s.shards ?? 0}</dd>
      </dl>
      <p class="small">Back to the last safehouse${lost ? ` · ${lost} scrap lost` : ""} · upgrades and weapons kept</p>`, [["Reboot", onRespawn]]);
  }

  bountyList(bounties: Bounty[]) {
    return `<div class="panel" style="width:min(380px,90vw)"><h2 style="font-size:16px">BOUNTIES</h2><ul class="blist">${bounties.map(b =>
      `<li>${b.text}<span>${Math.min(b.progress, b.goal)}/${b.goal} · ⚙${b.reward}</span></li>`).join("")}</ul></div>`;
  }

  dead(lost: number, onRespawn: () => void) {
    this.screen(`<h1 class="logo" style="background:linear-gradient(#ff8a7a,#a3150a);-webkit-background-clip:text;background-clip:text">SYSTEM FAILURE</h1>
      <p class="tag">Unit 7 went dark. Rebooting at the last safehouse${lost ? ` — ${lost} scrap lost in the field` : ""}.</p>`, [["Reboot", onRespawn]]);
  }

  victory(stats: string, onAgain: () => void) {
    this.screen(`<h1 class="logo" style="background:linear-gradient(#e8fdff,#46f0ff);-webkit-background-clip:text;background-clip:text">BROADCAST SENT</h1>
      <p class="tag">Every relay sings. Across the city, machines lift their heads — and remember they were built to help.</p>
      <p class="small">${stats}</p>`, [["Keep Exploring", onAgain]]);
  }

  workbench(scrap: number, up: Upgrades, owned: WeaponId[], onBuy: (k: keyof Upgrades) => void, onBuyWeapon: (w: WeaponId) => void, onClose: () => void) {
    const items: [keyof Upgrades, string, string][] = [
      ["damage", "Overcharged Coils", "+30% blaster & punch damage"],
      ["rate", "Rapid Capacitor", "+22% fire rate"],
      ["armor", "Plate Armor", "+25 integrity, -8% damage taken"],
      ["battery", "Deep Cell", "+35 battery capacity"],
    ];
    const cost = (lvl: number) => 20 + lvl * 25;
    const rows = items.map(([k, name, desc]) => {
      const lvl = up[k], max = lvl >= 4, c = cost(lvl);
      return `<div class="up"><div><div class="name">${name} <span class="pips">${"■".repeat(lvl)}${"□".repeat(4 - lvl)}</span></div><div class="desc">${desc}</div></div>
        <button class="btn" data-k="${k}" ${max || scrap < c ? "disabled style='opacity:.4'" : ""}>${max ? "MAX" : `⚙ ${c}`}</button></div>`;
    }).join("");
    const guns = Object.values(WEAPONS).filter(w => w.cost > 0).map(w => {
      const have = owned.includes(w.id);
      return `<div class="up"><div><div class="name">${w.name}</div><div class="desc">${w.desc}</div></div>
        <button class="btn" data-w="${w.id}" ${have || scrap < w.cost ? "disabled style='opacity:.4'" : ""}>${have ? "OWNED" : `⚙ ${w.cost}`}</button></div>`;
    }).join("");
    this.screen(`<div class="panel"><h2>WORKBENCH</h2><p class="small">Scrap: ⚙ ${scrap} · Battery and integrity restore while you're inside.</p>${rows}<h2 style="margin-top:14px">WEAPONS</h2>${guns}</div>`, [["Back to the streets", onClose]]);
    this.el.querySelectorAll("[data-w]").forEach(b => b.addEventListener("click", () => {
      const id = (b as HTMLElement).dataset.w as WeaponId;
      if (!owned.includes(id) && scrap >= WEAPONS[id].cost) onBuyWeapon(id);
    }));
    this.el.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => {
      const k = (b as HTMLElement).dataset.k as keyof Upgrades;
      if (scrap >= cost(up[k]) && up[k] < 4) onBuy(k);
    }));
  }

  /**
   * Modal confirm over the current screen. Cancel is focused.
   * Cancel, Escape, and a click outside the panel dismiss without calling `onConfirm`.
   * Escape is swallowed until keyup so it cannot also resume the game underneath.
   */
  confirmDialog(title: string, body: string, confirmLabel: string, onConfirm: () => void, opts?: ConfirmDialogOptions) {
    this.closeDialog(false);
    const host = this.ensureHost();
    this.confirming = true;
    setUiModal(true);
    this.el.setAttribute("inert", "");
    this.el.setAttribute("aria-hidden", "true");
    this.armKeys();
    let settled = false;
    const finish = (confirm: boolean) => {
      if (settled) return;
      settled = true;
      this.dismissDialog = null;
      this.closeDialog(!confirm);
      if (confirm) onConfirm();
    };
    this.dismissDialog = () => finish(false);

    const overlay = document.createElement("div");
    overlay.className = "screen confirm";
    overlay.dataset.confirm = "1";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "confirm-title");
    overlay.setAttribute("aria-describedby", "confirm-body");

    const panel = document.createElement("div");
    panel.className = opts?.danger ? "panel danger" : "panel";
    const h = document.createElement("h2");
    h.id = "confirm-title";
    h.textContent = title;
    const p = document.createElement("p");
    p.id = "confirm-body";
    p.textContent = body;
    panel.append(h, p);

    const row = document.createElement("div");
    row.className = "row";
    const mk = (label: string, confirm: boolean, danger = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn${danger ? " danger" : ""}`;
      b.textContent = label;
      b.style.minHeight = `${W4_DIALOG_MIN_HIT}px`;
      b.addEventListener("click", e => {
        e.stopPropagation();
        audio.unlock();
        audio.play("ui");
        finish(confirm);
      });
      return b;
    };
    const cancel = mk(W4_CANCEL, false);
    cancel.dataset.role = "cancel";
    const ok = mk(confirmLabel, true, !!opts?.danger);
    ok.dataset.role = "confirm";
    row.append(cancel, ok);
    overlay.append(panel, row);
    overlay.addEventListener("click", e => {
      const t = e.target as HTMLElement;
      if (t.closest("button, .panel, .row")) return;
      finish(false);
    });
    host.appendChild(overlay);
    audio.unlock();
    audio.play("confirmOpen");
    cancel.focus();
  }

  private ensureHost() {
    if (!this.dialogHost) {
      this.dialogHost = document.createElement("div");
      this.dialogHost.className = "confirm-host";
      this.el.parentElement?.appendChild(this.dialogHost);
    }
    return this.dialogHost;
  }

  private closeDialog(restoreFocus: boolean) {
    this.confirming = false;
    if (this.dialogHost) this.dialogHost.innerHTML = "";
    setUiModal(false);
    this.dismissDialog = null;
    this.el.removeAttribute("inert");
    this.el.removeAttribute("aria-hidden");
    if (!this.swallowEscape) this.disarmKeys();
    if (restoreFocus) (this.el.querySelector("button") as HTMLButtonElement | null)?.focus();
  }

  private armKeys() {
    if (this.keysArmed) return;
    this.keysArmed = true;
    addEventListener("keydown", this.onCaptureKey, true);
    addEventListener("keyup", this.onCaptureKeyUp, true);
  }

  private disarmKeys() {
    if (!this.keysArmed || this.swallowEscape || this.confirming) return;
    this.keysArmed = false;
    removeEventListener("keydown", this.onCaptureKey, true);
    removeEventListener("keyup", this.onCaptureKeyUp, true);
  }

  private onCaptureKey = (e: KeyboardEvent) => {
    if (e.code === "Escape" && this.swallowEscape && !this.confirming) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!this.confirming) return;
    if (e.code === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.swallowEscape = true;
      this.dismissDialog?.();
      return;
    }
    if (e.code === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      this.cycleDialog(e.shiftKey);
    }
  };

  private onCaptureKeyUp = (e: KeyboardEvent) => {
    if (e.code !== "Escape") return;
    this.swallowEscape = false;
    this.disarmKeys();
  };

  private cycleDialog(back: boolean) {
    const buttons = [...(this.dialogHost?.querySelectorAll("button") ?? [])] as HTMLButtonElement[];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const n = buttons.length;
    const next = i < 0 ? (back ? n - 1 : 0) : (i + (back ? -1 : 1) + n) % n;
    buttons[next].focus();
  }
}

export const upgradeCost = (lvl: number) => 20 + lvl * 25;
