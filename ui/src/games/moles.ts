// Spiellogik „Maulwurf-Alarm“ (ohne React): Maulwürfe erscheinen auf dem Griffbrett und werden durch den passenden
// Ton getroffen. Ein Maulwurf auf der Saite: seinen Bund greifen. Mehrere auf derselben Saite: Saite leer anschlagen.

import { tKey } from "../i18n";

export const FIRST_FRETS = 4; // Bünde in Level 1, danach je Level einer mehr
export const MOLES_PER_LEVEL = 10;
export const INTRO_MS = 2500; // Ansage vor jedem Level
/** Kommt ein zweiter Maulwurf auf die Saite, zählt der Bund des ersten noch so lange (der Ton war schon unterwegs). */
export const GRACE_MS = 700;

const MAX_PER_STRING = 3;
const PILE_UP = 0.35; // Anteil der Maulwürfe, die sich zu einem anderen auf die Saite setzen

export type Speed = "slow" | "normal" | "fast";

export const SPEED_NAMES: [Speed, string][] = [["slow", tKey("Langsam")], ["normal", tKey("Normal")], ["fast", tKey("Schnell")]];

export const SPEEDS: Record<Speed, { stayMs: number; everyMs: number; maxMoles: number }> = {
  slow: { stayMs: 10000, everyMs: 3500, maxMoles: 3 },
  normal: { stayMs: 7000, everyMs: 2300, maxMoles: 4 },
  fast: { stayMs: 4500, everyMs: 1400, maxMoles: 5 },
};

export interface Mole {
  id: number;
  string: number; // Index wie Instrument.strings (tiefste zuerst)
  fret: number;
  bornAt: number;
  leavesAt: number;
}

export interface MoleConfig {
  open: number[]; // Leersaiten (MIDI)
  maxFret: number;
  speed: Speed;
}

export interface MoleState {
  level: number; // ab 1
  phase: "intro" | "play" | "finished";
  introUntil: number;
  nextAt: number; // nächster Maulwurf
  moles: Mole[];
  levelHits: number;
  hits: number;
  escaped: number;
  wrong: number;
  lastPitch: number | null; // zuletzt getroffener Ton: klingt evtl. nach, dort erscheint nicht gleich der nächste
  nextId: number;
}

export const levelCount = (maxFret: number) => Math.max(1, maxFret - FIRST_FRETS + 1);
export const fretsOf = (level: number) => FIRST_FRETS + level - 1;

export const startMoles = (now: number): MoleState => ({
  level: 1, phase: "intro", introUntil: now + INTRO_MS, nextAt: 0, moles: [],
  levelHits: 0, hits: 0, escaped: 0, wrong: 0, lastPitch: null, nextId: 1,
});

/** Je besetzter Saite der Ton, der sie freiräumt. */
export function solutions(moles: Mole[], open: number[]): { string: number; pitch: number }[] {
  return open.flatMap((midi, string) => {
    const on = moles.filter((m) => m.string === string);
    return on.length === 0 ? [] : [{ string, pitch: on.length === 1 ? midi + on[0].fret : midi }];
  });
}

/** Freie Stellen, an denen ein neuer Maulwurf eindeutig bleibt: Derselbe Ton liegt oft auf mehreren Saiten, die
    Erkennung hört aber nur die Tonhöhe – jeder Ton darf deshalb höchstens eine Saite freiräumen. */
export function freeSpots(s: MoleState, cfg: MoleConfig): { string: number; fret: number; pileUp: boolean }[] {
  const taken = solutions(s.moles, cfg.open);
  return cfg.open.flatMap((midi, string) => {
    const on = s.moles.filter((m) => m.string === string);
    if (on.length >= MAX_PER_STRING) return [];
    const others = taken.filter((x) => x.string !== string).map((x) => x.pitch);
    return Array.from({ length: fretsOf(s.level) }, (_, i) => i + 1)
      .filter((fret) => {
        if (on.some((m) => m.fret === fret)) return false;
        const pitch = on.length === 0 ? midi + fret : midi;
        return !others.includes(pitch) && pitch !== s.lastPitch;
      })
      .map((fret) => ({ string, fret, pileUp: on.length > 0 }));
  });
}

