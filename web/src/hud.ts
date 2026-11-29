import * as THREE from "three";
import { DISTRICTS, HALF, type Plaza } from "./city";

export interface MapMarker { x: number; z: number; color: string; shape: "dot" | "diamond" | "square" | "ring" | "star"; size?: number }

export class Hud {
  el: HTMLDivElement;
  private hp: HTMLElement; private hpLag: HTMLElement;
  private bat: HTMLElement;
  private hpText: HTMLElement; private batText: HTMLElement;
  private scrap: HTMLElement;
  private obj: HTMLElement;
  private toastEl: HTMLElement;
  private hintEl: HTMLElement;
  private vign: HTMLElement;
  private lock: HTMLElement;
  private uplink: HTMLElement; private uplinkBar: HTMLElement; private uplinkLabel: HTMLElement;
  private map: HTMLCanvasElement; private mctx: CanvasRenderingContext2D;
  private cross!: HTMLElement;
  private districtEl!: HTMLElement;
  private weaponEl!: HTMLElement;
  private districtTimer = 0;
  private hitT = 0;
  mapEl: HTMLDivElement;
  private mapCanvas: HTMLCanvasElement;
  private xpEl!: HTMLElement; private lvEl!: HTMLElement; private threatEl!: HTMLElement;
  private comboEl!: HTMLElement; private announceEl!: HTMLElement; private bountyEl!: HTMLElement; private scoreEl!: HTMLElement; private popsEl!: HTMLElement;
  private toastTimer = 0;
  private hintTimer = 0;
  private hurtLevel = 0;

  constructor(ui: HTMLElement, private minimapBase: HTMLCanvasElement) {
    this.el = document.createElement("div");
    this.el.id = "hud";
    this.el.innerHTML = `
      <div class="bars">
        <div class="barlabel"><span>INTEGRITY</span><span data-hp-t></span></div>
        <div class="bar hp"><b data-hp-lag></b><i data-hp></i></div>
        <div class="barlabel"><span>BATTERY</span><span data-bat-t></span></div>
        <div class="bar bat"><i data-bat></i></div>
        <div class="barlabel"><span data-lv>LV 1</span><span data-threat class="threat">★</span></div>
        <div class="bar xp"><i data-xp></i></div>
        <div class="scrap">⚙ <span data-scrap>0</span></div>
      </div>
      <div class="objective" data-obj></div>
      <canvas id="minimap" width="300" height="300"></canvas>
      <div class="crosshair" data-cross></div>
      <div class="district" data-district style="opacity:0"></div>
      <div class="weapon" data-weapon></div>
      <div class="lockon" data-lock style="opacity:0"></div>
      <div class="uplink hidden" data-up><div data-up-l>UPLINK</div><div class="bar"><i data-up-b></i></div></div>
      <div class="toast" data-toast style="opacity:0"><div class="big"></div><div class="sub"></div></div>
      <div class="hint" data-hint style="opacity:0"></div>
      <div class="vignette" data-vig></div>
      <div class="combo" data-combo style="opacity:0"><b></b><span></span><i><em></em></i></div>
      <div class="announce" data-announce></div>
      <div class="bounty" data-bounty></div>
      <div class="score" data-score>0</div>
      <div class="pops" data-pops></div>`;
    ui.appendChild(this.el);
    const q = (s: string) => this.el.querySelector(s) as HTMLElement;
    this.hp = q("[data-hp]"); this.hpLag = q("[data-hp-lag]"); this.bat = q("[data-bat]");
    this.hpText = q("[data-hp-t]"); this.batText = q("[data-bat-t]");
    this.scrap = q("[data-scrap]"); this.obj = q("[data-obj]");
    this.toastEl = q("[data-toast]"); this.hintEl = q("[data-hint]"); this.vign = q("[data-vig]");
    this.lock = q("[data-lock]");
    this.uplink = q("[data-up]"); this.uplinkBar = q("[data-up-b]"); this.uplinkLabel = q("[data-up-l]");
    this.map = this.el.querySelector("#minimap") as HTMLCanvasElement;
    this.mctx = this.map.getContext("2d")!;
    this.xpEl = q("[data-xp]"); this.lvEl = q("[data-lv]"); this.threatEl = q("[data-threat]");
    this.comboEl = q("[data-combo]"); this.announceEl = q("[data-announce]"); this.bountyEl = q("[data-bounty]");
    this.scoreEl = q("[data-score]"); this.popsEl = q("[data-pops]");
    this.cross = q("[data-cross]"); this.districtEl = q("[data-district]"); this.weaponEl = q("[data-weapon]");
    this.mapEl = document.createElement("div");
    this.mapEl.className = "mapov hidden";
    this.mapEl.innerHTML = `<canvas width="1024" height="1024"></canvas>
      <div class="legend"><span style="color:#46f0ff">◆ relay online</span><span style="color:#ff5a3c">◆ relay dormant</span><span style="color:#4dff88">■ safehouse</span><span style="color:#ff2d4a">◯ the Spire</span><span style="color:#f4c542">• cache</span><span style="color:#ffc23c">★ prime core</span><span class="small">tap / M to close</span></div>`;
    ui.appendChild(this.mapEl);
    this.mapCanvas = this.mapEl.querySelector("canvas")!;
  }

