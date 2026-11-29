/**
 * Week-1 tuning constants, grouped by spec id.
 * Gameplay numbers that already lived next to their systems stay there;
 * new knobs from the week-1 specs land here.
 */

/** W10 — anonymous funnel analytics. */
export const W10_SETTINGS_KEY = "rustwake-settings-v1";
export const W10_TELEMETRY_KEY = "rustwake-telemetry-v1";
export const W10_DISCLOSURE =
  "Anonymous gameplay stats help improve RUSTWAKE. No accounts, no cookies. Turn off in Settings.";
export const W10_SHARE_LABEL = "Share anonymous gameplay stats";

/** At most two properties on any event. Strings are capped to the same limit the spec used for the provider. */
export const W10_MAX_PROPS = 2;
export const W10_STRING_MAX = 255;
/** Events queued while the provider script is still loading. Not a per-frame buffer. */
export const W10_QUEUE_MAX = 100;

/** `t_b`: seconds since wake, widened so the value stays low-cardinality. */
export const W10_TB_FINE_UNTIL = 120;
export const W10_TB_FINE_STEP = 5;
export const W10_TB_MID_UNTIL = 600;
export const W10_TB_MID_STEP = 30;
export const W10_TB_COARSE_UNTIL = 1800;
export const W10_TB_COARSE_STEP = 120;

/**
 * A rogue melee kill is reported as `pack` when another living rogue is this close to the player.
 * Packs spawn 1.5–5 m apart, so 8 m is the same group, not a second fight down the street.
 */
export const W10_PACK_M = 8;
