import { describe, expect, it } from "vitest";
import { instrumentById } from "../instruments";
import { fretboardWindowData } from "./fretboardWindow";

describe("Griffbrett-Fenster", () => {
  it("beschriftet jede Stelle mit Ton und Oktave", () => {
    const { strings } = fretboardWindowData(instrumentById("bass4"));
    expect(strings.map((s) => s.label)).toEqual(["4 E", "3 A", "2 D", "1 G"]);
    expect(strings[0].notes.slice(0, 3)).toEqual(["E1", "F1", "F♯1"]);
    expect(strings[3].notes).toHaveLength(21);
    expect(strings[3].notes[12]).toBe("G3");
  });
});
