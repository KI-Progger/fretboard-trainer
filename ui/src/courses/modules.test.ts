import { describe, expect, it } from "vitest";
import { decodeModules } from "../api";
import { songOf } from "../song/songPractice";
import { allExercises, browseFolder, courseSongSettings, exerciseFile, exerciseKey, instrumentMatches, readModule, searchModules, type CourseModule } from "./modules";

const manifest = {
  id: "bass-basics",
  title: "Bass-Grundlagen",
  instrument: "bass",
  lessons: [
    {
      title: "Chromatik",
      exercises: [
        { id: "001", title: "Finger 1-2-3-4", file: "uebungen/001.tex", bars: [3, 1], mode: "songPlay", loop: true,
          tempo: { start: 50, target: 150, step: 10 } },
        { id: "002", file: "002.gp5", track: 1, mode: "fliegen" },
        { id: "001", file: "x.tex" },
        { id: "003", file: "../geheim.tex" },
        { file: "C:/fremd.tex" },
      ],
    },
  ],
};

describe("Kurse: module.json", () => {
  const m = readModule({ path: "Z:\\Bass\\Module\\Basics", folder: "Z:\\Bass\\Module", manifest }) as CourseModule;

  it("liest Lektionen und Übungen und meldet fehlerhafte Angaben", () => {
    expect(m.title).toBe("Bass-Grundlagen");
    expect(allExercises(m).map((x) => x.exercise.id)).toEqual(["001", "002"]);
    const [a, b] = m.lessons[0].exercises;
    expect(a).toMatchObject({ bars: [1, 3], mode: "songPlay", loop: true, tempo: { start: 50, target: 150, step: 10 } });
    expect(b).toMatchObject({ title: "Übung 2", track: 1, mode: "auto", loop: false });
    expect(m.problems).toEqual([
      "Lektion 1, Übung 2: unbekannter Spielmodus „fliegen“",
      "Lektion 1, Übung 3: Id „001“ doppelt",
      "Lektion 1, Übung 4: Datei fehlt oder liegt außerhalb des Moduls",
      "Lektion 1, Übung 5: Datei fehlt oder liegt außerhalb des Moduls",
    ]);
    expect(exerciseKey(m, a)).toBe("bass-basics/001");
  });

  it("findet Dateien nur innerhalb des Moduls", () => {
    expect(exerciseFile("Z:\\Bass\\Module\\Basics", "uebungen/001.tex")).toBe("Z:\\Bass\\Module\\Basics\\uebungen\\001.tex");
    expect(exerciseFile("/home/u/Module/Basics/", "a.gp5")).toBe("/home/u/Module/Basics/a.gp5");
    expect(exerciseFile("Z:\\M", "..\\x.tex")).toBeNull();
    expect(exerciseFile("Z:\\M", "D:\\x.tex")).toBeNull();
    expect(exerciseFile("Z:\\M", "\\\\server\\share\\x.gp5")).toBeNull();
    expect(exerciseFile("Z:\\M", "a/.. /../x.tex")).toBeNull();
    expect(exerciseFile("Z:\\M", "a/.../x.tex")).toBeNull();
    expect(exerciseFile("Z:\\M", "x.tex:stream")).toBeNull();
    expect(exerciseFile("Z:\\M", "./uebungen/x.tex")).toBe("Z:\\M\\.\\uebungen\\x.tex");
  });

  it("passt zum Instrument (Familie oder genaue Id)", () => {
    expect(instrumentMatches(m, "bass5")).toBe(true);
    expect(instrumentMatches(m, "guitar6")).toBe(false);
    expect(instrumentMatches({ ...m, instrument: undefined }, "guitar6")).toBe(true);
  });

  it("übersetzt eine Übung in Lied-Einstellungen", () => {
    const s = courseSongSettings(songOf({}), m, m.lessons[0].exercises[0]);
    expect(s).toMatchObject({
      source: "song", path: "Z:\\Bass\\Module\\Basics\\uebungen\\001.tex", barFrom: 0, barTo: 2, loop: true,
      tempoPercent: 50, ramp: { on: true, target: 150, step: 10 },
    });
    expect(courseSongSettings(s, m, m.lessons[0].exercises[1])).toMatchObject({ track: 1, barFrom: 0, barTo: -1, ramp: { on: false } });
  });

  it("liest die Kursliste aus Base64 (mit Umlauten)", () => {
    const data = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ folders: [], modules: [{ path: m.path, folder: m.folder, manifest }] }))));
    expect(readModule(decodeModules(data).modules[0])).toEqual(m);
  });

  it("sucht in Titel, Autor und Beschreibung", () => {
    const make = (title: string, author: string, description = "") =>
      readModule({ path: title, folder: "Z:", manifest: { title, author, description, lessons: [] } }) as CourseModule;
    const all = [make("Motörhead – Ace of Spades", "Schwer"), make("Queen – Killer Queen", "Mittel · Drop D", "Album: Sheer Heart Attack")];
    const titles = (q: string) => searchModules(all, q).map((x) => x.title);
    expect(titles("  ")).toHaveLength(2);
    expect(titles("motorhead ACE")).toEqual([all[0].title]);
    expect(titles("heart drop")).toEqual([all[1].title]);
    expect(titles("queen spades")).toEqual([]);
  });

  it("zeigt Kurse nach Ordnern", () => {
    const at = (folder: string, ...paths: string[]) => paths.map((p) => ({ folder, path: `${folder}\\${p}` }));
    const bass = at("Z:\\Bass", "Einzeln", "RS\\1 Leicht\\A", "RS\\1 Leicht\\B", "RS\\2 Mittel\\C", "RS 2\\D");
    const top = browseFolder(bass, null); // nur ein Kursordner: gleich hinein
    expect(top.at).toBe("Z:\\Bass");
    expect(top.here.map((i) => i.path)).toEqual(["Z:\\Bass\\Einzeln"]);
    expect(top.folders.map((f) => [f.path, f.items.length])).toEqual([["Z:\\Bass\\RS", 3], ["Z:\\Bass\\RS 2", 1]]);
    const easy = browseFolder(bass, "Z:\\Bass\\RS\\1 Leicht");
    expect(easy.crumbs).toEqual(["Z:\\Bass", "Z:\\Bass\\RS", "Z:\\Bass\\RS\\1 Leicht"]);
    expect(easy.here).toHaveLength(2);
    expect(easy.folders).toEqual([]);
    expect(browseFolder(bass, "Z:\\Bass\\RS").below).toHaveLength(3);
    expect(browseFolder(bass, "Z:\\Weg").at).toBe("Z:\\Bass"); // Ordner gibt es nicht mehr

    const both = [...bass, ...at("/home/kurse", "x").map((i) => ({ ...i, path: "/home/kurse/x" }))];
    expect(browseFolder(both, null)).toMatchObject({ at: null, here: [], folders: [{ path: "Z:\\Bass" }, { path: "/home/kurse" }] });
    expect(browseFolder(both, "/home/kurse")).toMatchObject({ crumbs: ["/home/kurse"], here: [{ path: "/home/kurse/x" }] });
    expect(browseFolder(at("Z:\\", "K").map((i) => ({ ...i, path: "Z:\\K" })), null).here).toHaveLength(1); // ganzes Laufwerk
    expect(browseFolder([], null)).toMatchObject({ at: null, folders: [], here: [] });
  });

  it("meldet ein unlesbares Modul", () => {
    expect(readModule({ path: "Z:\\M\\Kaputt", folder: "Z:\\M", error: "module.json ist kein gültiges JSON-Objekt" }))
      .toEqual({ path: "Z:\\M\\Kaputt", error: "module.json ist kein gültiges JSON-Objekt" });
  });

  it("liest die Anleitung einer Übung", () => {
    const g = readModule({ path: "Z:\M", folder: "Z:\\", manifest: { lessons: [{ exercises: [
      { id: "a", file: "a.tex", guide: { goal: "Achtel gleichmäßig", focus: ["Daumen ruhig", " ", 3], tip: "Langsam anfangen" } },
      { id: "b", file: "b.tex", guide: "Nur ein Satz" },
      { id: "c", file: "c.tex", guide: { focus: [] } },
      { id: "d", file: "d.tex" },
    ] }] } }) as CourseModule;
    const [a, b, c, d] = g.lessons[0].exercises;
    expect(a.guide).toEqual({ goal: "Achtel gleichmäßig", focus: ["Daumen ruhig"], tip: "Langsam anfangen" });
    expect(b.guide).toEqual({ goal: "Nur ein Satz", focus: [] });
    expect(c.guide).toBeUndefined();
    expect(d.guide).toBeUndefined();
    expect(g.problems).toEqual(["Lektion 1, Übung 3: „guide“ braucht „goal“, „focus“ oder „tip“"]);
  });
});
