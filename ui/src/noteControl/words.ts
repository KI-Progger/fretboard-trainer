// Notensteuerung: verteilt Noten auf die Buttons der Seite und erkennt gespielte Folgen. Ohne DOM, damit testbar.
//
// Jeder Button bekommt ein „Wort“ aus einer oder mehreren Noten. Reichen die Einzelnoten nicht, werden daraus Folgen
// (z. B. „E2 · G2“). Kein Wort ist Anfang eines anderen, sonst würde das kürzere vorschnell auslösen.

import type { Instrument } from "../instruments";
import { isNatural } from "../music/notation";

export type Word = number[]; // MIDI-Noten in Spielreihenfolge

/** Was gerade gespielt wird bzw. zum Start bereitliegt. */
export interface NoteContext {
  first?: number; // erster Ton der Übung: startet sie
  pitches: number[]; // alle Töne der Übung
  playing: boolean; // läuft: nur Noten mit Abstand zur Übung bedienen Buttons
}

/** Rolle eines Buttons (Attribut data-note-role); alle anderen bekommen eine beliebige Note. */
export type NoteRole = "start" | "stop" | "";

const EASY_FRET = 12; // Einzelnoten außerhalb von Übungen: bis zu diesem Bund
export const MIN_DISTANCE = 3; // so viele Halbtöne liegen Bedien-Noten mindestens neben den Tönen der Übung
const GOOD_DISTANCE = 5;

/** Tiefster Bund, in dem der Ton liegt (Infinity: nicht spielbar). */
export function lowestFret(inst: Instrument, midi: number): number {
  const frets = inst.strings.map((s) => midi - s.midi).filter((f) => f >= 0 && f <= inst.frets);
  return frets.length ? Math.min(...frets) : Infinity;
}

const allPitches = (inst: Instrument) =>
  [...new Set(inst.strings.flatMap((s) => Array.from({ length: inst.frets + 1 }, (_, f) => s.midi + f)))];

const distance = (midi: number, pitches: number[]) => Math.min(Infinity, ...pitches.map((p) => Math.abs(p - midi)));

/** Der Kern prüft Oktaven und Duodezimen gegen den erwarteten Ton und könnte die Note dorthin umdeuten. */
const confusable = (midi: number, pitches: number[]) => pitches.some((p) => (midi - p) % 12 === 0 || Math.abs(midi - p) === 19);

/** Noten, die in der Übung nicht vorkommen und nicht in ihrer Nähe liegen; die beste (zum Beenden) zuerst. */
export function safeNotes(inst: Instrument, pitches: number[]): number[] {
  const rank = (m: number) =>
    (distance(m, pitches) >= GOOD_DISTANCE ? 0 : 100) + (confusable(m, pitches) ? 50 : 0) + lowestFret(inst, m);
  return allPitches(inst).filter((m) => distance(m, pitches) >= MIN_DISTANCE).sort((a, b) => rank(a) - rank(b) || a - b);
}

/** Noten für die Bedienung außerhalb von Übungen: Stammtöne in tiefen Lagen zuerst. */
export function easyNotes(inst: Instrument): number[] {
  const rank = (m: number) => (isNatural(m) ? 0 : 4) + lowestFret(inst, m);
  return allPitches(inst).filter((m) => lowestFret(inst, m) <= EASY_FRET).sort((a, b) => rank(a) - rank(b) || a - b);
}

/** Freies Spielen auf der Seite: false = nein, true = beliebig (Effekte, Aufnahme …), „tuning“ = Stimmen. */
export type FreePlay = boolean | "tuning";

/** Töne beim Stimmen und Prüfen der Intonation: Leersaiten, 12. und 24. Bund. */
export const tuningPitches = (inst: Instrument) => inst.strings.flatMap((s) => [s.midi, s.midi + 12, s.midi + 24]);

/** Noten für die Bedienung im Stimmgerät: nie ein Stimmton. Direkte Nachbarn (verstimmte Saite) nur, wenn die Noten
    sonst nicht für `count` Zweierfolgen reichen. */
export function tuningNotes(inst: Instrument, count: number): number[] {
  const pitches = tuningPitches(inst);
  const easy = easyNotes(inst);
  const pool = easy.filter((m) => distance(m, pitches) >= 2);
  for (const m of easy.filter((n) => distance(n, pitches) === 1)) {
    if (pool.length * (pool.length - 1) >= count) break;
    pool.push(m);
  }
  return pool;
}

/** Signal, wenn frei gespielt wird oder keine Note genug Abstand hat: tief – hoch – tief, erst dann zählt die Note. */
export function signalOf(inst: Instrument): Word {
  const open = inst.strings.map((s) => s.midi);
  const low = Math.min(...open);
  return [low, Math.max(...open) + Math.min(EASY_FRET, inst.frets), low];
}

