/**
 * Checks the W10 bucketing, consent, and call-site rules.
 * Run from web/: node scripts/analytics-check.mjs
 */
import { createServer } from "vite";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: k => mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  get length() { return mem.size; },
};
const nav = { globalPrivacyControl: false, doNotTrack: "0" };
Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true, writable: true });

const server = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});
const analytics = await server.ssrLoadModule("/src/analytics.ts");

const logs = [];
const asserts = [];
const origInfo = console.info;
const origAssert = console.assert;
console.info = (...args) => { if (args[0] === "[analytics]") logs.push(args); else origInfo(...args); };
console.assert = (cond, ...args) => { if (!cond) asserts.push(args.join(" ")); origAssert(cond, ...args); };

function last() { return logs.at(-1); }

try {
  ok(analytics.defaultAnalyticsEnabled({ gpc: false, dnt: null }) === true, "default on");
  ok(analytics.defaultAnalyticsEnabled({ gpc: true, dnt: null }) === false, "gpc off");
  ok(analytics.defaultAnalyticsEnabled({ gpc: false, dnt: "1" }) === false, "dnt off");
  ok(analytics.defaultAnalyticsEnabled({ gpc: false, dnt: "0" }) === true, "dnt 0 stays on");
  ok(analytics.shouldLoadUmami({ dev: true, websiteId: "abc", consent: true }) === false, "dev never loads");
  ok(analytics.shouldLoadUmami({ dev: false, websiteId: "", consent: true }) === false, "no id never loads");
  ok(analytics.shouldLoadUmami({ dev: false, websiteId: "abc", consent: false }) === false, "no consent never loads");
  ok(analytics.shouldLoadUmami({ dev: false, websiteId: "abc", consent: true }) === true, "prod + id + consent loads");
  ok(analytics.shouldRecordFirst({ dev: false, websiteId: "", consent: true }) === false, "no id does not burn firsts");
  ok(analytics.shouldRecordFirst({ dev: true, websiteId: "", consent: true }) === true, "dev still records firsts");
  ok(analytics.shouldRecordFirst({ dev: false, websiteId: "abc", consent: true }) === true, "prod id records firsts");
  ok(analytics.shouldRecordFirst({ dev: false, websiteId: "abc", consent: false }) === false, "opt-out does not record firsts");
  ok(analytics.scriptUrlAllowed("https://cloud.umami.is/script.js"), "https script ok");
  ok(analytics.scriptUrlAllowed("/probe.js"), "same-origin script ok");
  ok(!analytics.scriptUrlAllowed("http://example.com/script.js"), "http script blocked");
  ok(!analytics.scriptUrlAllowed("javascript:alert(1)"), "javascript script blocked");
  ok(!analytics.scriptUrlAllowed("//evil.example/script.js"), "protocol-relative script blocked");

  const seconds = [
    [0, "0"], [4.9, "0"], [5, "5"], [119.9, "115"], [120, "120"],
    [149.9, "120"], [150, "150"], [599.9, "570"], [600, "600"],
    [719.9, "600"], [720, "720"], [1799.9, "1680"], [1800, "1800+"], [99999, "1800+"],
  ];
  for (const [sec, bucket] of seconds) ok(analytics.bucketSeconds(sec) === bucket, `t_b ${sec} → ${bucket}, got ${analytics.bucketSeconds(sec)}`);
  ok(analytics.bucketBoot(0) === "<2s", "boot 0");
  ok(analytics.bucketBoot(1999) === "<2s", "boot <2");
  ok(analytics.bucketBoot(2000) === "2-4s", "boot 2");
  ok(analytics.bucketBoot(3999) === "2-4s", "boot <4");
  ok(analytics.bucketBoot(4000) === "4-6s", "boot 4");
  ok(analytics.bucketBoot(6000) === "6-10s", "boot 6");
  ok(analytics.bucketBoot(10000) === "10s+", "boot 10");
  ok(analytics.bucketStamps(1) === "1" && analytics.bucketStamps(0) === "1", "stamps 1");
  ok(analytics.bucketStamps(2) === "2-6" && analytics.bucketStamps(6) === "2-6", "stamps 2-6");
  ok(analytics.bucketStamps(7) === "7+", "stamps 7+");

  navigator.globalPrivacyControl = true;
  ok(analytics.consent() === false, "gpc defaults off");
  navigator.globalPrivacyControl = false;
  navigator.doNotTrack = "1";
  ok(analytics.consent() === false, "dnt defaults off");
  navigator.doNotTrack = "0";
  ok(analytics.consent() === true, "no signal defaults on");

  localStorage.setItem("rustwake-settings-v1", JSON.stringify({ hints: false, analytics: true }));
  navigator.globalPrivacyControl = true;
  ok(analytics.consent() === true, "stored opt-in beats gpc");
  const kept = JSON.parse(localStorage.getItem("rustwake-settings-v1"));
  ok(kept.hints === false, "settings read preserves other keys");
  navigator.globalPrivacyControl = false;

  analytics.markWake();
  analytics.track("boot_loaded", { ms_b: 2500, touch: false });
  ok(last()[1] === "boot_loaded" && last()[2].ms_b === "2-4s" && last()[2].touch === false, "boot_loaded bucketed");
  ok(Object.keys(last()[2]).length === 2, "boot has 2 props");

  analytics.track("wake_clicked", { mode: "new" });
  ok(last()[1] === "wake_clicked" && last()[2].mode === "new", "wake new");
  analytics.track("session_end", { t_b: 12, relays: 3 });
  ok(last()[2].t_b === "10" && last()[2].relays === 3, "t_b 12 → 10");
  analytics.track("run_end", { end: "abandon", cause: null });
  ok(last()[2].cause === null && last()[2].end === "abandon", "cause null kept");
  analytics.track("daily_complete", { stamps_b: 4 });
  ok(last()[2].stamps_b === "2-6", "stamps bucketed inside track");
  analytics.track("return_safehouse");
  ok(last()[1] === "return_safehouse" && Object.keys(last()[2]).length === 0, "no-prop event");

  const before = logs.length;
  analytics.track("boot_loaded", { ms_b: 1, touch: true, extra: 1 });
  ok(logs.length === before, "third prop dropped");
  ok(asserts.some(a => a.includes("boot_loaded")), "third prop asserts in dev");

  const beforeFirst = logs.length;
  analytics.first("first_kill", { t_b: 3 });
  analytics.first("first_kill", { t_b: 40 });
  const killLogs = logs.slice(beforeFirst).filter(l => l[1] === "first_kill");
  ok(killLogs.length === 1, `first_kill once, got ${killLogs.length}`);
  const stored = JSON.parse(localStorage.getItem("rustwake-telemetry-v1"));
  ok(stored.v === 1 && stored.firsts.length === 1 && stored.firsts[0] === "first_kill", "telemetry key shape");

  analytics.first("bench_first", { t_b: 8 });
  ok(JSON.parse(localStorage.getItem("rustwake-telemetry-v1")).firsts.includes("bench_first"), "bench_first stored");

  const throwing = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("blocked"); },
  };
  const savedLs = globalThis.localStorage;
  globalThis.localStorage = throwing;
  let threw = false;
  try { analytics.track("victory", { t_b: 1 }); } catch { threw = true; }
  ok(!threw, "blocked storage does not throw from track");
  globalThis.localStorage = savedLs;

  analytics.setAnalytics(false);
  ok(analytics.consent() === false, "opt-out sticks");
  ok(localStorage.getItem("rustwake-telemetry-v1") === null, "opt-out clears telemetry");
  const n = logs.length;
  analytics.track("victory", { t_b: 10 });
  analytics.first("first_levelup", { t_b: 10 });
  ok(logs.length === n, "opt-out is silent");

  analytics.setAnalytics(true);
  const again = JSON.parse(localStorage.getItem("rustwake-settings-v1"));
  ok(again.analytics === true && again.hints === false, "opt-in preserves other settings");
  navigator.globalPrivacyControl = true;
  ok(analytics.consent() === true, "explicit opt-in beats gpc");
  ok(analytics.allowUmamiPayload({ website: "x" }).website === "x", "beforeSend allows while opted in");
  analytics.setAnalytics(false);
  ok(analytics.allowUmamiPayload({ website: "x" }) === false, "beforeSend cancels after opt-out");
  navigator.globalPrivacyControl = false;

  // Call sites: no scores, scrap, seeds, or free text, and no provider imports outside analytics.ts.
  const srcDir = path.join(root, "src");
  const bannedKey = /\b(score|scrap|seed|email|timestamp|ip|userId|distinct)\s*:/;
  for (const file of fs.readdirSync(srcDir)) {
    if (!file.endsWith(".ts")) continue;
    const text = fs.readFileSync(path.join(srcDir, file), "utf8");
    if (file !== "analytics.ts") {
      ok(!text.includes("umami") && !text.includes("@vercel/analytics") && !text.includes("goatcounter"), `${file} mentions a provider`);
      ok(!text.includes("cloud.umami.is"), `${file} embeds the script URL`);
    }
    if (file === "analytics.ts" || file === "tuning.ts") continue;
    const calls = text.matchAll(/\b(?:track|first)\(\s*"([^"]+)"([\s\S]{0,180}?)\)/g);
    for (const call of calls) {
      ok(!bannedKey.test(call[2]), `${file} ${call[1]} has a banned prop`);
    }
  }
  const tick = fs.readFileSync(path.join(srcDir, "game.ts"), "utf8");
  const tickBody = tick.slice(tick.indexOf("tick = () =>"));
  ok(!tickBody.includes("track(") && !tickBody.includes("first("), "frame loop does not emit events");
} finally {
  console.info = origInfo;
  console.assert = origAssert;
  await server.close();
}

if (failures.length) {
  console.error(failures.map(f => `FAIL ${f}`).join("\n"));
  process.exit(1);
}
console.log("analytics checks passed");
