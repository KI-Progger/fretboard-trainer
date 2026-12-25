import { describe, expect, it } from "vitest";
import { INSTRUMENTS } from "../instruments";
import { freeSpots, fretsOf, GRACE_MS, INTRO_MS, levelCount, MOLES_PER_LEVEL, playMoles, solutions, startMoles, tickMoles,
         moleSettingsOf, type Mole, type MoleConfig, type MoleState } from "./moles";

const bass: MoleConfig = { open: [28, 33, 38, 43], maxFret: 5, speed: "normal" };
const mole = (id: number, string: number, fret: number, bornAt = 0): Mole => ({ id, string, fret, bornAt, leavesAt: 1e6 });
const playing = (moles: Mole[], patch: Partial<MoleState> = {}): MoleState =>
  ({ ...startMoles(0), phase: "play", nextAt: 1e6, nextId: 100, moles, ...patch });

/** Gleichmäßige Pseudozufallszahlen, damit die Simulation wiederholbar ist. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe("Maulwurf-Alarm", () => {
  it("ein Maulwurf: der Bund trifft, die leere Saite nicht", () => {
    const s = playing([mole(1, 0, 3)]);
    expect(playMoles(s, bass, 28, 0).result).toEqual({ kind: "wrong", needOpen: false });
    const { state, result } = playMoles(s, bass, 31, 0);
    expect(result?.kind).toBe("hit");
    expect(state).toMatchObject({ moles: [], hits: 1 });
  });

  it("mehrere auf einer Saite: nur leer anschlagen trifft, dann alle dieser Saite", () => {
    const s = playing([mole(1, 1, 1), mole(2, 1, 3), mole(3, 2, 2)]);
    const wrong = playMoles(s, bass, 34, 1e5);
    expect(wrong.result).toEqual({ kind: "wrong", needOpen: true });
    const { state } = playMoles(s, bass, 33, 1e5);
    expect(state.hits).toBe(2);
    expect(state.moles.map((m) => m.id)).toEqual([3]);
  });

  it("der erste Bund zählt noch kurz, wenn gerade ein zweiter Maulwurf dazukam", () => {
    const s = playing([mole(1, 1, 1, 0), mole(2, 1, 3, 5000)]);
    expect(playMoles(s, bass, 34, 5000 + GRACE_MS).state.moles.map((m) => m.id)).toEqual([2]);
    expect(playMoles(s, bass, 34, 5001 + GRACE_MS).result?.kind).toBe("wrong");
    expect(playMoles(s, bass, 36, 5000).result?.kind).toBe("wrong"); // der neue ist nicht allein
  });

  it("Nachklingen des letzten Treffers ist kein Fehler", () => {
    const s = playing([mole(1, 0, 3)], { lastPitch: 40 });
    expect(playMoles(s, bass, 40, 0)).toEqual({ state: s });
  });

  it("Level für Level ein Bund mehr, nach dem letzten ist Schluss", () => {
    expect([fretsOf(1), fretsOf(2), levelCount(5), levelCount(4)]).toEqual([4, 5, 2, 1]);
    const one = playMoles(playing([mole(1, 0, 3)], { levelHits: MOLES_PER_LEVEL - 1 }), bass, 31, 100).state;
    expect(one).toMatchObject({ level: 2, phase: "intro", levelHits: 0, introUntil: 100 + INTRO_MS });
    const two = playMoles(playing([mole(1, 0, 3)], { level: 2, levelHits: MOLES_PER_LEVEL - 1 }), bass, 31, 100).state;
    expect(two.phase).toBe("finished");
  });

  it("verschwundene Maulwürfe zählen als entwischt", () => {
    const s = playing([{ ...mole(1, 0, 3), leavesAt: 500 }, mole(2, 1, 2)]);
    expect(tickMoles(s, bass, 499)).toBe(s);
    expect(tickMoles(s, bass, 500)).toMatchObject({ escaped: 1, moles: [{ id: 2 }] });
  });

  it("jedes Instrument ist durchspielbar, jeder Ton räumt höchstens eine Saite", () => {
    for (const inst of INSTRUMENTS) {
      const cfg: MoleConfig = { open: inst.strings.map((x) => x.midi), maxFret: inst.frets, speed: "fast" };
      const random = seeded(7);
      let s = startMoles(0);
      let piled = false;
      let now = 0;
      for (; s.phase !== "finished" && now < 3.6e6; now += 100) {
        s = tickMoles(s, cfg, now, random);
        const sol = solutions(s.moles, cfg.open);
        expect(new Set(sol.map((x) => x.pitch)).size).toBe(sol.length);
        expect(s.moles.every((m) => m.fret >= 1 && m.fret <= fretsOf(s.level))).toBe(true);
        piled ||= s.moles.length > sol.length;
        if (now % 3000 === 0 && sol.length > 0) s = playMoles(s, cfg, sol[0].pitch, now).state;
      }
      expect(s.phase, inst.id).toBe("finished");
      expect(s.level).toBe(levelCount(inst.frets));
      expect(piled).toBe(true);
    }
  });

  it("neue Maulwürfe meiden Töne, die schon eine andere Saite freiräumen", () => {
    // Maulwurf auf E-Saite Bund 5 = leere A-Saite: auf der A-Saite darf sich dann kein Paar bilden
    const s = playing([mole(1, 0, 5), mole(2, 1, 2)], { level: 2 });
    expect(freeSpots(s, bass).some((x) => x.string === 1)).toBe(false);
  });

  it("Einstellungen werden auf das Instrument begrenzt", () => {
    expect(moleSettingsOf({}, 20)).toEqual({ maxFret: 12, speed: "normal" });
    expect(moleSettingsOf({ "games.moles": { maxFret: 24, speed: "x" } }, 15)).toEqual({ maxFret: 15, speed: "normal" });
  });
});