/** Mindestens `count` Wörter, keins Anfang eines anderen; `starts` = erlaubte erste Noten, `next` = Folgenoten.
    `minLength` 2: keine Einzelnoten. */
export function codebook(starts: number[], next: number[], count: number, minLength = 1): Word[] {
  let words: Word[] = starts.map((m) => [m]);
  if (next.length < 2) return words;
  while (words.length < count || words.some((w) => w.length < minLength)) {
    // das letzte der kürzesten Wörter verlängern (hintere Noten sind die unbequemeren)
    const len = Math.min(...words.map((w) => w.length));
    const at = words.map((w) => w.length).lastIndexOf(len);
    if (at < 0) break;
    const w = words[at];
    // dieselbe Note zweimal hintereinander wird schlechter erkannt: nur, wenn es sonst nicht mehr würden
    const follow = next.length > 2 ? next.filter((m) => m !== w[w.length - 1]) : next;
    words = [...words.slice(0, at), ...words.slice(at + 1), ...follow.map((m) => [...w, m])];
  }
  return words;
}

export interface ButtonInfo {
  role: NoteRole;
  previous?: Word; // bisheriges Wort: bleibt, wenn es noch passt
}

export interface Assignment {
  words: (Word | null)[]; // je Button; null: keine Note möglich
  signal: Word | null; // gesetzt: vor jeder Note erst das Signal spielen
}

const keyOf = (w: Word) => w.join(",");

/** Verteilt die Noten. `free`: auf der Seite wird frei gespielt, dann gilt das Signal; beim Stimmen stattdessen
    Zweierfolgen ohne die Stimmtöne. */
export function assignNotes(inst: Instrument, buttons: ButtonInfo[], ctx: NoteContext | null, free: FreePlay): Assignment {
  const safe = ctx ? safeNotes(inst, ctx.pitches) : [];
  const playing = ctx?.playing === true;
  const tuning = !playing && free === "tuning";
  const signal = playing ? safe.length === 0 : free === true;
  const pool = tuning ? tuningNotes(inst, buttons.length) : playing && !signal ? safe : easyNotes(inst);

  // Feste Noten: Start = erster Ton der Übung, Ende = beste Note abseits der Übung
  const has = (role: NoteRole) => buttons.some((b) => b.role === role);
  const start = !playing && !signal && has("start") ? ctx?.first : undefined;
  const stop = has("stop") ? (signal ? pool[0] : safe.find((m) => m !== start)) : undefined;
  const fixed = (role: NoteRole) => (role === "start" ? start : role === "stop" ? stop : undefined);

  const others = buttons.filter((b) => fixed(b.role) === undefined).length;
  // Während der Übung wirkt nur die Endnote einzeln: ein verirrter Ton soll z. B. nicht die Seite wechseln
  const book = codebook(pool.filter((m) => m !== start && m !== stop), pool, others, tuning || (playing && !signal) ? 2 : 1);
  const free_ = new Map(book.map((w) => [keyOf(w), w]));
  const words: (Word | null)[] = buttons.map((b) => {
    const f = fixed(b.role);
    if (f !== undefined) return [f];
    const kept = b.previous && free_.get(keyOf(b.previous));
    if (!kept) return null;
    free_.delete(keyOf(kept));
    return kept;
  });
  const rest = [...free_.values()].sort((a, b) => a.length - b.length);
  buttons.forEach((_, i) => {
    words[i] ??= rest.shift() ?? null;
  });
  return { words, signal: signal ? signalOf(inst) : null };
}

/** Gespielter Ton, wie ihn der Kern meldet (Teil von NoteEvent). */
export interface HeardNote {
  midi: number;
  timeMs: number;
  onsetType: "pick" | "legato";
  levelDb?: number;
  riseDb?: number; // Anstieg gegenüber dem Pegel direkt davor
  corrected?: boolean;
}

const WEAK_DB = 20; // so viel leiser als der lauteste der letzten Anschläge: Griffgeräusch, Abdämpfen, Mitschwingen
const LEVEL_COUNT = 12;

/** Erkennt Geistertöne am Pegel (Aufnahmen: echte Anschläge 0 bis −6 dB, Töne beim Abdämpfen −30 bis −50 dB). */
export class StrikeLevel {
  private levels: number[] = [];

  /** Ton aufnehmen; true: viel zu leise für einen Anschlag. Auch leise zählen mit, damit sich der Bezug anpasst. */
  isWeak(note: HeardNote): boolean {
    if (note.levelDb === undefined) return false;
    const weak = note.levelDb < Math.max(-Infinity, ...this.levels) - WEAK_DB;
    if (note.onsetType === "pick") this.levels = [...this.levels, note.levelDb].slice(-LEVEL_COUNT);
    return weak;
  }
}

