import type { Instrument } from "../instruments";
import { staffWidth, staffX } from "../components/Staff";
import { t } from "../i18n";
import type { Tone } from "./sequence";

const ROW = 17;

/** Einfache Tabulatur; die Plätze liegen genau unter denen von Staff (gleiche Maße). null = verdeckter Ton. */
export function TabLine({ instrument, tones, current, slots, spacing }: {
  instrument: Instrument;
  tones: (Tone | null)[];
  current: number; // hervorgehobener Platz, -1 = keiner
  slots: number;
  spacing: number;
}) {
  const n = instrument.strings.length;
  const width = staffWidth(slots, 18, spacing);
  const y = (string: number) => 14 + (n - 1 - string) * ROW;
  const middle = (y(0) + y(n - 1)) / 2;
  return (
    <svg className="staff tab-line" viewBox={`0 0 ${width} ${y(0) + 14}`} role="img" aria-label={t("Tabulatur")}>
      {instrument.strings.map((s, i) => (
        <g key={i}>
          <line x1={34} x2={width - 4} y1={y(i)} y2={y(i)} className="staff-line" />
          <text x={12} y={y(i) + 5} className="fb-label" style={{ fontSize: 14 }}>{s.name}</text>
        </g>
      ))}
      {tones.map((tone, i) => {
        const x = staffX(i, 18, spacing);
        const cy = tone ? y(tone.string) : middle;
        return (
          <g key={i} className={`tab-note ${i === current ? "current" : ""} ${tone ? "" : "hidden-note"}`}>
            <rect x={x - 12} y={cy - 10} width={24} height={20} />
            <text x={x} y={cy + 6} textAnchor="middle">{tone ? tone.fret : "?"}</text>
          </g>
        );
      })}
    </svg>
  );
}
