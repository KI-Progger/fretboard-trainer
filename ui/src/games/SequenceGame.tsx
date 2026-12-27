import { useEffect, useMemo, useRef, useState } from "react";
import { api, noteName } from "../api";
import { Fretboard } from "../calibration/Fretboard";
import { Staff, type StaffNote } from "../components/Staff";
import type { Instrument } from "../instruments";
import { t, tKey } from "../i18n";
import { clefById, spell } from "../music/notation";
import { ignoredNote, LevelReference, playableRange } from "../practice/engine";
import type { InstrumentPractice } from "../practice/settings";
import { useNoteContext } from "../noteControl/noteControl";
import { continueSequence, heardSequence, isShown, KNOWN_AFTER, LENGTHS, playSequence, PPQ, replaySequence, sequenceSong, startSequence, tonePool,
         type Notation, type SequenceMode, type SequenceSettings, type SequenceState } from "./sequence";
import { TabLine } from "./TabLine";
import { SPEED_NAMES, type Speed } from "./moles";

const MODES: [SequenceMode, string][] = [["easy", tKey("Einfach")], ["advanced", tKey("Fortgeschritten")], ["pro", tKey("Profi")]];
const NOTATIONS: [Notation, string][] = [["note", tKey("Nur Noten")], ["both", tKey("Noten + Tabulatur")], ["tab", tKey("Nur Tabulatur")]];
const PAUSE_MS = { right: 1100, wrong: 1600 };
const TAIL_MS = 150; // Ausklang des letzten vorgespielten Tons, bevor der Spieler dran ist
const VOLUME = 0.4; // Vorspielen deutlich unter voller Lautstärke (rund -8 dB)
const SPACING = 3.2;

type Message = { ok: boolean; text: string } | null;

