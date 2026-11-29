import { isTouch } from "./util";

/**
 * While ConfirmDialog is open, Escape / Tab / Enter / Space belong to it.
 * Stop them here as well so a bubble listener cannot also resume from pause.
 */
let uiModal = false;
export function setUiModal(on: boolean) { uiModal = on; }

/** Unified input: keyboard + mouse (pointer lock) and touch (virtual stick, drag-look, buttons). */
export class Input {
  moveX = 0; moveY = 0;        // -1..1, y forward
  lookDX = 0; lookDY = 0;      // accumulated px since last frame
  fire = false;
  sprint = false;
  private pressed = new Set<string>();
  private queued = new Set<string>();
  touch = isTouch();
  enabled = false;
  fullscreenDeclined = false;
  onFullscreenError?: (msg: string) => void;
  sensitivity = 1;

  private keys = new Set<string>();
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private root: HTMLElement;
  private stickBase!: HTMLDivElement;
  private stickKnob!: HTMLDivElement;
  private buttons = new Map<string, HTMLDivElement>();

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.root = document.createElement("div");
    this.root.id = "touch";
    ui.appendChild(this.root);
    addEventListener("keydown", e => this.onKey(e, true));
    addEventListener("keyup", e => this.onKey(e, false));
    addEventListener("blur", () => { this.keys.clear(); this.fire = false; });
    canvas.addEventListener("mousedown", e => {
      if (!this.enabled || this.touch) return;
      if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
      if (e.button === 0) this.fire = true;
      if (e.button === 2) this.tap("melee");
    });
    addEventListener("mouseup", e => { if (e.button === 0) this.fire = false; });
    addEventListener("mousemove", e => {
      if (document.pointerLockElement === canvas) { this.lookDX += e.movementX; this.lookDY += e.movementY; }
    });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("wheel", () => { if (this.enabled) this.tap("swap"); }, { passive: true });
    addEventListener("touchstart", () => { if (!this.touch) { this.touch = true; this.buildTouch(); } }, { passive: true, once: true });
    if (this.touch) this.buildTouch();
  }

  /** True once per press. */
  take(name: string) {
    const had = this.queued.has(name);
    this.queued.delete(name);
    return had;
  }
  held(name: string) { return this.pressed.has(name); }
  private tap(name: string) { this.queued.add(name); }

  private onKey(e: KeyboardEvent, down: boolean) {
    const k = e.code;
    if (uiModal && (k === "Escape" || k === "Tab" || k === "Enter" || k === "Space" || k === "NumpadEnter")) {
      e.stopPropagation();
      // Don't preventDefault Enter/Space — that would swallow the focused button's activation.
      if (k === "Escape" || k === "Tab") e.preventDefault();
      return;
    }
    // A dialog that already consumed Escape sets defaultPrevented and stops the
    // event. If one still arrives, don't treat it as a fresh pause press.
    if (down) { if (!this.keys.has(k) && !e.defaultPrevented) this.keyPress(k); this.keys.add(k); } else this.keys.delete(k);
    if (["Space", "Tab"].includes(k)) e.preventDefault();
    this.updateKeys();
  }

  private keyPress(k: string) {
    const map: Record<string, string> = {
      Space: "jump", ShiftLeft: "dash", KeyQ: "melee", KeyF: "melee", KeyE: "interact", Escape: "pause", KeyP: "pause", KeyM: "map", KeyR: "interact", KeyX: "swap", Tab: "swap", Digit1: "swap",
    };
    if (map[k]) this.tap(map[k]);
  }

  private updateKeys() {
    if (this.touch && this.stickId !== null) return;
    const k = this.keys;
    this.moveX = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    this.moveY = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const len = Math.hypot(this.moveX, this.moveY);
    if (len > 1) { this.moveX /= len; this.moveY /= len; }
    this.sprint = !k.has("ControlLeft");
  }

  consumeLook() {
    const d = { x: this.lookDX * this.sensitivity, y: this.lookDY * this.sensitivity };
    this.lookDX = this.lookDY = 0;
    return d;
  }

  // ------------------------------------------------------------- touch

  private buildTouch() {
    this.root.innerHTML = "";
    // left half: floating stick; right half: look
    const left = document.createElement("div");
    left.className = "zone";
    Object.assign(left.style, { left: "0", top: "20%", width: "45%", bottom: "0" });
    const right = document.createElement("div");
    right.className = "zone";
    Object.assign(right.style, { right: "0", top: "0", width: "55%", bottom: "0" });
    this.root.append(left, right);
    this.stickBase = document.createElement("div");
    this.stickBase.className = "stick-base hidden";
    this.stickKnob = document.createElement("div");
    this.stickKnob.className = "stick-knob hidden";
    this.root.append(this.stickBase, this.stickKnob);

    // Chrome only grants fullscreen on an "activation" event; for touch that's pointerup/click, not pointerdown.
    const wantFull = () => {
      if (this.enabled && !isFullscreen() && !this.fullscreenDeclined) goFullscreen().then(err => { if (err) this.fullscreenDeclined = true; });
    };
    this.root.addEventListener("pointerup", wantFull, { capture: true });

    // explicit fullscreen button, shown whenever we're not fullscreen
    const fs = document.createElement("div");
    fs.className = "tbtn fsbtn";
    fs.textContent = "⛶";
    fs.title = "Fullscreen";
    fs.addEventListener("pointerdown", e => e.stopPropagation());
    fs.addEventListener("click", e => {
      e.stopPropagation();
      goFullscreen().then(err => { if (err) this.onFullscreenError?.(err); });
    });
    const syncFs = () => fs.classList.toggle("hidden", isFullscreen() || !canFullscreen());
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);
    syncFs();
    this.root.appendChild(fs);
    left.addEventListener("pointerdown", e => {
      if (this.stickId !== null) return;
      this.stickId = e.pointerId;
      left.setPointerCapture(e.pointerId);
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.placeStick(e.clientX, e.clientY, e.clientX, e.clientY);
    });
    left.addEventListener("pointermove", e => {
      if (e.pointerId !== this.stickId) return;
      const R = 60 * (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--k")) || 1);
      let dx = e.clientX - this.stickOrigin.x, dy = e.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > R) { // drag the base along for comfort
        this.stickOrigin.x += (dx / len) * (len - R);
        this.stickOrigin.y += (dy / len) * (len - R);
        dx = e.clientX - this.stickOrigin.x; dy = e.clientY - this.stickOrigin.y;
      }
      this.moveX = dx / R;
      this.moveY = -dy / R;
      this.sprint = Math.hypot(this.moveX, this.moveY) > 0.75;
      this.placeStick(this.stickOrigin.x, this.stickOrigin.y, this.stickOrigin.x + dx, this.stickOrigin.y + dy);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.moveX = this.moveY = 0;
      this.stickBase.classList.add("hidden");
      this.stickKnob.classList.add("hidden");
    };
    left.addEventListener("pointerup", endStick);
    left.addEventListener("pointercancel", endStick);

    right.addEventListener("pointerdown", e => {
      if (this.lookId !== null) return;
      this.lookId = e.pointerId;
      right.setPointerCapture(e.pointerId);
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    right.addEventListener("pointermove", e => {
      if (e.pointerId !== this.lookId) return;
      this.lookDX += (e.clientX - this.lookLast.x) * 1.6;
      this.lookDY += (e.clientY - this.lookLast.y) * 1.6;
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    const endLook = (e: PointerEvent) => { if (e.pointerId === this.lookId) this.lookId = null; };
    right.addEventListener("pointerup", endLook);
    right.addEventListener("pointercancel", endLook);

    // action buttons (bottom right), sized for thumbs
    const btn = (name: string, label: string, right: number, bottom: number, size: number, hold = false, cls = "") => {
      const b = document.createElement("div");
      b.className = `tbtn ${cls}`;
      b.textContent = label;
      Object.assign(b.style, {
        width: `calc(${size}px * var(--k))`, height: `calc(${size}px * var(--k))`,
        right: `calc(${right}px * var(--k) + var(--safe-r))`, bottom: `calc(${bottom}px * var(--k) + var(--safe-b))`,
        fontSize: `calc(${size > 80 ? 15 : 12}px * var(--k))`,
      });
      b.addEventListener("pointerdown", e => {
        e.stopPropagation();
        b.setPointerCapture(e.pointerId);
        b.classList.add("on");
        if (hold) { this.pressed.add(name); if (name === "fire") this.fire = true; } else this.tap(name);
        navigator.vibrate?.(8);
      });
      const up = () => { b.classList.remove("on"); this.pressed.delete(name); if (name === "fire") this.fire = false; };
      b.addEventListener("pointerup", up);
      b.addEventListener("pointercancel", up);
      this.root.appendChild(b);
      this.buttons.set(name, b);
      return b;
    };
    btn("fire", "FIRE", 34, 40, 92, true, "fire");
    btn("jump", "JUMP", 140, 26, 64);
    btn("melee", "PUNCH", 26, 146, 64);
    btn("dash", "DASH", 120, 110, 58);
    const swap = btn("swap", "SWAP", 196, 150, 52);
    swap.classList.add("hidden");
    const inter = btn("interact", "USE", 210, 60, 58);
    inter.classList.add("hidden");
    const pause = btn("pause", "II", 0, 0, 46);
    // top-right, just left of the minimap
    Object.assign(pause.style, { bottom: "auto", right: "calc(var(--map) + 26px + var(--safe-r))", top: "calc(12px + var(--safe-t))" });
  }

  private placeStick(bx: number, by: number, kx: number, ky: number) {
    this.stickBase.classList.remove("hidden");
    this.stickKnob.classList.remove("hidden");
    Object.assign(this.stickBase.style, { left: `${bx}px`, top: `${by}px` });
    Object.assign(this.stickKnob.style, { left: `${kx}px`, top: `${ky}px` });
  }

  setButtonVisible(name: string, on: boolean) {
    this.buttons.get(name)?.classList.toggle("hidden", !on);
  }
  setCooldown(name: string, cooling: boolean) {
    this.buttons.get(name)?.classList.toggle("cool", cooling);
  }
  showTouch(on: boolean) { this.root.classList.toggle("hidden", !on || !this.touch); }
}

// ------------------------------------------------------------- fullscreen helpers (with webkit fallbacks)

type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

export const isFullscreen = () => !!(document.fullscreenElement || (document as FsDoc).webkitFullscreenElement);
export const canFullscreen = () => !!(document.documentElement.requestFullscreen || (document.documentElement as FsEl).webkitRequestFullscreen);

/** Must be called from a click / pointerup handler. Resolves to an error message, or null on success. */
export async function goFullscreen(): Promise<string | null> {
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else return "This browser doesn't support fullscreen — add the game to your home screen instead.";
    (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape").catch(() => {});
    return null;
  } catch (e) {
    return `Fullscreen blocked: ${(e as Error).message || e}`;
  }
}

export function exitFullscreen() {
  if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  else (document as FsDoc).webkitExitFullscreen?.();
}
