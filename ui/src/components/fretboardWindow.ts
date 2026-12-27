// Griffbrett in eigenem Fenster: Der Kern zeichnet es; hier entstehen die Beschriftungen in Stimmung und Sprache.

import { stringNumber, type Instrument } from "../instruments";
import { t } from "../i18n";
import { noteName } from "../music/names";

export interface FretboardWindowData {
  title: string;
  open: string; // Beschriftung der leeren Saiten
  fretted: boolean;
  strings: { label: string; midi: number; notes: string[] }[]; // tiefste zuerst; notes[Bund] mit Oktave
}

export const fretboardWindowData = (inst: Instrument): FretboardWindowData => ({
  title: t("Griffbrett – {name}", { name: inst.name }),
  open: t("leer"),
  fretted: inst.fretted,
  strings: inst.strings.map((s, i) => ({
    label: `${stringNumber(inst, i)} ${s.name}`,
    midi: s.midi,
    notes: Array.from({ length: inst.frets + 1 }, (_, fret) => {
      const n = noteName(s.midi + fret);
      return `${n.name}${n.octave}`;
    }),
  })),
});
