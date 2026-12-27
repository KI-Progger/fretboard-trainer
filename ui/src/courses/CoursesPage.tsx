import { useEffect, useMemo, useState } from "react";
import { api, type CourseProgress, type ModulesInfo } from "../api";
import type { Instrument } from "../instruments";
import { MODE_CHOICES } from "../practice/timing";
import { t, tCore } from "../i18n";
import { courseCache } from "./CourseFolders";
import { GuideText } from "./GuideText";
import {
  allExercises, browseFolder, exerciseKey, instrumentMatches, lastSegment, parentFolder, readModule, searchModules,
  type CourseModule, type ModuleExercise,
} from "./modules";

/** Ab dieser Trefferquote gilt eine Übung als geschafft. */
export const DONE_RATE = 0.9;

// Suche, Ordner und Kurs bleiben erhalten, wenn man vom Üben zur Übersicht zurückkehrt
const last: { query: string; folder?: string | null; selected: string | null } = { query: "", selected: null };

interface CoursesPageProps {
  tuned: Instrument;
  activeKey: string | null; // gerade geübte Übung
  activePath: string | null; // Ordner des gerade geübten Kurses
  onStart: (m: CourseModule, e: ModuleExercise) => void;
  onModulesLoaded: (modules: CourseModule[]) => void;
  onOpenFolders: () => void; // Einstellungen → Kursordner
}

