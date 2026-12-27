import { describe, expect, it } from "vitest";
import { INSTRUMENTS, instrumentById } from "../instruments";
import { candidatePitches, fullRange } from "../practice/generator";
import { assignNotes, codebook, easyNotes, MIN_DISTANCE, NoteInput, safeNotes, WordMatcher, type HeardNote, type ButtonInfo, type Word } from "./words";

const guitar = instrumentById("guitar6");
const plain = (n: number): ButtonInfo[] => Array.from({ length: n }, () => ({ role: "" as const }));
const isPrefix = (a: Word, b: Word) => a.length <= b.length && a.every((m, i) => m === b[i]);
const prefixFree = (ws: Word[]) => ws.every((a, i) => ws.every((b, j) => i === j || !isPrefix(a, b)));

describe("Notensteuerung: Zuordnung", () => {
  it("gibt jedem Button eine eindeutige Note oder Folge, auch bei sehr vielen Buttons", () => {
    for (const inst of INSTRUMENTS)
      for (const n of [5, 40, 300]) {
        const words = assignNotes(inst, plain(n), null, false).words;
        expect(words.every(Boolean)).toBe(true);
        expect(prefixFree(words as Word[])).toBe(true);
      }
  });

  it("kommt auch mit zwei Noten auf beliebig viele Wörter", () => {
    const words = codebook([70, 71], [70, 71], 20);
    expect(words.length).toBeGreaterThanOrEqual(20);
    expect(prefixFree(words)).toBe(true);
  });

  it("startet mit dem ersten Ton der Übung und vergibt ihn sonst nicht", () => {
    const a = assignNotes(guitar, [...plain(30), { role: "start" }, { role: "start" }], { first: 45, pitches: [45, 47], playing: false }, false);
    expect(a.words.slice(-2)).toEqual([[45], [45]]);
    expect(a.words.slice(0, 30).every((w) => w![0] !== 45)).toBe(true);
  });

  it("beendet mit einem Ton abseits der Übung; während der Übung löst kein Übungston aus", () => {
    for (const inst of INSTRUMENTS.filter((i) => i.frets >= 20)) {
      const pitches = [...candidatePitches(inst, fullRange(inst), true).keys()];
      const a = assignNotes(inst, [...plain(40), { role: "stop" }], { pitches, playing: true }, false);
      expect(a.signal).toBeNull();
      expect(a.words[40]).toHaveLength(1);
      expect(a.words.slice(0, 40).every((w) => w!.length >= 2)).toBe(true); // ein verirrter Ton löst nichts aus
      for (const w of a.words) for (const m of w!) expect(Math.min(...pitches.map((p) => Math.abs(p - m)))).toBeGreaterThanOrEqual(MIN_DISTANCE);
      expect(prefixFree(a.words as Word[])).toBe(true);
    }
  });

  it("nimmt zum Beenden lieber keine Oktave eines Übungstons und eine bequeme Lage", () => {
    expect(safeNotes(guitar, [60, 62, 64])[0]).toBe(55); // leere G-Saite
    expect(safeNotes(guitar, [67, 76])[0]).toBe(45); // leere A-Saite; E2 (40) wäre drei Oktaven unter E5
  });

  it("verlangt das Signal, wenn die Übung das ganze Griffbrett nutzt", () => {
    const pitches = [...candidatePitches(guitar, fullRange(guitar, guitar.frets), false).keys()];
    const a = assignNotes(guitar, [{ role: "stop" }, ...plain(3)], { pitches, playing: true }, false);
    expect(a.signal).toEqual([40, 76, 40]);
    expect(prefixFree(a.words as Word[])).toBe(true);
  });

  it("behält vorhandene Noten, wenn Buttons dazukommen", () => {
    const before = assignNotes(guitar, plain(10), null, false).words;
    const after = assignNotes(guitar, [...plain(3), ...before.map((w) => ({ role: "" as const, previous: w! }))], null, false).words;
    expect(after.slice(3)).toEqual(before);
    expect(easyNotes(guitar)).toContain(after[0]![0]);
  });
});

describe("Notensteuerung: Stimmgerät", () => {
  it.each(INSTRUMENTS.map((i) => [i.id, i] as const))("%s: keine Leersaite, kein 12./24. Bund, keine Einzelnote", (_, inst) => {
    const buttons = Array.from({ length: 18 }, () => ({ role: "" as const }));
    const { words, signal } = assignNotes(inst, buttons, null, "tuning");
    const tuning = new Set(inst.strings.flatMap((s) => [s.midi, s.midi + 12, s.midi + 24]));
    expect(signal).toBeNull();
    expect(new Set(words.map((w) => w!.join())).size).toBe(18);
    for (const w of words) {
      expect(w!.length).toBe(2);
      expect(w!.some((m) => tuning.has(m))).toBe(false);
    }
  });
});

