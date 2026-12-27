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

/** Kopplung an die Übungen (Haken im Timer): Timer und Übung starten und enden zusammen. */
export interface TimerLink {
  minutes: number | null; // Übungszeit, wenn gekoppelt; sonst null
  bound: boolean; // der laufende (bzw. zuletzt abgelaufene) Timer gehört zu einer Übung
  ready: boolean; // auf der offenen Seite lässt sich eine Übung starten
}

/** Die Übung auf der offenen Seite (angemeldet von der Übungsseite). */
export interface LinkedExercise {
  start: () => void;
  stop: () => void;
}

let state = idleTimer();
let interval: ReturnType<typeof setInterval> | undefined;
let audio: AudioContext | null = null;
let link: TimerLink = { minutes: null, bound: false, ready: false };
let exercise: LinkedExercise | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function setLink(patch: Partial<TimerLink>) {
  const next = { ...link, ...patch };
  if (next.minutes === link.minutes && next.bound === link.bound && next.ready === link.ready) return;
  link = next;
  notify();
}

function set(next: TimerState) {
  const finished = state.phase === "running" && next.phase === "done";
  state = next;
  if (state.phase === "running") interval ??= setInterval(() => set(tickTimer(state, Date.now())), 250);
  else {
    clearInterval(interval);
    interval = undefined;
  }
  if (finished) {
    chime();
    if (link.bound) exercise?.stop();
  }
  notify();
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

function begin(minutes: number, bound: boolean) {
  // Im Klick anlegen: ohne Nutzeraktion darf die WebView keinen Ton ausgeben
  try {
    audio ??= new AudioContext();
  } catch {
    audio = null;
  }
  setLink({ bound });
  set(startTimer(minutes, Date.now()));
}

export const timer = {
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  get: () => state,
  start: (minutes: number) => begin(minutes, false),
  pause: () => set(pauseTimer(state, Date.now())),
  resume: () => set(resumeTimer(state, Date.now())),
  reset: () => set(idleTimer()),

  getLink: () => link,
  /** Haken gesetzt: Übungszeit in Minuten, sonst null. */
  setLinkMinutes: (minutes: number | null) => setLink({ minutes }),
  /** Übung der offenen Seite an- bzw. abmelden (null: keine startbar). */
  setExercise: (e: LinkedExercise | null) => {
    exercise = e;
    setLink({ ready: e !== null });
  },
  startExercise: () => exercise?.start(),
  stopExercise: () => exercise?.stop(),

  // Meldungen der Übung; ohne Haken bleiben sie ohne Wirkung
  exerciseStarted: () => {
    if (link.bound && state.phase === "paused") timer.resume();
    else if (link.minutes !== null && state.phase !== "running" && state.phase !== "paused") begin(link.minutes, true);
  },
  exercisePaused: () => {
    if (link.bound) timer.pause();
  },
  /** Übung vorzeitig beendet: der Timer endet mit (nach Ablauf bleibt der Hinweis stehen). */
  exerciseEnded: () => {
    if (link.bound && (state.phase === "running" || state.phase === "paused")) timer.reset();
  },
};
