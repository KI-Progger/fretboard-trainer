import { t } from "../i18n";
import { useSignal, wordText } from "./noteControl";

/** Schalter in der Kopfzeile; zeigt auch das Signal, das beim freien Spielen vor jeder Note steht. */
export function NoteControlButton({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const signal = useSignal();
  return (
    <>
      <button className={`note-control ${on ? "on" : ""}`} aria-pressed={on} onClick={() => onChange(!on)}
              title={t("Buttons mit dem Instrument bedienen: Jeder Button zeigt die Note, die ihn drückt.")}>
        ♪ {t("Notensteuerung")}
      </button>
      {on && signal && (
        <span className="hint note-signal" title={t("Hier wird frei gespielt. Damit nichts versehentlich auslöst, zuerst das Signal ◆ spielen, dann die Note des Buttons.")}>
          ◆ = {wordText(signal)}
        </span>
      )}
    </>
  );
}