describe("Notensteuerung: Pause nach dem Auslösen", () => {
  const RANGE: [number, number] = [28, 63];
  const words = [[38], [45]];
  const D = (timeMs: number, levelDb = -5, midi = 38, riseDb = 3): HeardNote => ({ midi, timeMs, levelDb, riseDb, onsetType: "pick" });
  const fired = () => {
    const input = new NoteInput();
    expect(input.play(D(0), words, RANGE, true)).toBe(0);
    return (n: HeardNote | number) => (typeof n === "number" ? input.noteOff(n) : input.play(n, words, RANGE, true));
  };

  it("ein nachklingender Ton löst nicht noch einmal aus, auch nach Sekunden", () => {
    const play = fired();
    expect(play(D(700, -8))).toBe("ringing");
    expect(play(D(3000, -15))).toBe("ringing");
  });

  it("nach einer Pause löst dieselbe Note wieder aus", () => {
    const play = fired();
    play(500);
    expect(play(D(800))).toBe(0);
  });

  it("kurze Aussetzer beim Ausklingen sind keine Pause", () => {
    const play = fired();
    play(500);
    expect(play(D(600, -10))).toBe("ringing");
    expect(play(D(1000, -10))).toBe("ringing");
  });

  it("auch ein anderer Ton braucht vorher eine Pause", () => {
    const play = fired();
    expect(play(D(400, -5, 45))).toBeNull();
    play(600);
    expect(play(D(700, -5, 45))).toBe(1);
  });

  it("Geistertöne beim Abdämpfen verlängern die Sperre nicht", () => {
    const play = fired();
    play(500);
    expect(play(D(600, -40, 41))).toBeNull();
    expect(play(D(900))).toBe(0);
  });

  it("Pegelsprung nach dem Abdämpfen zählt als Pause, auch ohne gemeldetes Tonende", () => {
    const play = fired();
    expect(play(D(900, -5, 45, 25))).toBe(1);
  });
});

describe("Notensteuerung: echte Anschläge mit Geistertönen", () => {
  // Bass-Aufnahme: Zeit, Ton, Pegel, Anstieg; zwischen F3 und E3 meldet der Kern beim Abdämpfen D2, D2 und D1
  const recorded: [number, number, number, number][] = [
    [38403, 54, -0.6, 42.2], [40131, 53, -0.9, 29.1], [40816, 38, -33.6, -1.5], [40971, 38, -43.9, 0.3],
    [41084, 26, -36.8, 9.0], [41655, 52, 0, 29.9], [42571, 38, -42.4, 4.5], [43079, 52, 0, 34.5],
  ];
  const run = (words: number[][]) => {
    const input = new NoteInput();
    return recorded.map(([timeMs, midi, levelDb, riseDb]) =>
      input.play({ timeMs, midi, levelDb, riseDb, onsetType: "pick" }, words, [28, 63], false)).filter((r) => typeof r === "number");
  };

  it("die Folge F3 · E3 löst trotz der Geistertöne genau einmal aus", () => {
    expect(run([[53, 52], [53, 38], [38, 52]])).toEqual([0]);
  });

  it("Geistertöne allein lösen nichts aus", () => {
    expect(run([[38], [26, 52]])).toEqual([]);
  });
});

describe("Notensteuerung: Erkennen", () => {
  it("erkennt Einzelnoten und Folgen, auch nach unpassenden Noten", () => {
    const m = new WordMatcher();
    const words = [[40], [45, 50], [45, 52]];
    expect(m.play(40, 0, words)).toBe(0);
    expect(m.play(70, 100, words)).toBeNull();
    expect(m.play(45, 200, words)).toBe("part");
    expect(m.play(52, 300, words)).toBe(2);
    expect(m.play(45, 400, words)).toBe("part");
    expect(m.play(50, 9000, words)).toBeNull(); // zu lange gewartet
  });

  it("findet das Signal mitten im freien Spiel", () => {
    const m = new WordMatcher();
    const words = [[40, 76, 40, 45]];
    expect([52, 40, 40, 76, 40, 45].map((n, i) => m.play(n, i * 200, words)).pop()).toBe(0);
  });

  it("doppelt gemeldete Noten und fremde Töne unterbrechen eine Folge nicht", () => {
    const m = new WordMatcher();
    const words = [[31, 35], [35, 31]];
    expect(m.play(31, 0, words, true)).toBe("part");
    expect(m.play(31, 300, words, true)).toBe("part");
    expect(m.play(28, 600, words, true)).toBeNull();
    expect(m.play(35, 900, words, true)).toBe(0);
  });

  it("während einer Übung brechen fremde Töne die Folge ab", () => {
    const m = new WordMatcher();
    m.play(31, 0, [[31, 35]]);
    m.play(28, 300, [[31, 35]]);
    expect(m.play(35, 600, [[31, 35]])).toBeNull();
  });
});
