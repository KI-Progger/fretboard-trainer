import { stringNumber, type Instrument } from "../instruments";
import { t } from "../i18n";
import type { Mole } from "./moles";

const LABEL_W = 34;
const OPEN_W = 26;
const FRET_W = 78;
const STRING_GAP = 46;
const TOP = 34;
const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];

function MoleFigure({ hit }: { hit?: boolean }) {
  return (
    <>
      <path d="M -15 14 V -4 A 15 16 0 0 1 15 -4 V 14 Z" className="mole-body" />
      <ellipse cx={0} cy={3} rx={9} ry={6.5} className="mole-snout" />
      {hit ? (
        <path d="M -9 -9 l 6 5 m 0 -5 l -6 5 M 3 -9 l 6 5 m 0 -5 l -6 5" className="mole-dizzy" />
      ) : (
        <>
          <circle cx={-6} cy={-6} r={2.2} className="mole-eye" />
          <circle cx={6} cy={-6} r={2.2} className="mole-eye" />
        </>
      )}
      <ellipse cx={0} cy={0} rx={3.4} ry={2.4} className="mole-nose" />
      <rect x={-2.5} y={5} width={5} height={4} rx={1} className="mole-teeth" />
    </>
  );
}

/** Griffbrett des Spiels (höchste Saite oben wie in der Tabulatur) mit Maulwürfen und Hammerschlägen. */
export function MoleBoard({ instrument, frets, moles, struck }: {
  instrument: Instrument;
  frets: number;
  moles: Mole[];
  struck: Mole[]; // gerade getroffen: Hammerschlag zeigen
}) {
  const n = instrument.strings.length;
  const nutX = LABEL_W + OPEN_W;
  const width = nutX + frets * FRET_W + 10;
  const bottom = TOP + (n - 1) * STRING_GAP;
  const height = bottom + 48;
  const y = (string: number) => TOP + (n - 1 - string) * STRING_GAP;
  const x = (fret: number) => nutX + (fret - 0.5) * FRET_W;
  const numbers = Array.from({ length: frets }, (_, i) => i + 1);
  const place = (m: Mole) => `translate(${x(m.fret)} ${y(m.string)})`;

  return (
    <svg className="mole-board" viewBox={`0 0 ${width} ${height}`} style={{ maxWidth: width * 1.4 }} role="img"
         aria-label={t("Griffbrett {name} mit {n} Maulwürfen", { name: instrument.name, n: moles.length })}>
      <rect x={nutX} y={TOP - 24} width={frets * FRET_W} height={bottom - TOP + 48} className="fb-wood" rx={4} />
      {INLAYS.filter((f) => f <= frets).map((f) => <circle key={f} cx={x(f)} cy={(TOP + bottom) / 2} r={6} className="fb-inlay" />)}
      {frets >= 12 && [0.5, n - 1.5].map((s) => <circle key={s} cx={x(12)} cy={TOP + s * STRING_GAP} r={6} className="fb-inlay" />)}
      {numbers.map((f) => (
        <line key={f} x1={nutX + f * FRET_W} x2={nutX + f * FRET_W} y1={TOP - 24} y2={bottom + 24}
              className={instrument.fretted ? "fb-fret" : "fb-position"} />
      ))}
      <line x1={nutX} x2={nutX} y1={TOP - 24} y2={bottom + 24} className="fb-nut" />
      {instrument.strings.map((s, i) => (
        <g key={i}>
          <line x1={LABEL_W + 6} x2={width - 10} y1={y(i)} y2={y(i)} className="fb-string"
                strokeWidth={1.2 + (i < n / 2 ? (n / 2 - i) * 0.5 : 0)} />
          <text x={LABEL_W - 4} y={y(i) + 5} className="fb-label" textAnchor="end">
            {instrument.fretted ? `${stringNumber(instrument, i)} ${s.name}` : s.name}
          </text>
        </g>
      ))}
      {numbers.map((f) => <text key={f} x={x(f)} y={height - 6} className="fb-num" textAnchor="middle">{f}</text>)}

      {moles.map((m) => (
        <g key={m.id} transform={place(m)} data-string={m.string} data-fret={m.fret}>
          <ellipse cx={0} cy={13} rx={23} ry={7} className="mole-hole" />
          <g className="mole-up"><MoleFigure /></g>
          <path d="M -23 13 A 23 7 0 0 0 23 13 L 23 15 A 23 7 0 0 1 -23 15 Z" className="mole-rim" />
        </g>
      ))}

      {struck.map((m) => (
        <g key={`w${m.id}`} transform={place(m)} className="struck">
          <ellipse cx={0} cy={13} rx={23} ry={7} className="mole-hole" />
          <g className="mole-squash"><MoleFigure hit /></g>
          <g className="mole-hammer">
            <rect x={6} y={-20} width={40} height={6} rx={3} className="hammer-handle" />
            <rect x={-12} y={-30} width={20} height={26} rx={4} className="hammer-head" />
          </g>
        </g>
      ))}
    </svg>
  );
}
