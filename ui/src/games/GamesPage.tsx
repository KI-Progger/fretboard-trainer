import { api } from "../api";
import { t, tKey } from "../i18n";
import type { Instrument } from "../instruments";
import type { InstrumentPractice, UiSettings } from "../practice/settings";
import { sequenceSettingsOf } from "./sequence";
import { SequenceGame } from "./SequenceGame";
import { moleSettingsOf } from "./moles";
import { MoleGame } from "./MoleGame";

const GAMES = [["moles", tKey("Maulwurf-Alarm")], ["sequence", tKey("Tonfolge")]] as const;

/** Rubrik „Spiele“: Auswahl und das gewählte Spiel; Einstellungen je Spiel dauerhaft gespeichert. */
export function GamesPage({ instrument, practice, ui, onUiChange }: {
  instrument: Instrument;
  practice: InstrumentPractice;
  ui: UiSettings;
  onUiChange: (ui: UiSettings) => void;
}) {
  const save = (key: string, value: unknown) => {
    api.setUiSetting(key, value);
    onUiChange({ ...ui, [key]: value });
  };
  const current = ui["games.current"] === "sequence" ? "sequence" : "moles";
  const picker = (
    <div className="segmented" role="radiogroup" aria-label={t("Spiele")}>
      {GAMES.map(([id, name]) => (
        <button key={id} role="radio" aria-checked={current === id} onClick={() => save("games.current", id)}>{t(name)}</button>
      ))}
    </div>
  );
  return current === "sequence"
    ? <SequenceGame instrument={instrument} practice={practice} settings={sequenceSettingsOf(ui)} picker={picker}
                 onSettingsChange={(s) => save("games.sequence", s)} />
    : <MoleGame instrument={instrument} settings={moleSettingsOf(ui, instrument.frets)} picker={picker}
                 onSettingsChange={(s) => save("games.moles", s)} />;
}
