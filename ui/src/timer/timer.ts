// Übungstimer: zählt eine feste Übungszeit herunter. Lebt außerhalb von React, damit er bei Seiten- und
// Sprachwechsel weiterläuft. Gerechnet wird mit Zeitpunkten, nicht mit Ticks (gedrosselte Hintergrund-Timer).

export type TimerPhase = "idle" | "running" | "paused" | "done";

export interface TimerState {
  phase: TimerPhase;
  totalMs: number;
  endsAt: number; // nur „running“
  leftMs: number; // Restzeit (running: Stand des letzten Ticks)
}

export const MIN_MINUTES = 1;
export const MAX_MINUTES = 240;
export const DEFAULT_MINUTES = 20;

export const clampMinutes = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(v))) : DEFAULT_MINUTES;

export const idleTimer = (): TimerState => ({ phase: "idle", totalMs: 0, endsAt: 0, leftMs: 0 });

export const startTimer = (minutes: number, now: number): TimerState => {
  const totalMs = clampMinutes(minutes) * 60000;
  return { phase: "running", totalMs, endsAt: now + totalMs, leftMs: totalMs };
};

export function tickTimer(s: TimerState, now: number): TimerState {
  if (s.phase !== "running") return s;
  const leftMs = Math.max(0, s.endsAt - now);
  return { ...s, leftMs, phase: leftMs > 0 ? "running" : "done" };
}

export function pauseTimer(s: TimerState, now: number): TimerState {
  const cur = tickTimer(s, now);
  return cur.phase === "running" ? { ...cur, phase: "paused" } : cur;
}

export const resumeTimer = (s: TimerState, now: number): TimerState =>
  s.phase === "paused" ? { ...s, phase: "running", endsAt: now + s.leftMs } : s;

/** Restzeit als m:ss (aufgerundet, damit 0:00 erst am Ende erscheint). */
export function formatLeft(ms: number): string {
  const sec = Math.ceil(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

// --- Laufender Timer der App ---

let state = idleTimer();
let interval: ReturnType<typeof setInterval> | undefined;
let audio: AudioContext | null = null;
const listeners = new Set<() => void>();

function set(next: TimerState) {
  const finished = state.phase === "running" && next.phase === "done";
  state = next;
  if (state.phase === "running") interval ??= setInterval(() => set(tickTimer(state, Date.now())), 250);
  else {
    clearInterval(interval);
    interval = undefined;
  }
  if (finished) chime();
  listeners.forEach((fn) => fn());
}

/** Drei kurze Töne über die Standard-Ausgabe des Systems. */
function chime() {
  if (!audio) return;
  const ctx = audio;
  void ctx.resume().then(() => {
    [0, 0.3, 0.6].forEach((at, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = ctx.currentTime + at;
      osc.frequency.value = [659, 784, 1047][i];
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (i === 2 ? 1.2 : 0.35));
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 1.3);
    });
  }).catch(() => undefined); // ohne Ton bleibt der Hinweis auf dem Bildschirm
}

export const timer = {
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  get: () => state,
  start: (minutes: number) => {
    // Im Klick anlegen: ohne Nutzeraktion darf die WebView keinen Ton ausgeben
    try {
      audio ??= new AudioContext();
    } catch {
      audio = null;
    }
    set(startTimer(minutes, Date.now()));
  },
  pause: () => set(pauseTimer(state, Date.now())),
  resume: () => set(resumeTimer(state, Date.now())),
  reset: () => set(idleTimer()),
};
