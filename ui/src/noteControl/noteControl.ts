// Notensteuerung in der Oberfläche: sucht die sichtbaren Buttons, schreibt ihre Note hinein (Attribut data-note,
// angezeigt per CSS) und drückt sie, wenn die Note gespielt wird. Arbeitet auf dem DOM, damit wirklich jeder Button
// erfasst ist, auch in Teilen der Oberfläche, die davon nichts wissen.

import { useEffect, useSyncExternalStore } from "react";
import { api, noteName, setNoteFilter, type NoteEvent } from "../api";
import type { Instrument } from "../instruments";
import { playableRange } from "../practice/engine";
import { assignNotes, NoteInput, type FreePlay, type NoteContext, type NoteRole, type Word } from "./words";

const SCAN_MS = 150; // Änderungen der Seite gesammelt übernehmen

let inst: Instrument | null = null; // null: ausgeschaltet
let free: FreePlay = false;
const contexts = new Map<symbol, NoteContext>();
let signal: Word | null = null;
let buttons: HTMLButtonElement[] = [];
let words: Word[] = [];
const wordOf = new WeakMap<Element, Word>();
const wordByLabel = new Map<string, Word>(); // gleiche Note nach Seitenwechsel
let input = new NoteInput();

const listeners = new Set<() => void>();

export const noteText = (midi: number) => {
  const n = noteName(midi);
  return `${n.name}${n.octave}`;
};
export const wordText = (w: Word) => w.map(noteText).join(" · ");

/** Laufende Übung vor bereitliegender. */
const context = () => {
  const all = [...contexts.values()];
  return all.find((c) => c.playing) ?? all[all.length - 1] ?? null;
};

const labelOf = (b: HTMLButtonElement) => `${b.textContent}|${b.getAttribute("aria-label") ?? ""}|${b.title}`;

function scan() {
  if (!inst) return;
  buttons = [...document.querySelectorAll("button")].filter((b) => !b.disabled && b.getClientRects().length > 0);
  const seen = new Map<string, number>();
  const labels = buttons.map((b) => {
    const l = labelOf(b);
    const n = (seen.get(l) ?? 0) + 1;
    seen.set(l, n);
    return `${l}#${n}`;
  });
  const infos = buttons.map((b, i) => ({
    role: (b.dataset.noteRole ?? "") as NoteRole,
    previous: wordOf.get(b) ?? wordByLabel.get(labels[i]),
  }));
  const a = assignNotes(inst, infos, context(), free);
  const shown = new Set<Element>();
  words = [];
  const pressed: HTMLButtonElement[] = [];
  buttons.forEach((b, i) => {
    const w = a.words[i];
    if (!w) return;
    if (!context()?.playing && !infos[i].role) {
      wordOf.set(b, w);
      wordByLabel.set(labels[i], w);
    }
    pressed.push(b);
    words.push(a.signal ? [...a.signal, ...w] : w);
    shown.add(b);
    const text = (a.signal ? "◆ " : "") + wordText(w);
    if (b.dataset.note !== text) b.dataset.note = text;
  });
  buttons = pressed;
  document.querySelectorAll<HTMLElement>("[data-note]").forEach((b) => !shown.has(b) && delete b.dataset.note);
  if (a.signal?.join() !== signal?.join()) {
    signal = a.signal;
    listeners.forEach((fn) => fn());
  }
}

/** Übung gestartet/beendet: Zuordnung sofort wechseln, damit kein Ton der Übung noch einen Button drückt. */
function rescan() {
  input.reset();
  scan();
}

function press(b: HTMLButtonElement) {
  if (!b.isConnected || b.disabled) return;
  b.animate?.([{ boxShadow: "0 0 0 4px var(--accent)" }, { boxShadow: "0 0 0 0 transparent" }], 500);
  b.click();
}

/** Gespielte Note auswerten; true: gehört der Steuerung und zählt nicht als gespielter Ton. */
function handle(note: NoteEvent): boolean {
  if (!inst || document.visibilityState !== "visible") return false;
  // Während einer Übung nicht tolerant: ihre Töne sollen eine angefangene Folge abbrechen
  const hit = input.play(note, words, playableRange(inst), !context()?.playing);
  if (hit === null) return false;
  if (hit === "ringing") return true; // Nachklang zählt auch in der gestarteten Übung nicht
  if (hit === "part") return signal === null && free !== "tuning"; // im Stimmgerät alles weiter anzeigen
  const b = buttons[hit];
  queueMicrotask(() => press(b)); // erst die übrigen Empfänger der Note bedienen
  return true;
}

/** Einmal in der App: Steuerung ein-/ausschalten und die Seite beobachten. */
export function useNoteControl(instrument: Instrument | null, freePlay: FreePlay) {
  useEffect(() => {
    free = freePlay;
    rescan();
  }, [freePlay]);
  useEffect(() => {
    if (!instrument) return;
    inst = instrument;
    input = new NoteInput();
    rescan();
    // Jede Note nur einmal auswerten, egal wie viele Empfänger sie hat
    let last: { note: NoteEvent; mine: boolean } | null = null;
    setNoteFilter((note) => {
      if (last?.note !== note) last = { note, mine: handle(note) };
      return last.mine;
    });
    const off = api.onNote(() => undefined); // auch ohne andere Empfänger auswerten
    const offEnd = api.onNoteOff((e) => input.noteOff(e.timeMs));
    let pending: number | undefined;
    const observer = new MutationObserver(() => {
      pending ??= window.setTimeout(() => {
        pending = undefined;
        scan();
      }, SCAN_MS);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "data-note-role"] });
    return () => {
      observer.disconnect();
      window.clearTimeout(pending);
      off();
      offEnd();
      setNoteFilter(null);
      inst = null;
      signal = null;
      document.querySelectorAll<HTMLElement>("[data-note]").forEach((b) => delete b.dataset.note);
      listeners.forEach((fn) => fn());
    };
  }, [instrument]);
}

/** Signal, das gerade vor jeder Note zu spielen ist (null: keins). */
export const useSignal = () => useSyncExternalStore((fn) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}, () => signal);

/** Übung oder Spiel meldet seine Töne an (null: nichts anzumelden). */
export function useNoteContext(ctx: NoteContext | null) {
  const key = ctx ? `${ctx.first ?? ""}|${ctx.playing}|${ctx.pitches.join()}` : "";
  useEffect(() => {
    if (!ctx) return;
    const id = Symbol();
    contexts.set(id, ctx);
    rescan();
    return () => {
      contexts.delete(id);
      rescan();
    };
  }, [key]);
}
