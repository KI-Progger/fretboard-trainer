// Spiellogik „Tonfolge“ (ohne React): Die App spielt eine Tonfolge vor, der Spieler spielt sie nach. Nach jeder
// richtigen Runde kommt ein Ton dazu, bis die Folge die eingestellte Länge hat. Nach einem Fehler wird sie wiederholt.

import type { CoreSong } from "../song/songMidi";
import type { Instrument } from "../instruments";
import { candidatePitches, type PracticeRange } from "../practice/generator";
import type { Speed } from "./moles";

export type SequenceMode = "easy" | "advanced" | "pro";
export type Notation = "note" | "both" | "tab";

export const LENGTHS = [5, 8, 10, 15, 20];
export const BPM: Record<Speed, number> = { slow: 50, normal: 80, fast: 120 };
/** Fortgeschritten: So oft richtig gespielte Töne werden nicht mehr angezeigt. */
export const KNOWN_AFTER = 3;
/** Größter Sprung zum nächsten Ton (Quinte): größere sind nach Gehör kaum zu finden. */
const MAX_LEAP = 7;
export const PPQ = 960;

export interface Tone {
  midi: number;
  string: number;
  fret: number;
}

export interface SequenceSettings {
  mode: SequenceMode;
  notation: Notation;
  length: number;
  speed: Speed;
}

export interface SequenceState {
  /** listen = App spielt vor, repeat = Spieler ist dran, right/wrong = kurze Pause vor dem nächsten Vorspielen */
  phase: "listen" | "repeat" | "right" | "wrong" | "finished";
  seq: Tone[];
  pos: number; // repeat: so viele Töne sind schon richtig nachgespielt
  errors: number;
  played: Record<number, number>; // je Tonhöhe: wie oft richtig gespielt (seit dem letzten Fehler bei diesem Ton)
}

/** Töne des Übungsbereichs; Stammtöne, nur im Profi-Modus auch ♯/♭. */
export function tonePool(inst: Instrument, range: PracticeRange, mode: SequenceMode): Tone[] {
  const flat = (naturalsOnly: boolean) => [...candidatePitches(inst, range, naturalsOnly).values()].flat()
    .map(({ midi, string, fret }) => ({ midi, string, fret }));
  const naturals = mode === "pro" ? [] : flat(true);
  return new Set(naturals.map((x) => x.midi)).size > 1 ? naturals : flat(false);
}

export function nextTone(pool: Tone[], previous: Tone | undefined, random: () => number): Tone {
  const others = previous ? pool.filter((x) => x.midi !== previous.midi) : pool;
  const near = previous ? others.filter((x) => Math.abs(x.midi - previous.midi) <= MAX_LEAP) : others;
  const from = near.length > 0 ? near : others.length > 0 ? others : pool;
  // Erst die Tonhöhe wählen, dann ihre Griffstelle möglichst nah an der vorigen
  const midis = [...new Set(from.map((x) => x.midi))];
  const midi = midis[Math.min(midis.length - 1, Math.floor(random() * midis.length))];
  const at = previous?.fret ?? 0;
  return from.filter((x) => x.midi === midi).sort((a, b) => Math.abs(a.fret - at) - Math.abs(b.fret - at))[0];
}

export const startSequence = (pool: Tone[], random: () => number = Math.random): SequenceState =>
  ({ phase: "listen", seq: [nextTone(pool, undefined, random)], pos: 0, errors: 0, played: {} });

/** Vorspielen ist zu Ende: Der Spieler ist dran. */
export const heardSequence = (s: SequenceState): SequenceState => (s.phase === "listen" ? { ...s, phase: "repeat", pos: 0 } : s);

/** Folge noch einmal anhören. */
export const replaySequence = (s: SequenceState): SequenceState => (s.phase === "repeat" ? { ...s, phase: "listen", pos: 0 } : s);

export type SequenceResult = { kind: "hit" } | { kind: "wrong"; octaveOff: boolean };

export function playSequence(s: SequenceState, midi: number, length: number): { state: SequenceState; result?: SequenceResult } {
  if (s.phase !== "repeat") return { state: s };
  const target = s.seq[s.pos];
  if (midi !== target.midi) {
    if (s.pos > 0 && midi === s.seq[s.pos - 1].midi) return { state: s }; // voriger Ton klingt nach
    return {
      state: { ...s, phase: "wrong", errors: s.errors + 1, played: { ...s.played, [target.midi]: 0 } },
      result: { kind: "wrong", octaveOff: (midi - target.midi) % 12 === 0 },
    };
  }
  const pos = s.pos + 1;
  const phase = pos < s.seq.length ? "repeat" : s.seq.length < length ? "right" : "finished";
  return { state: { ...s, pos, phase, played: { ...s.played, [midi]: (s.played[midi] ?? 0) + 1 } }, result: { kind: "hit" } };
}

/** Nach der Pause: neue Runde mit einem Ton mehr bzw. dieselbe Folge noch einmal. */
export function continueSequence(s: SequenceState, pool: Tone[], random: () => number = Math.random): SequenceState {
  if (s.phase === "right") return { ...s, phase: "listen", pos: 0, seq: [...s.seq, nextTone(pool, s.seq[s.seq.length - 1], random)] };
  if (s.phase === "wrong") return { ...s, phase: "listen", pos: 0 };
  return s;
}

export const isShown = (s: SequenceState, mode: SequenceMode, midi: number) =>
  mode === "easy" || (mode === "advanced" && (s.played[midi] ?? 0) < KNOWN_AFTER);

// General-MIDI-Klang zum Instrument
function program(id: string): number {
  if (id.startsWith("bass")) return 33;
  return ({ ukulele: 24, violin: 40, viola: 41, cello: 42 } as Record<string, number>)[id] ?? 25;
}

/** Tonfolge als Lied für den Kern: ein Ton je Viertel. */
export const sequenceSong = (seq: Tone[], instrumentId: string, speed: Speed): CoreSong => ({
  ppq: PPQ,
  tempo: [[0, BPM[speed]]],
  events: [
    [0, 0xc0, program(instrumentId), 0],
    ...seq.flatMap((x, i): CoreSong["events"] => [
      [i * PPQ, 0x90, x.midi, 100],
      [(i + 0.9) * PPQ, 0x80, x.midi, 0],
    ]),
  ],
  halts: [],
});

export function sequenceSettingsOf(ui: Record<string, unknown>): SequenceSettings {
  const v = (ui["games.sequence"] ?? {}) as Partial<SequenceSettings>;
  return {
    mode: v.mode === "advanced" || v.mode === "pro" ? v.mode : "easy",
    notation: v.notation === "note" || v.notation === "tab" ? v.notation : "both",
    length: LENGTHS.includes(v.length as number) ? v.length! : 8,
    speed: v.speed && v.speed in BPM ? v.speed : "normal",
  };
}
