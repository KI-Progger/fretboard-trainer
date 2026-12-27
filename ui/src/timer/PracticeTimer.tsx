import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "../i18n";
import { clampMinutes, formatLeft, MAX_MINUTES, MIN_MINUTES, timer } from "./timer";

const PRESETS = [5, 10, 15, 20, 30, 45, 60];

const useTimer = () => useSyncExternalStore(timer.subscribe, timer.get);
export const useTimerLink = () => useSyncExternalStore(timer.subscribe, timer.getLink);

/** Übungstimer in der Kopfzeile: Knopf mit Restzeit, Einstellungen in einem Klappfeld. */
export function TimerButton({ minutes, linked, onMinutesChange, onLinkedChange }: {
  minutes: number;
  linked: boolean; // Haken: Timer und Übung starten und enden zusammen
  onMinutesChange: (m: number) => void;
  onLinkedChange: (on: boolean) => void;
}) {
  const s = useTimer();
  const link = useTimerLink();
  useEffect(() => timer.setLinkMinutes(linked ? minutes : null), [linked, minutes]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(String(minutes));
  const box = useRef<HTMLDivElement>(null);
  const active = s.phase === "running" || s.phase === "paused";

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const choose = (m: number) => {
    const v = clampMinutes(m);
    setText(String(v));
    if (v !== minutes) onMinutesChange(v);
    return v;
  };
  const typed = () => choose(text.trim() === "" ? minutes : Number(text));

  return (
    <div className="timer" ref={box}>
      <button className={`timer-button ${s.phase}`} aria-expanded={open} title={t("Übungstimer")} onClick={() => setOpen(!open)}>
        ⏱ {active ? formatLeft(s.leftMs) : t("Timer")}{s.phase === "paused" && " ⏸"}
      </button>
      {open && (
        <div className="timer-panel" role="dialog" aria-label={t("Übungstimer")}>
          {active ? (
            <>
              <div className="timer-left">{formatLeft(s.leftMs)}</div>
              {link.bound ? (
                <div className="timer-actions">
                  <button data-note-role="stop" onClick={timer.stopExercise}>{t("Übung und Timer beenden")}</button>
                </div>
              ) : <div className="timer-actions">
                {s.phase === "running"
                  ? <button onClick={timer.pause}>{t("Pause")}</button>
                  : <button className="primary" onClick={timer.resume}>{t("Fortsetzen")}</button>}
                <button onClick={timer.reset}>{t("Timer beenden")}</button>
              </div>}
            </>
          ) : (
            <form onSubmit={(e) => {
              e.preventDefault();
              const v = typed();
              if (linked) {
                timer.setLinkMinutes(v); // eben eingetippte Zeit gilt schon für diesen Start
                timer.startExercise();
              } else timer.start(v);
              setOpen(false);
            }}>
              <div className="presets">
                {PRESETS.map((m) => (
                  <button type="button" key={m} className={m === minutes ? "active" : ""} onClick={() => choose(m)}>{m}</button>
                ))}
              </div>
              <div className="timer-actions">
                <label>
                  <input type="number" min={MIN_MINUTES} max={MAX_MINUTES} value={text} aria-label={t("Übungszeit in Minuten")}
                         onChange={(e) => setText(e.target.value)} onBlur={typed} /> {t("Minuten")}
                </label>
                <button type="submit" className="primary" data-note-role={linked ? "start" : undefined} disabled={linked && !link.ready}>
                  {linked ? t("Übung starten") : t("Timer starten")}
                </button>
              </div>
              <label className="timer-link">
                <input type="checkbox" checked={linked} onChange={(e) => onLinkedChange(e.target.checked)} />
                <span>{t("Mit der Übung starten und beenden")}</span>
              </label>
              {linked && !link.ready && <p className="hint">{t("Der Timer startet mit der nächsten Übung unter „Üben“ oder „Kurse“.")}</p>}
            </form>
          )}
        </div>
      )}
    </div>
  );
}

/** Hinweis auf jeder Seite, wenn die Übungszeit abgelaufen ist. */
export function TimerBanner() {
  const s = useTimer();
  const link = useTimerLink();
  if (s.phase !== "done") return null;
  const minutes = Math.round(s.totalMs / 60000);
  const linked = link.minutes !== null;
  return (
    <section className="card wide-card update-banner timer-banner" role="alert">
      <span>{t("⏱ Die Zeit ist um – {n} min geübt.", { n: minutes })}</span>
      <span className="update-actions">
        <button className="primary" onClick={timer.reset}>{t("OK")}</button>
        {linked
          ? link.ready && <button data-note-role="start" onClick={timer.startExercise}>{t("Nochmal {n} min", { n: link.minutes! })}</button>
          : <button onClick={() => timer.start(minutes)}>{t("Nochmal {n} min", { n: minutes })}</button>}
      </span>
    </section>
  );
}
