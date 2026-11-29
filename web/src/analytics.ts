/**
 * Anonymous funnel analytics (W10).
 *
 * The game calls `track`, `first`, and `trackSetting` only. The provider lives
 * entirely in this file so a swap does not touch gameplay.
 *
 * Provider: Umami Cloud (free tier). Vercel Web Analytics custom events need a
 * Pro plan, and this project ships on Vercel Hobby, so `@vercel/analytics` is
 * not used.
 *
 *   Script:  https://cloud.umami.is/script.js   (override with VITE_UMAMI_SRC)
 *   Collect: https://gateway.umami.is/api/send  (baked into that cloud script)
 *   Id:      VITE_UMAMI_WEBSITE_ID              (build-time; unset = no requests)
 *
 * The script is inserted only after consent is known, and only when an id is
 * configured. `data-auto-track` is false: Umami's auto-track would register
 * page, click, and history listeners that keep sending after an opt-out.
 * We send one pageview ourselves once the script has loaded and consent still
 * holds. `beforeSend` cancels every later request if the player opts out.
 *
 * GoatCounter fallback (free for non-commercial use; events have no properties):
 *   1. Point the script at https://gc.zgo.at/count.js and set
 *      data-goatcounter="https://SITE.goatcounter.com/count".
 *   2. Replace `sendNow` / the pageview with
 *      `goatcounter.count({ path: name, title: name, event: true })`.
 *   3. GoatCounter cannot store the two properties. Keep the bucketing below
 *      and, if a breakdown is required, append one bucket to the path
 *      (`name/key:value`). Call sites stay on `track()`.
 *   Load that script under the same consent gate. Do not add a second provider
 *   beside this one.
 *
 * Umami's own pageview carries url, title, referrer, language, and screen size.
 * This module never calls `umami.identify`, never sets a distinct id, and never
 * writes a cookie. The only keys we touch are the settings and telemetry keys
 * in tuning.ts. Umami's collector hashes IP into its own session; that stays
 * on their side and stops when we stop calling them.
 */
import {
  W10_MAX_PROPS,
  W10_QUEUE_MAX,
  W10_SETTINGS_KEY,
  W10_STRING_MAX,
  W10_TB_COARSE_STEP,
  W10_TB_COARSE_UNTIL,
  W10_TB_FINE_STEP,
  W10_TB_FINE_UNTIL,
  W10_TB_MID_STEP,
  W10_TB_MID_UNTIL,
  W10_TELEMETRY_KEY,
} from "./tuning";

/** Official Umami Cloud tracker. A different URL is treated as a self-hosted script. */
const UMAMI_CLOUD_SRC = "https://cloud.umami.is/script.js";

export type DeathCause = "rogue" | "pack" | "drone" | "seeker" | "enforcer" | "explosion" | "battery";
export type TutBeat = "B1" | "B2" | "B3" | "B4" | "B5" | "B6" | "B7" | "B8" | "B9" | "B10";
export type SettingsKey = "sens" | "invertY" | "autoLevel" | "shoulderSwap" | "hints" | "quality" | "visor";
export type PerkVia = "lull" | "key" | "tap" | "safehouse" | "relay" | "tutorial";

type PropValue = string | number | boolean | null;

/**
 * Props are the raw values. `t_b`, `ms_b`, and `stamps_b` are bucketed inside
 * `track` so call sites cannot forget. Two props maximum.
 */
export interface EventProps {
  boot_loaded: { ms_b: number; touch: boolean };
  wake_clicked: { mode: "new" | "continue" };
  tut_beat: { beat: TutBeat; t_b: number };
  first_kill: { t_b: number };
  first_levelup: { t_b: number };
  relay_started: { n: number; t_b: number };
  relay_online: { n: number; t_b: number };
  bench_first: { t_b: number };
  first_death: { t_b: number; cause: DeathCause | null };
  run_end: { end: "death" | "victory" | "abandon"; cause: DeathCause | null };
  victory: { t_b: number };
  perk_opened: { via: PerkVia };
  perk_chosen: { rarity: "common" | "rare" | "epic" };
  battery_dead: { t_b: number };
  /** W9 passes a short task code, never the task sentence. */
  daily_task: { type: string };
  daily_complete: { stamps_b: number };
  best_run: { rank: 1 | 2 | 3 };
  return_safehouse: undefined;
  save_wiped: { from: "title" | "pause" };
  settings_changed: { key: SettingsKey };
  session_end: { t_b: number; relays: number };
}

