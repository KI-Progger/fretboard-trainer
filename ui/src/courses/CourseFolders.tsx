import { useEffect, useState } from "react";
import { api, type ModulesInfo } from "../api";
import { t } from "../i18n";
import { readModule, type CourseModule } from "./modules";

/** Zuletzt gelesene Kursliste: die Kursseite zeigt sie sofort und liest im Hintergrund neu ein. */
export const courseCache: { info?: ModulesInfo } = {};

/** Einstellungen → Kursordner: Ordner hinzufügen, entfernen, neu einlesen. */
export function CourseFolders({ onModulesLoaded }: { onModulesLoaded: (modules: CourseModule[]) => void }) {
  const [info, setInfo] = useState<ModulesInfo | null>(courseCache.info ?? null);

  const show = (next: ModulesInfo | null) => {
    if (next === null) return; // Auswahl abgebrochen
    setInfo(courseCache.info = next);
    onModulesLoaded(next.modules.map(readModule).filter((m): m is CourseModule => "lessons" in m));
  };
  useEffect(() => void api.getModules().then(show), []);

  if (!info) return <section className="card wide-card"><p className="hint">{t("Kurse werden gesucht …")}</p></section>;

  const count = info.modules.length;
  return (
    <section className="card wide-card">
      <h2>{t("Kursordner")}</h2>
      <ul className="course-folders">
        {info.folders.map((f) => (
          <li key={f.path}>
            <code>{f.path}</code>
            {f.builtin && <span className="hint">{t("Standardordner")}</span>}
            {f.inside && <span className="hint">{t("schon enthalten in {path}", { path: f.inside })}</span>}
            {!f.exists && <span className="bad">{t("nicht gefunden")}</span>}
            <span className="course-folder-actions">
              <button onClick={() => void api.revealPath(f.path)} disabled={!f.exists}>{t("Öffnen")}</button>
              {!f.builtin && <button onClick={() => api.removeModuleFolder(f.path).then(show)}>{t("Entfernen")}</button>}
            </span>
          </li>
        ))}
      </ul>
      <div className="course-folder-add">
        <button onClick={() => api.addModuleFolder().then(show)}>{t("Ordner hinzufügen …")}</button>
        <button onClick={() => api.getModules().then(show)}>{t("Neu einlesen")}</button>
        <span role="status">{count === 1 ? t("1 Kurs") : t("{n} Kurse", { n: count })}</span>
        <span className="hint">
          {t("Es genügt, einen Hauptordner zu wählen: Kurse in seinen Unterordnern werden mitgefunden. Ein Kurs ist ein Ordner mit einer Datei module.json und den Übungsdateien (Guitar Pro oder alphaTex). Wie man Kurse erstellt, steht in der Anleitung.")}
        </span>
      </div>
    </section>
  );
}