const SAME_NOTE_PAUSE_MS = 250; // kürzere Lücken sind derselbe Ton: beim Ausklingen setzt die Erkennung kurz aus
const NEW_STRIKE_RISE_DB = 12; // springt der Pegel so weit hoch, war der Ton davor schon abgedämpft

/** Nach jedem Tastendruck per Note gesperrt, bis der Ton verstummt ist: Ein Anschlag drückt genau einen Button, auch
    wenn auf der nächsten Seite wieder ein Button mit derselben Note wartet. */
export class PauseGate {
  private fired: HeardNote | null = null;
  private silentSince: number | null = null;

  fire(note: HeardNote) {
    this.fired = note;
    this.silentSince = null;
  }

  /** Kein Ton klingt mehr (Meldung des Kerns) oder nur noch ein Rest beim Abdämpfen. */
  silence(timeMs: number) {
    if (this.fired && timeMs > this.fired.timeMs) this.silentSince ??= timeMs;
  }

  /** Klingt der auslösende Ton noch? */
  get ringing() {
    return this.fired !== null && this.silentSince === null;
  }

  /** „open“: Anschlag darf auslösen; „ringing“: noch der auslösende Ton; „locked“: anderer Ton ohne Pause davor. */
  check(note: HeardNote): "open" | "ringing" | "locked" {
    const f = this.fired;
    if (!f) return "open";
    const same = note.midi === f.midi;
    const since = this.silentSince ?? (note.riseDb !== undefined && note.riseDb >= NEW_STRIKE_RISE_DB ? f.timeMs : null);
    if (since === null || (same && note.timeMs - since < SAME_NOTE_PAUSE_MS)) {
      this.silentSince = null; // es klingt (wieder): neue Pause abwarten
      return same ? "ringing" : "locked";
    }
    this.fired = null;
    return "open";
  }
}

const SEQUENCE_MS = 4000; // längste Pause zwischen zwei Noten einer Folge

/** Erkennt gespielte Wörter; unpassende Noten davor werden übergangen. */
export class WordMatcher {
  private played: number[] = [];
  private lastMs = -Infinity;

  reset() {
    this.played = [];
  }

  /** Nummer des vollständig gespielten Worts, „part“ (Anfang einer Folge) oder null. `tolerant`: Töne, die in keinem
      Wort vorkommen, unterbrechen eine angefangene Folge nicht. Doppelt gemeldete Noten tun es nie. */
  play(midi: number, timeMs: number, words: Word[], tolerant = false): number | "part" | null {
    if (timeMs - this.lastMs > SEQUENCE_MS) this.reset();
    if (this.played.length > 0) {
      if (tolerant && !words.some((w) => w.includes(midi))) return null;
      const goesOn = words.some((w) => w[this.played.length] === midi && this.played.every((m, i) => m === w[i]));
      if (!goesOn && midi === this.played[this.played.length - 1]) {
        this.lastMs = timeMs;
        return "part";
      }
    }
    this.lastMs = timeMs;
    this.played.push(midi);
    for (; this.played.length > 0; this.played.shift()) {
      const n = this.played.length;
      const matches = words.findIndex((w) => w.length === n && w.every((m, i) => m === this.played[i]));
      if (matches >= 0) {
        this.reset();
        return matches;
      }
      if (words.some((w) => w.length > n && this.played.every((m, i) => m === w[i]))) return "part";
    }
    return null;
  }
}

/** Vom gemeldeten Ton zum Wort: Geistertöne aussortieren, Pause nach dem Auslösen fordern, Folgen erkennen. */
export class NoteInput {
  private level = new StrikeLevel();
  private gate = new PauseGate();
  private matcher = new WordMatcher();

  /** Angefangene Folge vergessen (andere Seite, Übung gestartet). */
  reset() {
    this.matcher.reset();
  }

  noteOff(timeMs: number) {
    this.gate.silence(timeMs);
  }

  /** Nummer des gespielten Worts, „part“, „ringing“ (Nachklang des auslösenden Tons) oder null. */
  play(note: HeardNote, words: Word[], playable: [number, number], tolerant: boolean): number | "part" | "ringing" | null {
    const weak = this.level.isWeak(note);
    const strike = !weak && note.onsetType === "pick" && !note.corrected && note.midi >= playable[0] && note.midi <= playable[1];
    if (!strike) {
      const ringing = this.gate.ringing;
      if (weak) this.gate.silence(note.timeMs); // der Pegel ist weit gefallen: der Ton ist abgedämpft
      return ringing ? "ringing" : null;
    }
    const state = this.gate.check(note);
    if (state !== "open") return state === "ringing" ? "ringing" : null;
    const hit = this.matcher.play(note.midi, note.timeMs, words, tolerant);
    if (typeof hit === "number") this.gate.fire(note);
    return hit;
  }
}
