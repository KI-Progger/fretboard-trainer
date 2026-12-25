import { describe, expect, it } from "vitest";
import { INSTRUMENTS, instrumentById } from "../instruments";
import { isNatural } from "../music/notation";
import { fullRange, seededRandom } from "../practice/generator";
import { continueSequence, heardSequence, isShown, KNOWN_AFTER, nextTone, playSequence, PPQ, replaySequence, sequenceSettingsOf, sequenceSong,
         startSequence, tonePool, type SequenceState } from "./sequence";

const bass = instrumentById("bass4");
const pool = tonePool(bass, fullRange(bass, 5), "easy");
const tone = (midi: number) => pool.find((x) => x.midi === midi)!;
const state = (midis: number[], patch: Partial<SequenceState> = {}): SequenceState =>
  ({ phase: "repeat", seq: midis.map(tone), pos: 0, errors: 0, played: {}, ...patch });

describe("Tonfolge", () => {
  it("wächst Runde für Runde um einen Ton bis zur eingestellten Länge", () => {
    const random = seededRandom(3);
    let s = startSequence(pool, random);
    for (let round = 1; round <= 5; round++) {
      expect(s).toMatchObject({ phase: "listen", pos: 0 });
      expect(s.seq.length).toBe(round);
      const before = s.seq;
      s = heardSequence(s);
      for (const x of s.seq) s = playSequence(s, x.midi, 5).state;
      expect(s.phase).toBe(round < 5 ? "right" : "finished");
      s = continueSequence(s, pool, random);
      expect(s.seq.slice(0, round)).toEqual(before);
    }
    expect(s.phase).toBe("finished");
  });

  it("nach einem Fehler dieselbe Folge noch einmal", () => {
    const { state: s, result } = playSequence(state([28, 33], { pos: 1, played: { 28: 1, 33: 2 } }), 45, 5);
    expect(result).toEqual({ kind: "wrong", octaveOff: true });
    expect(s).toMatchObject({ phase: "wrong", errors: 1, played: { 28: 1, 33: 0 } });
    expect(continueSequence(s, pool)).toMatchObject({ phase: "listen", pos: 0, seq: [{ midi: 28 }, { midi: 33 }] });
  });

  it("Töne zählen nur, wenn der Spieler dran ist; Nachklingen ist kein Fehler", () => {
    const listening = state([28], { phase: "listen" });
    expect(playSequence(listening, 28, 5)).toEqual({ state: listening });
    const second = state([28, 33], { pos: 1 });
    expect(playSequence(second, 28, 5)).toEqual({ state: second });
    expect(replaySequence(second)).toMatchObject({ phase: "listen", pos: 0 });
  });

  it("Einfach zeigt alles, Fortgeschritten nur wenig gespielte Töne, Profi nichts", () => {
    const s = state([28, 33], { played: { 28: KNOWN_AFTER, 33: KNOWN_AFTER - 1 } });
    expect([28, 33].map((m) => isShown(s, "easy", m))).toEqual([true, true]);
    expect([28, 33].map((m) => isShown(s, "advanced", m))).toEqual([false, true]);
    expect([28, 33].map((m) => isShown(s, "pro", m))).toEqual([false, false]);
  });

  it("Tonauswahl: keine direkte Wiederholung, höchstens eine Quinte, richtige Griffstelle", () => {
    for (const inst of INSTRUMENTS) {
      const random = seededRandom(1);
      const p = tonePool(inst, fullRange(inst, 5), "easy");
      let prev = nextTone(p, undefined, random);
      for (let i = 0; i < 200; i++) {
        const next = nextTone(p, prev, random);
        expect(next.midi).not.toBe(prev.midi);
        expect(Math.abs(next.midi - prev.midi)).toBeLessThanOrEqual(7);
        expect(inst.strings[next.string].midi + next.fret).toBe(next.midi);
        expect(isNatural(next.midi)).toBe(true);
        prev = next;
      }
    }
  });

  it("kleinster Übungsbereich bleibt spielbar", () => {
    const one = tonePool(bass, { strings: [0, 0], frets: [2, 2] }, "easy");
    expect(nextTone(one, one[0], Math.random)).toEqual({ midi: 30, string: 0, fret: 2 });
  });

  it("Lied für den Kern: ein Ton je Viertel, Klang zuerst", () => {
    const song = sequenceSong([tone(28), tone(33)], "bass4", "slow");
    expect(song.events.map((e) => e[0])).toEqual([0, 0, 0.9 * PPQ, PPQ, 1.9 * PPQ]);
    expect(song.events[0]).toEqual([0, 0xc0, 33, 0]);
  });

  it("Einstellungen fallen auf Standards zurück", () => {
    expect(sequenceSettingsOf({ "games.sequence": { mode: "x", length: 7 } }))
      .toEqual({ mode: "easy", notation: "both", length: 8, speed: "normal" });
  });
});
