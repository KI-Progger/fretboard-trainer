import { useState } from "react";
import { api } from "../api";
import type { Instrument } from "../instruments";
import type { InstrumentPractice, UiSettings } from "../practice/settings";
import { sequenceSettingsOf } from "./sequence";
import { SequenceGame } from "./SequenceGame";
import { moleSettingsOf } from "./moles";
import { MoleGame } from "./MoleGame";

/** Rubrik „Spiele“: alle Spiele untereinander, jedes in eigenem Kasten; während eines läuft, ist nur dieses zu sehen.
    Einstellungen je Spiel dauerhaft gespeichert. */
export function GamesPage({ instrument, practice, ui, onUiChange }: {
  instrument: Instrument;
  practice: InstrumentPractice;
  ui: UiSettings;
  onUiChange: (ui: UiSettings) => void;
}) {
  const [running, setRunning] = useState<"moles" | "sequence" | null>(null);
  const save = (key: string, value: unknown) => {
    api.setUiSetting(key, value);
    onUiChange({ ...ui, [key]: value });
  };
  return (
    <>
      {running !== "sequence" && (
        <MoleGame instrument={instrument} settings={moleSettingsOf(ui, instrument.frets)}
                  onSettingsChange={(s) => save("games.moles", s)} onRunningChange={(on) => setRunning(on ? "moles" : null)} />
      )}
      {running !== "moles" && (
        <SequenceGame instrument={instrument} practice={practice} settings={sequenceSettingsOf(ui)}
                      onSettingsChange={(s) => save("games.sequence", s)} onRunningChange={(on) => setRunning(on ? "sequence" : null)} />
      )}
    </>
  );
}