function spawn(s: MoleState, cfg: MoleConfig, now: number, random: () => number): MoleState {
  const { stayMs, everyMs, maxMoles } = SPEEDS[cfg.speed];
  const nextAt = now + everyMs;
  if (s.moles.length >= maxMoles) return { ...s, nextAt };
  const spots = freeSpots(s, cfg);
  const pile = spots.filter((x) => x.pileUp);
  const single = spots.filter((x) => !x.pileUp);
  const pool = pile.length > 0 && (single.length === 0 || random() < PILE_UP) ? pile : single;
  if (pool.length === 0) return { ...s, nextAt };
  const { string, fret } = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
  const leavesAt = now + stayMs;
  // Maulwürfe einer Saite verschwinden gemeinsam, sonst würde aus „leer“ mitten im Anschlag wieder ein Bund
  const moles = s.moles.map((m) => (m.string === string ? { ...m, leavesAt } : m));
  return { ...s, nextAt, nextId: s.nextId + 1, moles: [...moles, { id: s.nextId, string, fret, bornAt: now, leavesAt }] };
}

/** Zeit weiterlaufen lassen; liefert denselben Zustand, wenn sich nichts geändert hat. */
export function tickMoles(s: MoleState, cfg: MoleConfig, now: number, random: () => number = Math.random): MoleState {
  if (s.phase === "finished") return s;
  if (s.phase === "intro") return now < s.introUntil ? s : spawn({ ...s, phase: "play" }, cfg, now, random);

  const moles = s.moles.filter((m) => m.leavesAt > now);
  let next = moles.length === s.moles.length ? s : { ...s, moles, escaped: s.escaped + s.moles.length - moles.length };
  // Leeres Griffbrett: nicht die ganze Pause abwarten
  const due = next.moles.length === 0 ? Math.min(next.nextAt, now + 500) : next.nextAt;
  if (due !== next.nextAt) next = { ...next, nextAt: due };
  return now >= due ? spawn(next, cfg, now, random) : next;
}

export type MoleResult =
  | { kind: "hit"; moles: Mole[] }
  | { kind: "wrong"; needOpen: boolean }; // needOpen: Bund eines Maulwurfs, der nicht allein auf der Saite ist

/** Gespielten Ton werten. result fehlt, wenn gerade nicht gespielt wird. */
export function playMoles(s: MoleState, cfg: MoleConfig, midi: number, now: number): { state: MoleState; result?: MoleResult } {
  if (s.phase !== "play") return { state: s };

  const solved = solutions(s.moles, cfg.open).find((x) => x.pitch === midi);
  const at = s.moles.filter((m) => cfg.open[m.string] + m.fret === midi);
  let gone = solved ? s.moles.filter((m) => m.string === solved.string) : [];
  if (gone.length === 0)
    gone = at.filter((m) => {
      const others = s.moles.filter((o) => o.string === m.string && o.id !== m.id);
      return others.length === 1 && others[0].bornAt > m.bornAt && now - others[0].bornAt <= GRACE_MS;
    }).slice(0, 1);

  if (gone.length === 0) {
    if (midi === s.lastPitch) return { state: s }; // Nachklingen des letzten Treffers
    return { state: { ...s, wrong: s.wrong + 1 }, result: { kind: "wrong", needOpen: at.length > 0 } };
  }

  const result: MoleResult = { kind: "hit", moles: gone };
  const next: MoleState = {
    ...s, moles: s.moles.filter((m) => !gone.includes(m)), lastPitch: midi,
    hits: s.hits + gone.length, levelHits: s.levelHits + gone.length,
  };
  if (next.levelHits < MOLES_PER_LEVEL) return { state: next, result };
  if (s.level >= levelCount(cfg.maxFret)) return { state: { ...next, moles: [], phase: "finished" }, result };
  return { state: { ...next, moles: [], level: s.level + 1, levelHits: 0, phase: "intro", introUntil: now + INTRO_MS }, result };
}

export interface MoleSettings {
  maxFret: number;
  speed: Speed;
}

export function moleSettingsOf(ui: Record<string, unknown>, frets: number): MoleSettings {
  const v = (ui["games.moles"] ?? {}) as Partial<MoleSettings>;
  const maxFret = typeof v.maxFret === "number" ? Math.round(v.maxFret) : 12;
  return {
    maxFret: Math.min(frets, Math.max(FIRST_FRETS, maxFret)),
    speed: v.speed && v.speed in SPEEDS ? v.speed : "normal",
  };
}