  show(on: boolean) { this.el.classList.toggle("hidden", !on); }

  setStats(hp: number, maxHp: number, bat: number, maxBat: number, scrap: number) {
    const h = Math.max(hp / maxHp, 0), b = Math.max(bat / maxBat, 0);
    this.hp.style.transform = `scaleX(${h})`;
    this.hpLag.style.transform = `scaleX(${h})`;
    this.bat.style.transform = `scaleX(${b})`;
    this.hpText.textContent = `${Math.ceil(hp)}`;
    this.batText.textContent = `${Math.ceil(bat)}%`;
    this.bat.parentElement!.style.boxShadow = b < 0.2 ? `0 0 ${8 + Math.sin(performance.now() / 120) * 6}px #f4c542` : "";
    this.scrap.textContent = `${scrap}`;
  }

  objective(html: string) { if (this.obj.innerHTML !== html) this.obj.innerHTML = html; }

  toast(big: string, sub = "", time = 3) {
    (this.toastEl.children[0] as HTMLElement).textContent = big;
    (this.toastEl.children[1] as HTMLElement).textContent = sub;
    this.toastEl.style.opacity = "1";
    this.toastTimer = time;
  }

  hint(text: string, time = 3) {
    this.hintEl.textContent = text;
    this.hintEl.style.opacity = "1";
    this.hintTimer = time;
  }

  progress(level: number, xpFrac: number, heat: number, score: number) {
    this.xpEl.style.transform = `scaleX(${xpFrac})`;
    const lv = `LV ${level}`;
    if (this.lvEl.textContent !== lv) this.lvEl.textContent = lv;
    const th = `THREAT ${"★".repeat(heat)}${"☆".repeat(5 - heat)}`;
    if (this.threatEl.textContent !== th) { this.threatEl.textContent = th; this.threatEl.dataset.h = String(heat); }
    const sc = score.toLocaleString();
    if (this.scoreEl.textContent !== sc) {
      this.scoreEl.textContent = sc;
      this.scoreEl.classList.remove("bump"); void this.scoreEl.offsetWidth; this.scoreEl.classList.add("bump");
    }
  }

  combo(n: number, mult: number, frac: number) {
    if (n < 2) { this.comboEl.style.opacity = "0"; return; }
    this.comboEl.style.opacity = "1";
    (this.comboEl.children[0] as HTMLElement).textContent = `${n}`;
    (this.comboEl.children[1] as HTMLElement).textContent = `COMBO ×${mult.toFixed(1)}`;
    ((this.comboEl.children[2] as HTMLElement).firstElementChild as HTMLElement).style.transform = `scaleX(${frac})`;
  }

  announce(text: string, color = "#ffd23c") {
    const el = this.announceEl;
    el.textContent = text;
    el.style.color = color;
    el.classList.remove("go");
    void el.offsetWidth;
    el.classList.add("go");
  }

  bounty(text: string) { if (this.bountyEl.innerHTML !== text) this.bountyEl.innerHTML = text; }

  popup(x: number, y: number, text: string, color = "#ffd9a8", big = false) {
    if (this.popsEl.childElementCount > 14) this.popsEl.firstElementChild?.remove();
    const d = document.createElement("div");
    d.className = `pop${big ? " big" : ""}`;
    d.textContent = text;
    d.style.left = `${x}px`; d.style.top = `${y}px`; d.style.color = color;
    this.popsEl.appendChild(d);
    setTimeout(() => d.remove(), 950);
  }

  hitMarker(kill: boolean) {
    this.cross.classList.remove("hit", "kill");
    void this.cross.offsetWidth;
    this.cross.classList.add(kill ? "kill" : "hit");
    this.hitT = kill ? 0.35 : 0.12;
  }

  district(name: string, tag = "") {
    this.districtEl.innerHTML = `${name.toUpperCase()}<small>${tag}</small>`;
    this.districtEl.style.opacity = "1";
    this.districtTimer = 3;
  }

  weapon(name: string, owned: number) {
    const t = owned > 1 ? `${name} ⇄` : name;
    if (this.weaponEl.textContent !== t) this.weaponEl.textContent = t;
  }

  showMap(on: boolean) { this.mapEl.classList.toggle("hidden", !on); }

