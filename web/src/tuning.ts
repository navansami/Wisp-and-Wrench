/**
 * Gameplay and UI constants, grouped by spec id.
 * QA reads this file; keep new knobs here rather than inline.
 */

/** Fraction of carried scrap removed by Return to safehouse. Death keeps its own 25% tax. */
export const W4_RETURN_SCRAP_TAX = 0;

export const W4_SAVE_KEY = "rustwake-save-v1";

/** Removed by a confirmed new game. */
export const W4_WIPED_KEYS = [W4_SAVE_KEY] as const;

/**
 * Never removed by a new game. Daily contract state (W9) lives inside meta.
 * `rustwake-quality` is older and is also left alone.
 */
export const W4_KEPT_KEYS = [
  "rustwake-meta-v1",
  "rustwake-runs-v1",
  "rustwake-tutorial-v1",
  "rustwake-settings-v1",
] as const;

const W4_KEPT = new Set<string>(W4_KEPT_KEYS);

/** Campaign keys a confirmed new game may delete. Kept keys are filtered out. */
export function campaignKeysToWipe(): readonly string[] {
  return W4_WIPED_KEYS.filter(key => !W4_KEPT.has(key));
}

export const W4_NEW_GAME_TITLE = "Start a new game?";
export const W4_NEW_GAME_BODY = "This erases your relays, scrap, workbench upgrades and weapons. Your records, Prime Cores, contracts and Best Runs are kept.";
export const W4_NEW_GAME_CONFIRM = "Erase and start";

export const W4_RETURN_TITLE = "Return to safehouse?";
export const W4_RETURN_BODY = "Ends this run: you'll lose your perks, level and run score. Scrap and upgrades are kept.";
export const W4_RETURN_FINALE = "The broadcast will stop.";
export const W4_RETURN_CONFIRM = "Return";

export const W4_CANCEL = "Cancel";
export const W4_PAUSE_RETURN = "Return to safehouse";
export const W4_PAUSE_NEW_GAME = "New game…";

/** Minimum confirm-button hit size, in CSS pixels. Touch and mouse share it. */
export const W4_DIALOG_MIN_HIT = 44;