type FirstName = "first_kill" | "first_levelup" | "bench_first" | "first_death";

export interface SessionRead {
  relays: number;
  /** True after wake / reboot until death, victory, abandon, or restart. */
  runOpen: boolean;
  closeRun: () => void;
}

interface UmamiTracker {
  track: (name?: string, data?: Record<string, PropValue>) => void;
}

type Queued = { name: string; data?: Record<string, PropValue> };

let explicit: boolean | undefined;
let wakeAt: number | null = null;
let sessionSent = false;
let listening = false;
let scriptRequested = false;
let scriptReady = false;
let pageviewSent = false;
const queue: Queued[] = [];
const seenFirst = new Set<string>();
let firstsLoaded = false;
const settingsSent = new Set<string>();
let readSession: () => SessionRead = () => ({ relays: 0, runOpen: false, closeRun() { /* no game yet */ } });

function isDev(): boolean {
  return import.meta.env.MODE === "development";
}

function websiteId(): string {
  const id = import.meta.env.VITE_UMAMI_WEBSITE_ID;
  return typeof id === "string" ? id.trim() : "";
}

function scriptSrc(): string {
  const src = import.meta.env.VITE_UMAMI_SRC;
  return typeof src === "string" && src.trim() ? src.trim() : UMAMI_CLOUD_SRC;
}

/** https, or a same-origin path. Blocks javascript: and protocol-relative URLs. */
export function scriptUrlAllowed(src: string): boolean {
  if (src.startsWith("/") && !src.startsWith("//") && !src.includes("\\")) return true;
  try { return new URL(src).protocol === "https:"; } catch { return false; }
}

/** Default is on, unless Global Privacy Control or Do Not Track says otherwise. */
export function defaultAnalyticsEnabled(signals: { gpc: boolean; dnt: string | null }): boolean {
  return !(signals.gpc === true || signals.dnt === "1");
}

export function shouldLoadUmami(env: { dev: boolean; websiteId: string; consent: boolean }): boolean {
  return !env.dev && env.websiteId.length > 0 && env.consent;
}

/**
 * Profile flags are written only when the event can actually leave the device
 * (or be logged, in dev). A build with no website id must not burn `first_kill`
 * before collection is turned on.
 */
export function shouldRecordFirst(env: { dev: boolean; websiteId: string; consent: boolean }): boolean {
  return env.consent && (env.dev || env.websiteId.length > 0);
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch { return null; }
}