  drawFullMap(px: number, pz: number, yaw: number, markers: MapMarker[]) {
    const c = this.mapCanvas, g = c.getContext("2d")!, S = c.width;
    const base = this.minimapBase, k = S / base.width, toPx = (v: number) => (v + HALF + 20) * (base.width / (HALF * 2 + 40)) * k;
    g.clearRect(0, 0, S, S);
    g.drawImage(base, 0, 0, S, S);
    g.font = "600 26px Rajdhani, sans-serif"; g.textAlign = "center"; g.fillStyle = "rgba(255,217,168,0.55)";
    DISTRICTS.forEach((row, j) => row.forEach((name, i) => {
      const cx = -HALF + (i + 0.5) * (HALF * 2 / 3), cz = -HALF + (j + 0.5) * (HALF * 2 / 3);
      g.fillText(name.toUpperCase(), toPx(cx), toPx(cz) - 60);
    }));
    for (const m of markers) {
      const x = toPx(m.x), y = toPx(m.z), s = (m.size ?? 4) * 1.6;
      g.fillStyle = m.color; g.strokeStyle = m.color; g.lineWidth = 3;
      if (m.shape === "dot") { g.beginPath(); g.arc(x, y, s * 0.5, 0, Math.PI * 2); g.fill(); }
      else if (m.shape === "square") g.fillRect(x - s, y - s, s * 2, s * 2);
      else if (m.shape === "ring") { g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.stroke(); }
      else if (m.shape === "star") { g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? s * 0.45 : s * 1.1, a = (k / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); }
      else { g.beginPath(); g.moveTo(x, y - s * 1.3); g.lineTo(x + s, y); g.lineTo(x, y + s * 1.3); g.lineTo(x - s, y); g.closePath(); g.fill(); }
    }
    g.save();
    g.translate(toPx(px), toPx(pz));
    g.rotate(-yaw);
    g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -16); g.lineTo(11, 12); g.lineTo(0, 5); g.lineTo(-11, 12); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  hurt(amount: number) { this.hurtLevel = Math.min(1, this.hurtLevel + amount / 25); }

  uplinkProgress(on: boolean, frac = 0, label = "UPLINK") {
    this.uplink.classList.toggle("hidden", !on);
    if (on) { this.uplinkBar.style.transform = `scaleX(${frac})`; this.uplinkLabel.textContent = label; }
  }

  lockOn(screen: { x: number; y: number } | null) {
    if (!screen) { this.lock.style.opacity = "0"; return; }
    this.lock.style.opacity = "1";
    this.lock.style.left = `${screen.x}px`;
    this.lock.style.top = `${screen.y}px`;
  }

  update(dt: number, lowHp: boolean) {
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) this.toastEl.style.opacity = "0";
    this.hintTimer -= dt;
    if (this.hintTimer <= 0) this.hintEl.style.opacity = "0";
    this.hurtLevel = Math.max(0, this.hurtLevel - dt * 1.5);
    this.districtTimer -= dt;
    if (this.districtTimer <= 0) this.districtEl.style.opacity = "0";
    this.hitT -= dt;
    if (this.hitT <= 0) this.cross.classList.remove("hit", "kill");
    const pulse = lowHp ? 0.35 + Math.sin(performance.now() / 200) * 0.15 : 0;
    this.vign.style.opacity = `${Math.max(this.hurtLevel, pulse)}`;
  }

  drawMap(px: number, pz: number, yaw: number, markers: MapMarker[], plazas: Plaza[]) {
    const g = this.mctx, S = this.map.width, R = S / 2;
    const base = this.minimapBase, k = base.width / (HALF * 2 + 40);
    const zoom = 2.2; // minimap px per base px
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(R, R, R - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#0d1013"; g.fillRect(0, 0, S, S);
    g.translate(R, R);
    g.rotate(yaw);
    g.scale(zoom, zoom);
    g.translate(-(px + HALF + 20) * k, -(pz + HALF + 20) * k);
    g.drawImage(base, 0, 0);
    const toPx = (v: number) => (v + HALF + 20) * k;
    for (const m of markers) {
      const x = toPx(m.x), y = toPx(m.z), s = (m.size ?? 4) / zoom;
      g.fillStyle = m.color; g.strokeStyle = m.color; g.lineWidth = 1.5 / zoom;
      if (m.shape === "dot") { g.beginPath(); g.arc(x, y, s * 0.6, 0, Math.PI * 2); g.fill(); }
      else if (m.shape === "square") g.fillRect(x - s, y - s, s * 2, s * 2);
      else if (m.shape === "ring") { g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.stroke(); }
      else if (m.shape === "star") { g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? s * 0.45 : s * 1.1, a = (k / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); }
      else { g.beginPath(); g.moveTo(x, y - s * 1.3); g.lineTo(x + s, y); g.lineTo(x, y + s * 1.3); g.lineTo(x - s, y); g.closePath(); g.fill(); }
    }
    void plazas;
    g.restore();
    // edge arrows for off-map objectives are implicit; player arrow at center (points up = camera forward)
    g.fillStyle = "#fff";
    g.beginPath(); g.moveTo(R, R - 9); g.lineTo(R + 6, R + 6); g.lineTo(R, R + 2); g.lineTo(R - 6, R + 6); g.closePath(); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 2;
    g.beginPath(); g.arc(R, R, R - 2, 0, Math.PI * 2); g.stroke();
  }
}

export function worldToScreen(p: THREE.Vector3, cam: THREE.Camera, w: number, h: number) {
  const v = p.clone().project(cam);
  if (v.z > 1) return null;
  return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
}
