import { useEffect, useRef, useState } from "react";
import { api, noteName } from "../api";
import type { Instrument } from "../instruments";
import { t } from "../i18n";
import { ignoredNote, LevelReference, playableRange } from "../practice/engine";
import { useNoteContext } from "../noteControl/noteControl";
import { MoleBoard } from "./MoleBoard";
import { FIRST_FRETS, fretsOf, levelCount, MOLES_PER_LEVEL, playMoles, solutions, SPEED_NAMES, startMoles, tickMoles,
         type Mole, type Speed, type MoleConfig, type MoleSettings, type MoleState } from "./moles";

const HAMMER_MS = 700; // so lange bleibt der Hammerschlag sichtbar (Animation in styles.css)
const TICK_MS = 50;

type Message = { ok: boolean; text: string } | null;

export function MoleGame({ instrument, settings, onSettingsChange, onRunningChange }: {
  instrument: Instrument; // in der eingestellten Stimmung
  settings: MoleSettings;
  onSettingsChange: (s: MoleSettings) => void;
  onRunningChange: (running: boolean) => void;
}) {
  const [game, setGame] = useState<MoleState | null>(null);
  const [struck, setStruck] = useState<Mole[]>([]);
  const [message, setMessage] = useState<Message>(null);
  const ref = useRef<MoleState | null>(null);
  const running = game !== null && game.phase !== "finished";
  const levels = levelCount(settings.maxFret);
  useEffect(() => onRunningChange(running), [running]);

  const show = (next: MoleState | null) => {
    ref.current = next;
    setGame(next);
  };
  const start = () => {
    setStruck([]);
    setMessage(null);
    show(startMoles(performance.now()));
  };

  useEffect(() => {
    if (!running) return;
    const cfg: MoleConfig = { open: instrument.strings.map((s) => s.midi), maxFret: settings.maxFret, speed: settings.speed };
    const playable = playableRange(instrument);
    const loudness = new LevelReference();
    const timers = new Set<number>();

    const clock = window.setInterval(() => {
      const next = ref.current && tickMoles(ref.current, cfg, performance.now());
      if (next !== ref.current) show(next);
    }, TICK_MS);

    const off = api.onNote((note) => {
      const s = ref.current;
      if (!s) return;
      const wanted = solutions(s.moles, cfg.open).some((x) => x.pitch === note.midi) ? note.midi : undefined;
      if (ignoredNote(note, wanted, playable, loudness.value())) return;
      loudness.add(note);
      const { state, result } = playMoles(s, cfg, note.midi, performance.now());
      if (state !== s) show(state);
      if (!result) return;
      if (result.kind === "hit") {
        const hits = result.moles;
        setStruck((w) => [...w, ...hits]);
        const id = window.setTimeout(() => {
          timers.delete(id);
          setStruck((w) => w.filter((x) => !hits.includes(x)));
        }, HAMMER_MS);
        timers.add(id);
        setMessage({ ok: true, text: hits.length > 1 ? t("{n} auf einen Streich!", { n: hits.length }) : t("Erwischt!") });
      } else {
        const n = noteName(note.midi);
        setMessage({ ok: false, text: result.needOpen
          ? t("Mehrere Maulwürfe auf der Saite – leer anschlagen!")
          : t("Daneben: {note}", { note: `${n.name}${n.octave}` }) });
      }
    });

    return () => {
      off();
      window.clearInterval(clock);
      timers.forEach((id) => window.clearTimeout(id));
      setStruck([]);
    };
  }, [running, instrument, settings.maxFret, settings.speed]);

  // Gesuchte Töne an den Kern melden (Oktavprüfung wie beim Üben)
  const expected = running ? solutions(game.moles, instrument.strings.map((s) => s.midi)).map((x) => x.pitch) : [];
  useEffect(() => void api.setExpectedNotes(expected), [expected.join(",")]);
  useEffect(() => () => void api.setExpectedNotes([]), []);

  useNoteContext(running ? {
    pitches: [...new Set(instrument.strings.flatMap((s) => Array.from({ length: settings.maxFret + 1 }, (_, f) => s.midi + f)))],
    playing: true,
  } : null);

  const frets = fretsOf(game?.level ?? 1);
  const maxChoices = Array.from({ length: instrument.frets - FIRST_FRETS + 1 }, (_, i) => FIRST_FRETS + i);

  return (
    <>
      <section className="card wide-card game-card">
        <h2>{t("Maulwurf-Alarm")}</h2>
        {!game && (
          <div className="game-intro">
            <p>{t("Maulwürfe auf dem Griffbrett! Spiel den Ton, auf dem einer sitzt, und der Hammer schlägt zu.")}</p>
            <p>{t("Sitzen mehrere auf einer Saite, schlag die Saite leer an – das erwischt sie alle.")}</p>
            <p className="hint">
              {t("Level 1 hat {first} Bünde. Nach {n} Treffern kommt ein Bund dazu, bis Bund {max} erreicht ist.",
                 { first: FIRST_FRETS, n: MOLES_PER_LEVEL, max: settings.maxFret })}
            </p>
          </div>
        )}
        <div className="practice-head">
          <label className="game-setting">
            {t("Bünde bis")}
            <select value={settings.maxFret} disabled={running}
                    onChange={(e) => onSettingsChange({ ...settings, maxFret: Number(e.target.value) })}>
              {maxChoices.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label className="game-setting">
            {t("Tempo")}
            <select value={settings.speed} disabled={running}
                    onChange={(e) => onSettingsChange({ ...settings, speed: e.target.value as Speed })}>
              {SPEED_NAMES.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
            </select>
          </label>
          <span className="hint">{instrument.name} · {t("{n} Level", { n: levels })}</span>
          <div className="practice-actions">
            {running
              ? <button data-note-role="stop" onClick={() => show(null)}>{t("Beenden")}</button>
              : <button className="primary" onClick={start}>{game ? t("Nochmal") : t("Start")}</button>}
          </div>
        </div>
      </section>

      {game && (
        <section className="card wide-card practice-stage">
            <div className="mole-stage">
              <MoleBoard instrument={instrument} frets={frets} moles={game.moles} struck={struck.filter((w) => w.fret <= frets)} />
              {game.phase !== "play" && (
                <div className="mole-overlay" role="status">
                  <strong>{game.phase === "intro" ? t("Level {n}", { n: game.level }) : t("Alle Level geschafft!")}</strong>
                  {game.phase === "intro" && <span>{t("{n} Bünde", { n: frets })}</span>}
                </div>
              )}
            </div>
            <div className="practice-feedback" aria-live="polite">
              {message && <span className={message.ok ? "ok" : "bad"}>{message.text}</span>}
            </div>
        </section>
      )}

      {game && (
        <section className="card wide-card">
          <div className="result-stats">
            <div className="accuracy good"><span>{t("Level")}</span>{game.level} / {levels}</div>
            <div><span>{t("In diesem Level")}</span>{Math.min(game.levelHits, MOLES_PER_LEVEL)} / {MOLES_PER_LEVEL}</div>
            <div><span>{t("Erwischt")}</span>{game.hits}</div>
            <div><span>{t("Entwischt")}</span>{game.escaped}</div>
            <div><span>{t("Daneben")}</span>{game.wrong}</div>
          </div>
        </section>
      )}
    </>
  );
}