export function SequenceGame({ instrument, practice, settings, onSettingsChange, onRunningChange }: {
  instrument: Instrument; // in der eingestellten Stimmung
  practice: InstrumentPractice; // Übungsbereich und Schlüssel
  settings: SequenceSettings;
  onSettingsChange: (s: SequenceSettings) => void;
  onRunningChange: (running: boolean) => void;
}) {
  const [game, setGame] = useState<SequenceState | null>(null);
  const [sounding, setSounding] = useState(-1); // Vorspielen: Index des klingenden Tons
  const [message, setMessage] = useState<Message>(null);
  const [error, setError] = useState("");
  const ref = useRef<SequenceState | null>(null);
  const { mode, notation, length, speed } = settings;
  const { strings, frets } = practice.range;
  const pool = useMemo(() => tonePool(instrument, { strings, frets }, mode), [instrument, mode, strings.join(), frets.join()]);
  const running = game !== null && game.phase !== "finished";
  const phase = game?.phase;
  useEffect(() => onRunningChange(running), [running]);

  const show = (next: SequenceState | null) => {
    ref.current = next;
    setGame(next);
  };
  const start = () => {
    setMessage(null);
    setError("");
    show(startSequence(pool));
  };

  // Vorspielen über den Kern; danach ist der Spieler dran
  useEffect(() => {
    if (phase !== "listen" || !ref.current) return;
    let alive = true;
    let started = false; // Meldungen des vorigen Lieds überspringen
    let tail: number | undefined;
    const { seq } = ref.current;
    setSounding(-1);
    const off = api.onSongPosition((p) => {
      if (!alive || tail !== undefined) return;
      if (p.playing) {
        started = true;
        setSounding(Math.min(seq.length - 1, Math.floor(p.tick / PPQ)));
      } else if (started && p.finished) {
        tail = window.setTimeout(() => {
          setSounding(-1);
          setMessage(null);
          if (ref.current) show(heardSequence(ref.current));
        }, TAIL_MS + p.latencyMs);
      }
    });
    void api.songLoad(sequenceSong(seq, instrument.id, speed)).then((r) => {
      if (!alive) return;
      if (!r.soundFont) {
        setError(t("Soundfont nicht geladen"));
        show(null);
        return;
      }
      api.songSetRange(0, seq.length * PPQ, false);
      api.songSetSpeed(1);
      api.songSetWaitMode(false);
      api.songSetMetronome(false, 0);
      api.songSetChannelGains(new Array(16).fill(VOLUME));
      api.songPlay(false);
    });
    return () => {
      alive = false;
      off();
      window.clearTimeout(tail);
      api.songPause();
    };
  }, [phase]);

  // Kurze Pause nach der Runde bzw. nach einem Fehler
  useEffect(() => {
    if (phase !== "right" && phase !== "wrong") return;
    const id = window.setTimeout(() => ref.current && show(continueSequence(ref.current, pool)), PAUSE_MS[phase]);
    return () => window.clearTimeout(id);
  }, [phase]);

  // Gespielte Töne
  useEffect(() => {
    if (!running) return;
    const playable = playableRange(instrument);
    const loudness = new LevelReference();
    return api.onNote((note) => {
      const s = ref.current;
      if (s?.phase !== "repeat" || ignoredNote(note, s.seq[s.pos].midi, playable, loudness.value())) return;
      loudness.add(note);
      const { state, result } = playSequence(s, note.midi, length);
      if (state !== s) show(state);
      if (!result) return;
      if (result.kind === "hit")
        setMessage({ ok: true, text: state.phase === "finished" ? t("Geschafft – {n} Töne nachgespielt!", { n: length })
          : state.phase === "right" ? t("Richtig! Jetzt kommt ein Ton dazu.") : t("Richtig") });
      else {
        const played = `${spell(note.midi).name}${noteName(note.midi).octave}`;
        setMessage({ ok: false, text: `${t("Gespielt: {note}", { note: played })} – ${result.octaveOff
          ? t("richtiger Ton, aber falsche Oktave") : t("hör noch einmal zu")}` });
      }
    });
  }, [running, instrument, length]);

  // Gesuchten Ton an den Kern melden (Oktavprüfung wie beim Üben)
  const expected = game?.phase === "repeat" ? game.seq[game.pos].midi : null;
  useEffect(() => void api.setExpectedNotes(expected === null ? [] : [expected]), [expected]);
  useEffect(() => () => void api.setExpectedNotes([]), []);

  useNoteContext(running ? { pitches: [...new Set(pool.map((x) => x.midi))], playing: true } : null);

  // Sichtbar ist, was schon erklungen bzw. richtig nachgespielt ist – der Rest bleibt ein Fragezeichen
  const reached = !game ? 0 : game.phase === "listen" ? sounding + 1 : game.pos;
  const visible = game?.seq.map((x, i) => (i < reached && isShown(game, mode, x.midi) ? x : null)) ?? [];
  const current = !game ? -1 : game.phase === "listen" ? sounding : game.phase === "repeat" ? game.pos : -1;
  const spot = reached > 0 ? visible[reached - 1] : null;
  const staffNotes: StaffNote[] = visible.map((x, i) => ({
    midi: x?.midi ?? 0, hidden: !x, state: i === current ? "current" : x ? "plain" : "upcoming",
  }));

  const select = <K extends "mode" | "notation" | "speed">(key: K, label: string, options: [SequenceSettings[K], string][]) => (
    <label className="game-setting">
      {label}
      <select value={settings[key]} disabled={running}
              onChange={(e) => onSettingsChange({ ...settings, [key]: e.target.value })}>
        {options.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <section className="card wide-card game-card">
        <h2>{t("Tonfolge")}</h2>
        {!game && (
          <div className="game-intro">
            <p>{t("Hör zu und spiel nach: Nach jeder richtigen Runde kommt ein Ton dazu, bis die Folge {n} Töne hat.", { n: length })}</p>
            <p>
              {mode === "easy" ? t("Einfach: Noten und Griffstelle der vorgespielten Töne werden angezeigt.")
                : mode === "advanced" ? t("Fortgeschritten: Töne, die du {n}-mal richtig gespielt hast, werden nicht mehr angezeigt. Nach einem Fehler erscheint der Ton wieder.", { n: KNOWN_AFTER })
                  : t("Profi: keine Anzeige, nur nach Gehör. Auch Töne mit ♯ und ♭ kommen vor.")}
            </p>
            <p className="hint">{t("Die Töne kommen aus deinem Übungsbereich (Seite Üben → Übungsbereich & Stimmung).")}</p>
            {error && <p className="error">{error}</p>}
          </div>
        )}
        <div className="practice-head">
          {select("mode", t("Modus"), MODES)}
          {select("notation", t("Anzeige"), NOTATIONS)}
          <label className="game-setting">
            {t("Töne")}
            <select value={length} disabled={running} onChange={(e) => onSettingsChange({ ...settings, length: Number(e.target.value) })}>
              {LENGTHS.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {select("speed", t("Tempo"), SPEED_NAMES as [Speed, string][])}
          <div className="practice-actions">
            {phase === "repeat" && <button onClick={() => show(replaySequence(ref.current!))}>{t("Nochmal anhören")}</button>}
            {running
              ? <button data-note-role="stop" onClick={() => show(null)}>{t("Beenden")}</button>
              : <button className="primary" onClick={start}>{game ? t("Nochmal") : t("Start")}</button>}
          </div>
        </div>
      </section>

      {game && (
        <section className="card wide-card practice-stage sequence-stage">
            <div className="sequence-status" role="status">
              {phase === "listen" ? t("Hör zu …")
                : phase === "repeat" ? t("Du bist dran: Ton {n} von {total}", { n: game.pos + 1, total: game.seq.length })
                  : phase === "finished" ? t("Geschafft!") : " "}
            </div>
            <div className="practice-feedback" aria-live="polite">
              {message && <span className={message.ok ? "ok" : "bad"}>{message.text}</span>}
            </div>
            {mode !== "pro" && (
              <>
                {notation !== "tab" && (
                  <Staff clef={clefById(practice.clef)} notes={staffNotes} sizeFor={pool.map((x) => x.midi)}
                         slots={Math.max(8, length)} spacing={SPACING} />
                )}
                {notation !== "note" && (
                  <TabLine instrument={instrument} tones={visible} current={current} slots={Math.max(8, length)} spacing={SPACING} />
                )}
                <Fretboard instrument={instrument} notes={spot ? [{ ...spot, type: "pick" }] : []}
                           states={[phase === "listen" ? "current" : "correct"]} spotLabel={(x) => spell(x.midi).name}
                           fretCount={Math.max(5, frets[1])} activeFrets={frets} activeStrings={strings} />
              </>
            )}
        </section>
      )}

      {game && (
        <section className="card wide-card">
          <div className="result-stats">
            <div className="accuracy good"><span>{t("Länge der Folge")}</span>{game.seq.length} / {length}</div>
            <div><span>{t("Fehler")}</span>{game.errors}</div>
          </div>
        </section>
      )}
    </>
  );
}
