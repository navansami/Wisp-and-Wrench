import { audio } from "./audio";
import { WEAPONS, type Upgrades, type WeaponId } from "./player";

type Btn = [string, () => void, string?];

export class Screens {
  private el: HTMLDivElement;
  constructor(ui: HTMLElement) {
    this.el = document.createElement("div");
    ui.appendChild(this.el);
  }

  hide() { this.el.innerHTML = ""; }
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

  pause(onResume: () => void, onRestart: () => void, vol: { music: number; sfx: number }, onVol: (m: number, s: number) => void, quality: number, onQuality: (q: number) => void) {
    this.screen(`<h2 class="logo" style="font-size:48px">PAUSED</h2>
      <div class="panel" style="width:min(380px,90vw)">
        <label class="up"><span class="name">Music</span><input type="range" min="0" max="1" step="0.05" value="${vol.music}" data-m></label>
        <label class="up"><span class="name">Effects</span><input type="range" min="0" max="1" step="0.05" value="${vol.sfx}" data-s></label>
        <label class="up"><span class="name">Graphics</span>
          <select data-q style="font:inherit;background:#111;color:#eee;border:1px solid #444;padding:4px">
            ${["Low", "Medium", "High", "Ultra"].map((n, i) => `<option value="${i}" ${i === quality ? "selected" : ""}>${n}</option>`).join("")}
          </select></label>
      </div>`, [["Resume", onResume], ...(document.documentElement.requestFullscreen ? [[document.fullscreenElement ? "Exit Fullscreen" : "Fullscreen", () => {
        if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
        onResume();
      }, "ghost"] as Btn] : []), ["Restart", onRestart, "ghost"]]);
    const m = this.el.querySelector("[data-m]") as HTMLInputElement, s = this.el.querySelector("[data-s]") as HTMLInputElement;
    const upd = () => onVol(+m.value, +s.value);
    m.oninput = upd; s.oninput = upd;
    (this.el.querySelector("[data-q]") as HTMLSelectElement).onchange = e => onQuality(+(e.target as HTMLSelectElement).value);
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
}

export const upgradeCost = (lvl: number) => 20 + lvl * 25;
