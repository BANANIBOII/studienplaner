# AGENTS.md

Kurze Arbeitsanweisung für Coding-Agenten. Details zu Gesten, Testprotokollen und der Aufteilung auf mehrere Chats stehen im Freebuff-Artefakt „Studienplaner – Übergabe für neue Chats“ (danach suchen: `list_artifacts`, Suchbegriff „Übergabe für neue Chats“) – hier bewusst nicht wiederholt.

## Projekt

Statische PWA ohne Build-Schritt: Vanilla JS, kein `package.json`, kein Bundler, keine Tests. Live über GitHub Pages aus `main`: https://bananiboii.github.io/studienplaner/ (Repo `BANANIBOII/studienplaner`). Cloud-Sync (Login, Daten, Push) über Supabase.

Die Skripte sind klassische `<script>`-Dateien mit globalen Funktionen – keine Module, kein `import`/`export`. **Die Reihenfolge in `index.html` ist bindend** (`01` … `07`, dabei wird `07-lerncoach.js` vor `06-cloud-start.js` geladen). Zustand (`ui`, `state`, `sb`) wird global geteilt.

## Dateien

- `index.html` – Gerüst, `<script>`-Reihenfolge, Asset-Versionen `?v=`
- `styles.css` – Grundlayout; `features.css` – Karten, Handy-Leiste, Animationen (`tab-in`, `dir-fwd`, `dir-back`)
- `js/01-kern.js` – Zustand, Daten, `render()` / `renderNow()`
- `js/02-ansichten.js` – Reiter Dashboard, Stundenplan, Kalender, Protokolle (inkl. Modul- und Themen-Detail)
- `js/03-einstellungen.js` – Einstellungen-Ansicht (`viewSettings`), Modale, Layout, Themen
- `js/04-gesten-kalender.js` – Gesten (Wischen/Scrub über die untere Leiste, Langdruck-Schnellmenü), Kalenderlogik
- `js/05-klicks-backup.js` – Klick- und Formular-Handler, KI-Chat (`ki*`), Backup/Import
- `js/06-cloud-start.js` – Supabase-Start, Login, Sync, Push, Startlogik
- `js/07-lerncoach.js` – Lerncoach, rein lokal berechnet
- `sw.js` – Service Worker: Offline-Cache, Push- und Klick-Handler
- `manifest.json`, `icon*.png`, `icon.svg` – PWA-Manifest und Icons
- `config.js` – Supabase-URL und Anon-Key (echte Werte)

## Regeln

1. **Cache-Versionen bei jeder Änderung an ausgelieferten Dateien hochzählen** (`index.html`, `styles.css`, `features.css`, `js/*.js`, `sw.js`), sonst liefern Handys die alte Datei: in `index.html` die betroffenen `?v=` (`styles.css?v=`, `features.css?v=`, `js?v=` – die Skripte werden gemeinsam versioniert) und in `sw.js` `const CACHE = "studienplaner-vNN"`. Reine Doku-Änderungen brauchen keine neue Version. Maßgeblich sind immer die Werte in `index.html` und `sw.js` – dort nachsehen, nicht raten. Neue Dateien zusätzlich in die `FILES`-Liste in `sw.js` eintragen, sonst fehlen sie offline.
2. **`config.js` nie verändern, ausgeben oder zum Testen benutzen.** Keine echten Supabase-Daten in Tests schreiben oder lesen.
3. **Tests nur mit maskierter Kopie:**

   ```bash
   rm -rf .tmp-test && mkdir .tmp-test
   tar -cf - --exclude=.git --exclude=.tmp-test . | tar -xf - -C .tmp-test
   sed -i -E 's#^(const SUPABASE_URL = ")[^"]*#\1HIER#; s#^(const SUPABASE_ANON_KEY = ")[^"]*#\1HIER#' .tmp-test/config.js
   python3 -m http.server 3000 --bind 0.0.0.0 --directory .tmp-test
   ```

   Nach dem `sed` prüfen, dass wirklich maskiert wurde – muss `2` ergeben:

   ```bash
   grep -cE '^const SUPABASE_(URL|ANON_KEY) = "HIER"' .tmp-test/config.js
   ```

   Danach `.tmp-test` wieder löschen (steht in `.gitignore`, kommt also nicht versehentlich in einen Commit). Oft reicht die Syntaxprüfung:

   ```bash
   for f in js/*.js sw.js; do node --check "$f" || exit 1; done
   ```

   Nicht `node --check js/*.js` – Node prüft dabei nur die erste Datei und meldet für die übrigen nichts.
4. **Nichts davon kaputt machen:** Login/Sync, Kalender, Push, Layout, normales Tippen auf die Reiter und das Langdruck-Schnellmenü müssen weiter funktionieren. Kein `render()` unter dem Finger – dafür gibt es `renderNow()`.
5. Im bestehenden Stil bleiben: deutsche Texte, keine Frameworks, keine neuen Abhängigkeiten ohne echten Bedarf, kleine gezielte Änderungen.

## Arbeitsweise

- Minimal-invasiv: nur ändern, was die Aufgabe verlangt – keine Umbauten „nebenbei“.
- Bestehende Funktionen, Helfer und Muster nutzen statt Neues zu erfinden (globale Funktionen, `ICON`, `renderNow()`, vorhandene CSS-Klassen).
- Keine Features auf Vorrat, keine Abstraktionen oder Optionen ohne konkreten Bedarf.
- Bei größeren Änderungen vorher kurz den Plan nennen; bei Unklarheit fragen statt raten.
- Nach der Änderung prüfen, ob sie das Problem wirklich löst – nicht nur, ob sie fehlerfrei lädt. Die Prüfung aus Regel 3 genügt meist; keine Test-Skripte auf Vorrat.
- Toten Code oder eine Abhängigkeit nur entfernen, wenn die Änderung ihn ohnehin berührt.

## Review

Wenn die aktuellen Änderungen geprüft werden sollen:

1. Fehler und Randfälle – vor allem Gesten und Reiterwechsel, leere Daten, abgebrochene Anfragen.
2. Sicherheit – `config.js` unverändert, keine Zugangsdaten in Code oder Logs, Nutzereingaben weiter escaped.
3. Regression: nichts aus Regel 4 darf kaputtgegangen sein.
4. Cache-Versionen angehoben, wenn ausgelieferte Dateien geändert wurden – sonst kommt die Änderung nicht aufs Handy.
5. Duplikate, unnötiger Code, Abweichungen von den bestehenden Mustern.

Antwort in drei Gruppen: **muss behoben werden / sollte verbessert werden / kann ignoriert werden**, jeweils mit konkretem, kleinem Fix.

## Veröffentlichen

`main` ist live; ein Push löst den GitHub-Pages-Build aus. Im Cloud-Chat gibt es keine Git-Zugangsdaten für `origin`, deshalb läuft das Veröffentlichen über die GitHub-Integration (Datei-Commit auf `main`). Bei sehr vielen Dateien ist ein temporärer Actions-Workflow möglich, der patcht, pusht und sich wieder löscht – in dieser Umgebung bisher nicht durchgespielt, also nur mit Nachkontrolle.

Nach dem Push prüfen: Pages-Build „pages build and deployment“ erfolgreich, `https://bananiboii.github.io/studienplaner/` antwortet mit HTTP 200, und die neuen `?v=`-Werte stehen im ausgelieferten `index.html` bzw. `sw.js`.
