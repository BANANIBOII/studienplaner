import io
import sys


def edit(path, pairs):
    s = io.open(path, encoding="utf-8").read()
    for alt, neu in pairs:
        if s.count(alt) != 1:
            sys.exit("%s: %d Treffer statt 1: %r" % (path, s.count(alt), alt[:70]))
        s = s.replace(alt, neu, 1)
    io.open(path, "w", encoding="utf-8").write(s)


# Cache-Versionen
s = io.open("index.html", encoding="utf-8").read()
if s.count("?v=72") != 7:
    sys.exit("index.html: unerwartet viele v=72")
io.open("index.html", "w", encoding="utf-8").write(s.replace("?v=72", "?v=73"))
edit("sw.js", [("studienplaner-v94", "studienplaner-v95")])

# 01: alten Haken in den Stand übernehmen und entfernen
edit("js/01-kern.js", [(
    '''    // Themen-Stand: bisher aus den Notizen abgeleitet, jetzt am Thema gespeichert (einmalig übernommen)
    m.topics.forEach((t) => {
      if (!t.stand) {
        const es = m.notes.filter((x) => x.topicId === t.id);
        t.stand = es.length && es.every((x) => x.checked) ? "fertig" : es.length ? "dran" : "offen";
      }
    });''',
    '''    // Themen-Stand: bisher aus den Notizen abgeleitet, jetzt am Thema gespeichert (einmalig übernommen).
    // Ein Thema hat genau eine Quelle für „erledigt“: t.stand. Ältere Stände hatten zusätzlich
    // einen eigenen Haken (t.done); er wird einmalig in den Stand übernommen und entfernt.
    m.topics.forEach((t) => {
      if (!t.stand) {
        const es = m.notes.filter((x) => x.topicId === t.id);
        t.stand = es.length && es.every((x) => x.checked) ? "fertig" : es.length ? "dran" : "offen";
      }
      if (t.done && t.stand !== "fertig") t.stand = "fertig";
      delete t.done;
    });''',
)])

# 02: eine Lese- und eine Schreibstelle für „erledigt“
edit("js/02-ansichten.js", [(
    '''function topicComplete(m, t) {
  return (t.stand || "offen") === "fertig";
}''',
    '''// Erledigt heißt: der Stand ist „fertig“. Der alte Haken (t.done) zählt nur als
// Rückfall für Daten, die noch nicht durch normalize() gelaufen sind.
function topicComplete(m, t) {
  if (!t) return false;
  return (t.stand || (t.done ? "fertig" : "offen")) === "fertig";
}
// Einzige Stelle, die „erledigt“ am Thema setzt – Haken und Stand bleiben damit gleich.
function setThemaErledigt(t, fertig) {
  if (!t) return;
  t.stand = fertig ? "fertig" : "offen";
  delete t.done;
}''',
)])

# 03: Chips in der Notizmaske lesen den Stand
edit("js/03-einstellungen.js", [(
    '''${m.topics.map((t) => `<label class="tchip${t.done ? " is-done" : ""}"><input type="checkbox" data-topicpick data-id="${t.id}" value="${esc(t.title)}" ${t.done ? "checked disabled" : ""}><span>${esc(t.title)}</span></label>`).join("")}''',
    '''${m.topics.map((t) => `<label class="tchip${topicComplete(m, t) ? " is-done" : ""}"><input type="checkbox" data-topicpick data-id="${t.id}" value="${esc(t.title)}" ${topicComplete(m, t) ? "checked disabled" : ""}><span>${esc(t.title)}</span></label>`).join("")}''',
)])

# 05: Haken, Chip-Speichern und neue Themen schreiben nur noch den Stand
edit("js/05-klicks-backup.js", [
    ('''      const t = topicOf(state.modules[m], id);
      if (t) t.done = !t.done;
      commit(); break;''',
     '''      const mod = state.modules[m];
      const t = mod && topicOf(mod, id);
      if (t) setThemaErledigt(t, !topicComplete(mod, t));
      commit(); break;'''),
    ('''      mod.topics.push({ id: uid(), title: data.title.trim(), done: false });''',
     '''      mod.topics.push({ id: uid(), title: data.title.trim(), stand: "offen" });'''),
    ('''        else { topicId = uid(); mod.topics.push({ id: topicId, title, done: false }); }''',
     '''        else { topicId = uid(); mod.topics.push({ id: topicId, title, stand: "offen" }); }'''),
    ('''        if (tp) tp.done = true;''',
     '''        if (tp) setThemaErledigt(tp, true);'''),
    ('''        if (title) { topicId = uid(); mod.topics.push({ id: topicId, title, done: false }); }''',
     '''        if (title) { topicId = uid(); mod.topics.push({ id: topicId, title, stand: "offen" }); }'''),
])

