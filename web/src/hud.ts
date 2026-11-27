import * as THREE from "three";
import { HALF, type Plaza } from "./city";

export interface MapMarker { x: number; z: number; color: string; shape: "dot" | "diamond" | "square" | "ring"; size?: number }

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
        <div class="scrap">⚙ <span data-scrap>0</span></div>
      </div>
      <div class="objective" data-obj></div>
      <canvas id="minimap" width="300" height="300"></canvas>
      <div class="crosshair"></div>
      <div class="lockon" data-lock style="opacity:0"></div>
      <div class="uplink hidden" data-up><div data-up-l>UPLINK</div><div class="bar"><i data-up-b></i></div></div>
      <div class="toast" data-toast style="opacity:0"><div class="big"></div><div class="sub"></div></div>
      <div class="hint" data-hint style="opacity:0"></div>
      <div class="vignette" data-vig></div>`;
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