function readSettings(): Record<string, unknown> {
  const ls = storage();
  if (!ls) return {};
  try {
    const raw = ls.getItem(W10_SETTINGS_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return v as Record<string, unknown>;
  } catch { return {}; }
}

function storedAnalytics(): boolean | undefined {
  const v = readSettings().analytics;
  return typeof v === "boolean" ? v : undefined;
}

function writeAnalytics(on: boolean) {
  const ls = storage();
  if (!ls) return;
  try {
    const cur = readSettings();
    cur.analytics = on;
    ls.setItem(W10_SETTINGS_KEY, JSON.stringify(cur));
  } catch { /* private mode or full quota */ }
}

function privacyOptOut(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  const dnt = nav.doNotTrack;
  return !defaultAnalyticsEnabled({ gpc: nav.globalPrivacyControl === true, dnt: typeof dnt === "string" ? dnt : null });
}

/** True when this browser should send anonymous stats. */
export function consent(): boolean {
  if (explicit !== undefined) return explicit;
  const stored = storedAnalytics();
  if (stored !== undefined) return stored;
  return !privacyOptOut();
}

function loadFirsts() {
  if (firstsLoaded) return;
  firstsLoaded = true;
  const ls = storage();
  if (!ls) return;
  try {
    const raw = ls.getItem(W10_TELEMETRY_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { firsts?: unknown };
    if (!Array.isArray(parsed.firsts)) return;
    for (const name of parsed.firsts) if (typeof name === "string") seenFirst.add(name);
  } catch { /* session memory only */ }
}

function writeFirsts() {
  const ls = storage();
  if (!ls) return;
  try {
    ls.setItem(W10_TELEMETRY_KEY, JSON.stringify({ v: 1, firsts: [...seenFirst] }));
  } catch { /* session memory only */ }
}

function clearTelemetry() {
  seenFirst.clear();
  firstsLoaded = true;
  const ls = storage();
  if (!ls) return;
  try { ls.removeItem(W10_TELEMETRY_KEY); } catch { /* ignore */ }
}

function rememberFirst(name: string): boolean {
  loadFirsts();
  if (seenFirst.has(name)) return false;
  seenFirst.add(name);
  writeFirsts();
  return true;
}

/** Seconds since the title Wake / Continue / New Game. Pauses count. 0 before that. */
export function secondsSinceWake(): number {
  if (wakeAt === null) return 0;
  return Math.max(0, (performance.now() - wakeAt) / 1000);
}

/** Call from the title's start(), not from pause → Restart. */
export function markWake() {
  wakeAt = typeof performance !== "undefined" ? performance.now() : 0;
}

export function bucketSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  if (sec < W10_TB_FINE_UNTIL) return String(Math.floor(sec / W10_TB_FINE_STEP) * W10_TB_FINE_STEP);
  if (sec < W10_TB_MID_UNTIL) return String(Math.floor(sec / W10_TB_MID_STEP) * W10_TB_MID_STEP);
  if (sec < W10_TB_COARSE_UNTIL) return String(Math.floor(sec / W10_TB_COARSE_STEP) * W10_TB_COARSE_STEP);
  return "1800+";
}

export function bucketBoot(ms: number): string {
  const s = !Number.isFinite(ms) || ms < 0 ? 0 : ms / 1000;
  if (s < 2) return "<2s";
  if (s < 4) return "2-4s";
  if (s < 6) return "4-6s";
  if (s < 10) return "6-10s";
  return "10s+";
}

export function bucketStamps(n: number): string {
  if (!Number.isFinite(n) || n <= 1) return "1";
  if (n <= 6) return "2-6";
  return "7+";
}

function bucketValue(key: string, value: PropValue): PropValue {
  if (key === "t_b" && typeof value === "number") return bucketSeconds(value);
  if (key === "ms_b" && typeof value === "number") return bucketBoot(value);
  if (key === "stamps_b" && typeof value === "number") return bucketStamps(value);
  if (typeof value === "string") return value.length > W10_STRING_MAX ? value.slice(0, W10_STRING_MAX) : value;
  if (typeof value === "number") return Math.round(value * 10000) / 10000;
  return value;
}

/** `null` means "drop this event". */
function sanitize(name: string, props: Record<string, PropValue> | undefined): Record<string, PropValue> | undefined | null {
  if (!props) return undefined;
  const keys = Object.keys(props);
  if (keys.length > W10_MAX_PROPS) {
    if (isDev()) console.assert(false, `[analytics] ${name} has ${keys.length} props; max is ${W10_MAX_PROPS}`);
    return null;
  }
  const out: Record<string, PropValue> = {};
  for (const key of keys) {
    const value = props[key];
    if (value === null || typeof value === "string" || typeof value === "boolean") {
      out[key] = bucketValue(key, value);
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = bucketValue(key, value);
      continue;
    }
    if (isDev()) console.assert(false, `[analytics] ${name}.${key} is not a string, number, boolean, or null`);
    return null;
  }
  return out;
}

function sendNow(name: string, data: Record<string, PropValue> | undefined) {
  const umami = (window as Window & { umami?: UmamiTracker }).umami;
  if (!consent() || !umami) return;
  if (data && Object.keys(data).length > 0) umami.track(name, data);
  else umami.track(name);
}

function flush() {
  if (!consent()) {
    queue.length = 0;
    return;
  }
  const umami = (window as Window & { umami?: UmamiTracker }).umami;
  if (!scriptReady || !umami) return;
  if (!pageviewSent) {
    pageviewSent = true;
    try { umami.track(); } catch { /* provider failed; keep playing */ }
  }
  const pending = queue.splice(0, queue.length);
  for (const event of pending) {
    try { sendNow(event.name, event.data); } catch { /* keep playing */ }
  }
}

/** Cancels an Umami send when the player has opted out. Wired as `beforeSend`. */
export function allowUmamiPayload<T>(payload: T): T | false {
  return consent() ? payload : false;
}

function collectHost(src: string): string | undefined {
  if (src === UMAMI_CLOUD_SRC) return undefined;
  try {
    const base = typeof location !== "undefined" ? location.href : "https://rustwake.local/";
    return new URL(src, base).origin;
  } catch { return undefined; }
}

function loadProvider() {
  if (!shouldLoadUmami({ dev: isDev(), websiteId: websiteId(), consent: consent() })) return;
  if (typeof document === "undefined") return;
  const id = websiteId();
  const src = scriptSrc();
  if (!scriptUrlAllowed(src)) return;
  if (scriptRequested) {
    flush();
    return;
  }
  scriptRequested = true;
  const hostUrl = collectHost(src);
  const w = window as Window & {
    umamiConfig?: {
      websiteId: string;
      hostUrl?: string;
      autoTrack: boolean;
      beforeSend: (type: string, payload: Record<string, unknown> | null) => unknown;
    };
  };
  w.umamiConfig = {
    websiteId: id,
    ...(hostUrl ? { hostUrl } : {}),
    autoTrack: false,
    beforeSend: (_type, payload) => allowUmamiPayload(payload),
  };
  const s = document.createElement("script");
  s.id = "rustwake-umami";
  s.async = true;
  s.defer = true;
  s.src = src;
  s.dataset.websiteId = id;
  s.dataset.autoTrack = "false";
  s.addEventListener("load", () => {
    scriptReady = true;
    flush();
  });
  s.addEventListener("error", () => {
    queue.length = 0;
  });
  document.head.appendChild(s);
}

function deliver(name: string, props: Record<string, PropValue> | undefined) {
  const data = sanitize(name, props);
  if (data === null) return;
  if (!consent()) return;
  if (isDev()) {
    console.info("[analytics]", name, data ?? {});
    return;
  }
  if (!websiteId()) return;
  if (scriptReady) {
    try { sendNow(name, data); } catch { /* keep playing */ }
    return;
  }
  if (queue.length < W10_QUEUE_MAX) queue.push({ name, data });
}

export function track<K extends keyof EventProps>(
  name: K,
  ...args: EventProps[K] extends undefined ? [] : [props: EventProps[K]]
): void {
  try {
    deliver(name, args[0] as Record<string, PropValue> | undefined);
  } catch { /* analytics must never break the game */ }
}

/** Profile-scoped events. Storage failure falls back to once per page session. */
export function first<K extends FirstName>(name: K, props: EventProps[K]): void {
  try {
    if (!shouldRecordFirst({ dev: isDev(), websiteId: websiteId(), consent: consent() })) return;
    if (!rememberFirst(name)) return;
    deliver(name, props as unknown as Record<string, PropValue>);
  } catch { /* keep playing */ }
}

/** Once per settings key per page session. The analytics toggle is not one of these keys. */
export function trackSetting(key: SettingsKey): void {
  try {
    if (settingsSent.has(key) || !consent()) return;
    settingsSent.add(key);
    deliver("settings_changed", { key });
  } catch { /* keep playing */ }
}

/**
 * Persist the toggle. Off drops queued events, clears `rustwake-telemetry-v1`,
 * and makes every later `track` a no-op. On loads the provider if it was withheld.
 * An explicit choice wins over Global Privacy Control and Do Not Track.
 */
export function setAnalytics(on: boolean) {
  try {
    explicit = on;
    writeAnalytics(on);
    if (!on) {
      clearTelemetry();
      queue.length = 0;
      return;
    }
    loadProvider();
  } catch { /* keep playing */ }
}

function safeRead(): SessionRead {
  try { return readSession(); } catch { return { relays: 0, runOpen: false, closeRun() { /* ignore */ } }; }
}

function relaysProp(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
}

function sendSession() {
  if (sessionSent || !consent()) return;
  sessionSent = true;
  const snap = safeRead();
  deliver("session_end", { t_b: secondsSinceWake(), relays: relaysProp(snap.relays) });
}

function onVisibility() {
  if (typeof document === "undefined" || document.visibilityState !== "hidden") return;
  sendSession();
}

function onPageHide() {
  if (!consent()) return;
  const snap = safeRead();
  if (snap.runOpen) {
    try { snap.closeRun(); } catch { /* ignore */ }
    deliver("run_end", { end: "abandon", cause: null });
  }
  sendSession();
}

/** Register leave listeners and, when allowed, start loading the tracker. */
export function startAnalytics() {
  if (listening) return;
  listening = true;
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
  if (typeof window !== "undefined") window.addEventListener("pagehide", onPageHide);
  loadProvider();
}

/** Game installs a reader used only from pagehide / visibility, never from the frame loop. */
export function bindSession(read: () => SessionRead) {
  readSession = read;
}
