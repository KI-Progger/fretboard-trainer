// Kurse (Module): Ordner mit module.json und Übungsdateien (Guitar Pro oder alphaTex). Das Format ist in
// MODULE.md beschrieben; hier wird es gelesen, geprüft und in Einstellungen für die Übungsseite übersetzt.

import { clampTempo, type SongSettings } from "../song/songPractice";
import type { ModeChoice } from "../practice/timing";
import { t } from "../i18n";

export interface ModuleExercise {
  id: string;
  title: string;
  description?: string;
  file: string; // relativ zum Modulordner
  track: number; // Spur in der Datei (0 = erste)
  bars?: [number, number]; // Taktbereich, 1-basiert, inklusive
  mode: ModeChoice; // Spielmodus beim Start ("auto" = nach Stufe)
  loop: boolean;
  tempo?: { start: number; target?: number; step?: number }; // Prozent vom Tempo der Datei
  guide?: ExerciseGuide; // Anleitung vor der Übung
}

/** Anleitung zu einer Übung (wie im Lehrbuch): Ziel, worauf man achten soll, ein Tipp. */
export interface ExerciseGuide {
  goal?: string;
  focus: string[];
  tip?: string;
}

export interface ModuleLesson {
  title: string;
  description?: string;
  exercises: ModuleExercise[];
}

export interface CourseModule {
  id: string;
  title: string;
  author?: string;
  description?: string;
  instrument?: string; // "bass", "guitar" oder eine Instrument-Id (z. B. "bass5"); leer = alle
  license?: string;
  version?: string;
  lessons: ModuleLesson[];
  path: string; // Modulordner
  folder: string; // Ordner, in dem das Modul gefunden wurde
  problems: string[]; // Hinweise zu fehlerhaften Angaben (das Modul bleibt nutzbar)
}

export interface ModuleEntry {
  path: string;
  folder: string;
  manifest?: unknown;
  error?: string;
}

const MODES: ModeChoice[] = ["auto", "timed", "songPlay", "songWait"];

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const folderName = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

/** Übungsdatei innerhalb des Modulordners (null: Pfad zeigt nach außen oder ist leer). */
export function exerciseFile(modulePath: string, file: string): string | null {
  const rel = file.trim().replace(/\\/g, "/");
  // Windows kürzt Punkte und Leerzeichen am Ende eines Pfadteils (".. " wird zu ".."), ":" leitet Laufwerk oder Datenstrom ein
  const escapes = (part: string) => part !== "." && part !== "" && part.replace(/[. ]+$/, "") === "";
  if (!rel || rel.startsWith("/") || rel.includes(":") || rel.split("/").some(escapes)) return null;
  const sep = modulePath.includes("\\") ? "\\" : "/";
  return `${modulePath.replace(/[\\/]+$/, "")}${sep}${rel.split("/").join(sep)}`;
}

/** Anleitung einer Übung: Text als String, „focus“ als Liste (oder einzelner Text); leer = keine. */
function readGuide(v: unknown): ExerciseGuide | undefined {
  if (typeof v === "string") return text(v) ? { goal: text(v), focus: [] } : undefined;
  if (!v || typeof v !== "object") return undefined;
  const g = v as Record<string, unknown>;
  const focus = (Array.isArray(g.focus) ? g.focus : [g.focus]).map(text).filter((f): f is string => !!f);
  const guide = { goal: text(g.goal), focus, tip: text(g.tip) };
  return guide.goal || guide.tip || focus.length ? guide : undefined;
}