/** Kurse aus den Modulordnern (gewählt unter Einstellungen → Kursordner): Ordner zum Durchklicken, Module mit Lektionen und Übungen, Fortschritt je Übung. */
export function CoursesPage({ tuned, activeKey, activePath, onStart, onModulesLoaded, onOpenFolders }: CoursesPageProps) {
  const [info, setInfo] = useState<ModulesInfo | null>(courseCache.info ?? null); // sofort zeigen, im Hintergrund neu einlesen
  const [progress, setProgress] = useState<Map<string, CourseProgress>>(new Map());
  const [selected, setSelected] = useState<string | null>(last.selected ?? activePath);
  const [query, setQuery] = useState(last.query);
  const [folder, setFolder] = useState(last.folder !== undefined ? last.folder : activePath && parentFolder(activePath));
  const select = (path: string) => setSelected(last.selected = path);
  const openFolder = (path: string | null) => {
    setFolder(last.folder = path);
    setQuery(last.query = "");
  };

  useEffect(() => {
    api.getCourseProgress().then((r) => setProgress(new Map((r.progress ?? []).map((p) => [p.key, p]))));
    api.getModules().then((r) => setInfo(courseCache.info = r));
  }, []);

  const parsed = useMemo(() => (info?.modules ?? []).map((e) => ({ path: e.path, folder: e.folder, course: readModule(e) })), [info]);
  const modules = useMemo(() => parsed.flatMap(({ course }) => ("lessons" in course ? [course] : [])), [parsed]);
  useEffect(() => onModulesLoaded(modules), [info]);

  const view = useMemo(() => browseFolder(parsed, folder), [parsed, folder]);
  const searching = query.trim() !== "";
  const listed = searching ? view.below : view.here; // die Suche geht auch durch alle Unterordner
  const candidates = listed.flatMap(({ course }) => ("lessons" in course ? [course] : []));
  const shown = searchModules(candidates, query);
  const broken = searching ? [] : view.here.flatMap(({ course }) => ("lessons" in course ? [] : [course]));
  const current = shown.find((m) => m.path === selected)
    ?? shown.find((m) => activeKey?.startsWith(`${m.id}/`)) ?? shown[0];
  const done = (m: CourseModule) => allExercises(m).filter(({ exercise }) => (progress.get(exerciseKey(m, exercise))?.bestRate ?? 0) >= DONE_RATE).length;

  const courseCount = (n: number) => (n === 1 ? t("1 Kurs") : t("{n} Kurse", { n }));
  const folderTitle = (path: string) =>
    info?.folders.some((f) => f.builtin && f.path === path) ? t("Standardordner") : lastSegment(path);
  const severalRoots = new Set(parsed.map((p) => p.folder)).size > 1;
  const crumbs: (string | null)[] = severalRoots ? [null, ...view.crumbs] : view.crumbs;

  const searchLabel = view.at === null || crumbs.length < 2 ? t("Kurse suchen …") : t("In „{folder}“ suchen …", { folder: folderTitle(view.at) });

  if (!info) return <section className="card wide-card"><p className="hint">{t("Kurse werden gesucht …")}</p></section>;

  return (
    <>
      {parsed.length === 0 && (
        <section className="card wide-card">
          <p className="hint">{t("In den Kursordnern wurden noch keine Kurse gefunden.")}</p>
          <button className="primary" onClick={onOpenFolders}>{t("Kursordner wählen …")}</button>
        </section>
      )}

      {(crumbs.length > 1 || view.folders.length > 0) && (
        <nav className="course-crumbs" aria-label={t("Ordner")}>
          {crumbs.map((path, i) => (
            <span key={path ?? ""}>
              {i > 0 && <span className="hint" aria-hidden="true">›</span>}
              <button onClick={() => openFolder(path)} title={path ?? undefined}
                      aria-current={i === crumbs.length - 1 ? "page" : undefined}>
                {path === null ? t("Alle Kursordner") : folderTitle(path)}
              </button>
            </span>
          ))}
        </nav>
      )}

      {modules.length > 1 && (
        <div className="course-search">
          <input type="search" value={query} onChange={(e) => setQuery(last.query = e.target.value)}
                 placeholder={searchLabel} aria-label={searchLabel} />
          <span className="hint" role="status">
            {!searching ? courseCount(view.below.length)
              : shown.length === 0 ? t("Kein Kurs passt zur Suche.") : t("{n} von {total} Kursen", { n: shown.length, total: candidates.length })}
          </span>
        </div>
      )}

      {parsed.length > 0 && (
        <div className="course-list">
          {!searching && view.folders.map((f) => {
            const courses = f.items.flatMap(({ course }) => ("lessons" in course ? [course] : []));
            const total = courses.reduce((sum, m) => sum + allExercises(m).length, 0);
            const finished = courses.reduce((sum, m) => sum + done(m), 0);
            const faulty = f.items.length - courses.length;
            return (
              <button key={f.path} className="card course-card course-folder" onClick={() => openFolder(f.path)} title={f.path}>
                <strong><span aria-hidden="true">📁 </span>{folderTitle(f.path)}</strong>
                <span className="hint">{courseCount(courses.length)}</span>
                <span className="hint">{t("{n} Übungen", { n: total })} · {t("{n} geschafft", { n: finished })}</span>
                <span className="course-bar"><span style={{ width: `${total ? (finished / total) * 100 : 0}%` }} /></span>
                {faulty > 0 && <span className="hint bad">{t("{n} nicht lesbar", { n: faulty })}</span>}
              </button>
            );
          })}
          {shown.map((m) => {
            const total = allExercises(m).length;
            return (
              <button key={m.path} className={`card course-card ${m === current ? "selected" : ""}`} onClick={() => select(m.path)}>
                <strong>{m.title}</strong>
                {searching && parentFolder(m.path) !== view.at && <span className="hint">📁 {lastSegment(parentFolder(m.path))}</span>}
                {m.author && <span className="hint">{m.author}</span>}
                <span className="hint">
                  {m.lessons.length === 1 ? t("1 Lektion") : t("{n} Lektionen", { n: m.lessons.length })}
                  {" · "}{t("{n} Übungen", { n: total })} · {t("{n} geschafft", { n: done(m) })}
                </span>
                <span className="course-bar"><span style={{ width: `${total ? (done(m) / total) * 100 : 0}%` }} /></span>
                {!instrumentMatches(m, tuned.id) && <span className="hint bad">{t("für {instrument}", { instrument: m.instrument ?? "" })}</span>}
              </button>
            );
          })}
          {broken.map((b) => (
            <div key={b.path} className="card course-card broken">
              <strong>{b.path.split(/[\\/]/).pop()}</strong>
              <span className="bad">{tCore(b.error)}</span>
            </div>
          ))}
        </div>
      )}

      {current && (
        <section className="card wide-card course-detail">
          <h2>{current.title}</h2>
          {current.description && <p>{current.description}</p>}
          <p className="hint">
            {[current.author && t("Autor: {name}", { name: current.author }), current.version && t("Version {v}", { v: current.version }),
              current.license && t("Lizenz: {license}", { license: current.license })].filter(Boolean).join(" · ")}
          </p>
          {!instrumentMatches(current, tuned.id) && (
            <p className="hint bad">{t("Dieser Kurs ist für „{instrument}“ geschrieben – du übst gerade mit {name}.", { instrument: current.instrument ?? "", name: tuned.name })}</p>
          )}
          {current.problems.length > 0 && (
            <details className="course-problems">
              <summary className="bad">{t("{n} Hinweise zur module.json", { n: current.problems.length })}</summary>
              <ul>{current.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </details>
          )}
          {current.lessons.map((l, li) => (
            <div key={li} className="course-lesson">
              <h3>{l.title}</h3>
              {l.description && <p className="hint">{l.description}</p>}
              <table className="course-table">
                <tbody>
                  {l.exercises.map((e) => {
                    const key = exerciseKey(current, e);
                    const p = progress.get(key);
                    return (
                      <tr key={e.id} className={key === activeKey ? "active" : ""}>
                        <td className="course-state">{(p?.bestRate ?? 0) >= DONE_RATE ? "✓" : ""}</td>
                        <td>
                          <strong>{e.title}</strong>
                          {e.description && <div className="hint">{e.description}</div>}
                          {e.guide && (
                            <details className="course-guide">
                              <summary>{t("Anleitung")}</summary>
                              <GuideText guide={e.guide} />
                            </details>
                          )}
                        </td>
                        <td className="hint">
                          {t(MODE_CHOICES.find((c) => c.id === e.mode)?.name ?? "")}
                          {e.tempo && ` · ${e.tempo.start} %${e.tempo.target ? ` → ${e.tempo.target} %` : ""}`}
                        </td>
                        <td className="hint">{p ? `${Math.round(p.bestRate * 100)} % · ${p.sessions}×` : "–"}</td>
                        <td><button className="primary" onClick={() => { select(current.path); onStart(current, e); }}>{t("Üben")}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
