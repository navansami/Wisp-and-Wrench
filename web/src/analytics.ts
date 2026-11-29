/**
 * Funnel events. W10 replaces the body with the cookieless sink (and the opt-out).
 * Until then, events are named and kept in memory only — nothing is transmitted.
 * Callers must not pass personal data.
 */
export interface TrackProps { [key: string]: string | number | boolean }

export interface TrackEvent { name: string; props?: TrackProps }

const log: TrackEvent[] = [];

export function track(name: string, props?: TrackProps) {
  const ev: TrackEvent = props ? { name, props: { ...props } } : { name };
  log.push(ev);
  if (import.meta.env.DEV) {
    (globalThis as { __rwTrack?: TrackEvent[] }).__rwTrack = log;
  }
}

export function trackedEvents(): readonly TrackEvent[] {
  return log;
}