/** module.json lesen und prüfen; Fehler einzelner Übungen landen in problems, die Übung entfällt. */
export function readModule(entry: ModuleEntry): CourseModule | { path: string; error: string } {
  if (entry.error || !entry.manifest || typeof entry.manifest !== "object")
    return { path: entry.path, error: entry.error ?? t("module.json fehlt oder ist leer") };
  const m = entry.manifest as Record<string, unknown>;
  const problems: string[] = [];
  const lessons: ModuleLesson[] = [];
  const seen = new Set<string>();

  (Array.isArray(m.lessons) ? m.lessons : []).forEach((l, li) => {
    if (!l || typeof l !== "object") return void problems.push(t("Lektion {n}: kein Objekt", { n: li + 1 }));
    const lesson = l as Record<string, unknown>;
    const exercises: ModuleExercise[] = [];
    (Array.isArray(lesson.exercises) ? lesson.exercises : []).forEach((e, ei) => {
      const where = t("Lektion {l}, Übung {e}", { l: li + 1, e: ei + 1 });
      if (!e || typeof e !== "object") return void problems.push(t("{where}: kein Objekt", { where }));
      const ex = e as Record<string, unknown>;
      const file = text(ex.file);
      if (!file || !exerciseFile(entry.path, file)) return void problems.push(t("{where}: Datei fehlt oder liegt außerhalb des Moduls", { where }));
      const id = text(ex.id) ?? `${li + 1}-${ei + 1}`;
      if (seen.has(id)) return void problems.push(t("{where}: Id „{id}“ doppelt", { where, id }));
      seen.add(id);
      const bars = Array.isArray(ex.bars) && ex.bars.length === 2 && ex.bars.every((b) => Number.isInteger(b) && b >= 1)
        ? [Math.min(ex.bars[0], ex.bars[1]), Math.max(ex.bars[0], ex.bars[1])] as [number, number] : undefined;
      if (ex.bars !== undefined && !bars) problems.push(t("{where}: „bars“ muss [von, bis] ab 1 sein", { where }));
      const mode = MODES.includes(ex.mode as ModeChoice) ? (ex.mode as ModeChoice) : "auto";
      if (ex.mode !== undefined && mode !== ex.mode) problems.push(t("{where}: unbekannter Spielmodus „{mode}“", { where, mode: String(ex.mode) }));
      const tp = ex.tempo && typeof ex.tempo === "object" ? ex.tempo as Record<string, unknown> : null;
      const tempo = tp && typeof tp.start === "number"
        ? {
            start: clampTempo(tp.start),
            ...(typeof tp.target === "number" ? { target: clampTempo(tp.target) } : {}),
            ...(typeof tp.step === "number" ? { step: tp.step } : {}),
          }
        : undefined;
      const guide = readGuide(ex.guide);
      if (ex.guide !== undefined && !guide) problems.push(t("{where}: „guide“ braucht „goal“, „focus“ oder „tip“", { where }));
      exercises.push({
        id, title: text(ex.title) ?? t("Übung {n}", { n: ei + 1 }), description: text(ex.description), file,
        track: Number.isInteger(ex.track) && (ex.track as number) >= 0 ? (ex.track as number) : 0,
        bars, mode, loop: ex.loop === true, tempo, ...(guide ? { guide } : {}),
      });
    });
    lessons.push({ title: text(lesson.title) ?? t("Lektion {n}", { n: li + 1 }), description: text(lesson.description), exercises });
  });
  if (lessons.length === 0) problems.push(t("keine Lektionen („lessons“)"));

  return {
    id: text(m.id) ?? folderName(entry.path),
    title: text(m.title) ?? folderName(entry.path),
    author: text(m.author), description: text(m.description), instrument: text(m.instrument),
    license: text(m.license), version: text(m.version),
    lessons, path: entry.path, folder: entry.folder, problems,
  };
}

/** Schlüssel einer Übung in der Statistik. */
export const exerciseKey = (m: CourseModule, e: ModuleExercise) => `${m.id}/${e.id}`;

/** Passt das Modul zum Instrument? ("bass"/"guitar" = Familie, sonst genaue Id, leer = alle) */
export const instrumentMatches = (m: CourseModule, instrumentId: string) =>
  !m.instrument || instrumentId === m.instrument || instrumentId.startsWith(m.instrument);