# 07: Gelernt-Antworten zählen für Tagesziel, Serie und Verlauf
edit("js/07-lerncoach.js", [
    ('''// Gezählt wird, was man im Coach und im Protokoll wirklich tut: jede bewertete
// Auffrischung und jeder abgehakte Eintrag.''',
     '''// Gezählt wird, was man im Coach und im Protokoll wirklich tut: jede bewertete
// Auffrischung, jede Gelernt-Antwort am Thema und jeder abgehakte Eintrag.'''),
    ('''// Ein Tag im Rückblick. checkedAt gibt es erst seit dieser Version; ältere Haken
// zählen an ihrem Notizdatum, damit der Verlauf nicht leer startet.
function coachDay(name, ds) {
  const mods = name ? [[name, state.modules[name]]] : Object.entries(state.modules);
  let haken = 0, wdh = 0;
  for (const [, m] of mods) {
    if (!m) continue;
    for (const n of m.notes) {
      if ((n.wiederholt || []).includes(ds)) wdh++;
      if (n.checked && (n.checkedAt || n.date) === ds) haken++;
    }
  }
  return { haken, wdh, total: haken + wdh };
}''',
     '''// Gelernt-Antworten zählen wie eine Auffrischung: sie sind Arbeit am Thema, auch wenn
// kein Eintrag entsteht. Gezählt wird pro Modul und Tag, damit Tagesziel und Serie stimmen.
const LERN_LOG_TAGE = 60;
function lernEinheit(name, n = 1) {
  const m = state.modules[name];
  if (!m) return;
  const heute = iso(new Date());
  const log = { ...(m.lernLog || {}) };
  log[heute] = (Number(log[heute]) || 0) + n;
  const keys = Object.keys(log).sort();
  while (keys.length > LERN_LOG_TAGE) delete log[keys.shift()];
  m.lernLog = log;
}
// Ein Tag im Rückblick. checkedAt gibt es erst seit dieser Version; ältere Haken
// zählen an ihrem Notizdatum, damit der Verlauf nicht leer startet.
function coachDay(name, ds) {
  const mods = name ? [[name, state.modules[name]]] : Object.entries(state.modules);
  let haken = 0, wdh = 0, gelernt = 0;
  for (const [, m] of mods) {
    if (!m) continue;
    gelernt += Number((m.lernLog || {})[ds]) || 0;
    for (const n of m.notes) {
      if ((n.wiederholt || []).includes(ds)) wdh++;
      if (n.checked && (n.checkedAt || n.date) === ds) haken++;
    }
  }
  return { haken, wdh, gelernt, total: haken + wdh + gelernt };
}'''),
    ('''(${x.haken} abgehakt, ${x.wdh} aufgefrischt)''',
     '''(${x.haken} abgehakt, ${x.wdh} aufgefrischt${x.gelernt ? `, ${x.gelernt} gelernt` : ""})'''),
    ('''      m.topics.push({ id: uid(), title, done: false, stand: "offen", sicher: "", prio: "mittel" });''',
     '''      m.topics.push({ id: uid(), title, stand: "offen", sicher: "", prio: "mittel" });'''),
    ('''  const t = m && topicOf(m, id);
  if (!themaGelernt(t, v)) return;
  closeModal(); commit();''',
     '''  const t = m && topicOf(m, id);
  if (!themaGelernt(t, v)) return;
  lernEinheit(name);
  closeModal(); commit();'''),
    ('''  ev.gelernt = true;
  closeModal(); commit();''',
     '''  ev.gelernt = true;
  lernEinheit(ev.name);
  closeModal(); commit();'''),
    ('''    if (!themaGelernt(t, v)) continue;
    m.notes.push(''',
     '''    if (!themaGelernt(t, v)) continue;
    lernEinheit(name);
    m.notes.push('''),
])

print("PATCH_OK")
