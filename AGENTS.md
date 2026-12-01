# AGENTS.md

Kurze Arbeitsanweisung für Coding-Agenten. Details zu Gesten, Testprotokollen und der Aufteilung auf mehrere Chats stehen im Übergabe-Dokument „Studienplaner – Übergabe für neue Chats“ – hier bewusst nicht wiederholt.

## Projekt

Statische PWA ohne Build-Schritt: Vanilla JS, kein `package.json`, kein Bundler, keine Tests. Live über GitHub Pages aus `main`: https://bananiboii.github.io/studienplaner/ (Repo `BANANIBOII/studienplaner`). Cloud-Sync (Login, Daten, Push) über Supabase.

Die Skripte sind klassische `<script>`-Dateien mit globalen Funktionen – keine Module, kein `import`/`export`. **Die Reihenfolge in `index.html` ist bindend** (`01` … `07`, dabei wird `07-lerncoach.js` vor `06-cloud-start.js` geladen). Zustand (`ui`, `state`, `sb`) wird global geteilt.

## Dateien

- `index.html` – Gerüst, `<script>`-Reihenfolge, Asset-Versionen `?v=`
- `styles.css` – Grundlayout; `features.css` – Karten, Handy-Leiste, Animationen (`tab-in`, `dir-fwd`, `dir-back`)
- `js/01-kern.js` – Zustand, Daten, `render()` / `renderNow()`
- `js/02-ansichten.js` – die fünf Reiter: Dashboard, Stundenplan, Kalender, Protokolle, Einstellungen
- `js/03-einstellungen.js` – Einstellungen, Modale, Layout, Themen
- `js/04-gesten-kalender.js` – Gesten (Wischen/Scrub über die untere Leiste, Langdruck-Schnellmenü), Kalenderlogik
- `js/05-klicks-backup.js` – Klick- und Formular-Handler, Backup/Import
- `js/06-cloud-start.js` – Supabase-Start, Login, Sync, Push, Startlogik
- `js/07-lerncoach.js` – Lerncoach, rein lokal berechnet
- `sw.js` – Service Worker: Offline-Cache, Push- und Klick-Handler
- `config.js` – Supabase-URL und Anon-Key (echte Werte)

## Regeln

1. **Cache-Versionen bei jeder Änderung hochzählen**, sonst liefern Handys die alte Datei: in `index.html` die betroffenen `?v=` (`styles.css?v=`, `features.css?v=`, `js?v=` – die Skripte werden gemeinsam versioniert) und in `sw.js` `const CACHE = "studienplaner-vNN"`. Aktuell: `styles.css?v=18`, `features.css?v=41`, alle `js?v=62`, `studienplaner-v84`.
2. **`config.js` nie verändern, ausgeben oder zum Testen benutzen.** Keine echten Supabase-Daten in Tests schreiben oder lesen.
3. **Tests nur mit maskierter Kopie:**

   ```bash
   rm -rf .tmp-test && cp -r . .tmp-test
   sed -i -E 's#^(const SUPABASE_URL = ")[^"]*#\1HIER#; s#^(const SUPABASE_ANON_KEY = ")[^"]*#\1HIER#' .tmp-test/config.js
   python3 -m http.server 3000 --bind 0.0.0.0 --directory .tmp-test
   ```

   Danach `.tmp-test` wieder löschen. Oft reicht die Syntaxprüfung: `node --check js/*.js sw.js`.
4. **Nichts davon kaputt machen:** Login/Sync, Kalender, Push, Layout, normales Tippen auf die Reiter und das Langdruck-Schnellmenü müssen weiter funktionieren. Kein `render()` unter dem Finger – dafür gibt es `renderNow()`.
5. Im bestehenden Stil bleiben: deutsche Texte, keine Frameworks, keine neuen Abhängigkeiten ohne echten Bedarf, kleine gezielte Änderungen.

## Veröffentlichen

`main` ist live; ein Push löst den GitHub-Pages-Build aus. Im Cloud-Chat gibt es keine Git-Zugangsdaten für `origin`, deshalb läuft das Veröffentlichen über die GitHub-Integration (Datei-Commit auf `main`) oder – bei vielen Änderungen – über einen temporären Actions-Workflow, der die Dateien patcht, pusht und danach wieder gelöscht wird.

Nach dem Push prüfen: Pages-Build „pages build and deployment“ erfolgreich, `https://bananiboii.github.io/studienplaner/` antwortet mit HTTP 200, und die neuen `?v=`-Werte stehen im ausgelieferten `index.html` bzw. `sw.js`.