const searchable = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Kurse, in deren Titel, Autor oder Beschreibung alle Suchwörter vorkommen (Groß-/Kleinschreibung und Akzente egal). */
export function searchModules(modules: CourseModule[], query: string): CourseModule[] {
  const words = searchable(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return modules;
  return modules.filter((m) => {
    const hay = searchable([m.title, m.author, m.description].filter(Boolean).join(" "));
    return words.every((w) => hay.includes(w));
  });
}

const segments = (path: string) => path.split(/[\\/]+/).filter(Boolean);

/** Ordner, in dem ein Kurs oder Ordner liegt. */
export const parentFolder = (path: string) => path.replace(/[\\/]+[^\\/]+[\\/]*$/, "");

/** Letzter Teil eines Ordnerpfads. */
export const lastSegment = (path: string) => segments(path).pop() ?? path;

export interface FolderView<T> {
  at: string | null; // angezeigter Ordner (null = Auswahl der Kursordner)
  crumbs: string[]; // Pfade vom Kursordner bis zum angezeigten Ordner
  folders: { path: string; items: T[] }[]; // Unterordner mit allem, was darunter liegt
  here: T[]; // Kurse direkt in diesem Ordner
  below: T[]; // alle Kurse in diesem Ordner und darunter
}

/** Inhalt eines Ordners für die Kursübersicht. Gibt es nur einen Kursordner mit Kursen, beginnt die Ansicht gleich darin. */
export function browseFolder<T extends { path: string; folder: string }>(items: T[], wanted: string | null): FolderView<T> {
  const group = (list: T[], key: (item: T) => string) => {
    const map = new Map<string, T[]>();
    for (const item of list) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
    return [...map].map(([path, inside]) => ({ path, items: inside }));
  };
  const roots = group(items, (i) => i.folder);
  const inside = (item: T, dir: string) => {
    const d = segments(dir);
    const p = segments(item.path);
    return p.length > d.length && segments(item.folder).length <= d.length && d.every((s, i) => s === p[i]);
  };
  const at = wanted !== null && items.some((i) => inside(i, wanted)) ? wanted : roots.length === 1 ? roots[0].path : null;
  if (at === null) return { at, crumbs: [], folders: roots, here: [], below: items };

  const below = items.filter((i) => inside(i, at));
  const depth = segments(at).length;
  const cut = (path: string, n: number) => { // Pfad nach n Teilen abschneiden, Trennzeichen bleiben wie im Original
    let dir = path;
    while (segments(dir).length > n) dir = parentFolder(dir);
    return dir;
  };
  const root = below[0].folder;
  const crumbs = [root];
  for (let n = segments(root).length + 1; n <= depth; n++) crumbs.push(cut(below[0].path, n));
  return {
    at, crumbs, below,
    here: below.filter((i) => segments(i.path).length === depth + 1),
    folders: group(below.filter((i) => segments(i.path).length > depth + 1), (i) => cut(i.path, depth + 1)),
  };
}

/** Alle Übungen in Kursreihenfolge. */
export const allExercises = (m: CourseModule) => m.lessons.flatMap((l) => l.exercises.map((e) => ({ lesson: l, exercise: e })));

/** Lied-Einstellungen, mit denen die Übungsseite die Übung spielt. */
export function courseSongSettings(song: SongSettings, m: CourseModule, e: ModuleExercise): SongSettings {
  return {
    ...song,
    source: "song",
    path: exerciseFile(m.path, e.file) ?? "",
    name: e.title,
    track: e.track,
    barFrom: e.bars ? e.bars[0] - 1 : 0,
    barTo: e.bars ? e.bars[1] - 1 : -1,
    loop: e.loop,
    tempoPercent: e.tempo?.start ?? song.tempoPercent,
    ramp: e.tempo?.target
      ? { ...song.ramp, on: true, target: e.tempo.target, step: e.tempo.step ?? song.ramp.step }
      : { ...song.ramp, on: false },
  };
}

/** Die gerade geübte Kursübung (in den Oberflächen-Einstellungen, damit sie einen Neustart übersteht). */
export interface ActiveExercise {
  modulePath: string;
  moduleId: string;
  exerciseId: string;
  file: string; // vollständiger Pfad der Übungsdatei
}
