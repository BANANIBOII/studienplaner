// Lerncoach und NotebookLM-Verknüpfung. Rein lokal: alles wird aus den vorhandenen Daten berechnet,
// ohne externe KI und ohne API-Schlüssel.

const LC_TAG = 86400000;
const WDH_TAGE = [3, 7, 21];
const WDH_MAX = 120;   // längstes Intervall in Tagen
const COACH_TAGE = 14; // so viele Tage zeigt der Verlauf
// Aufgeklappt-Zustand der Coach-Listen, damit sie nach dem Neuaufbau offen bleiben
let coachOpen = {};
document.addEventListener("toggle", (e) => {
  const id = (e.target && e.target.id) || "";
  if (id.indexOf("coachFold-") === 0) coachOpen[id] = e.target.open;
}, true);

// Nur http(s)-Links zulassen (kein javascript: o. ä.)
function safeUrl(u) {
  try {
    const x = new URL(String(u || "").trim());
    return x.protocol === "https:" || x.protocol === "http:" ? x.href : "";
  } catch (_) { return ""; }
}
const tageBis = (dateStr) => Math.round((parseIso(dateStr) - parseIso(iso(new Date()))) / LC_TAG);
const lcListe = (arr) => (arr.length ? arr.join("; ") : "keine");

// Nächste offene Klausur eines Moduls (To-Do vom Typ „Klausur“ mit diesem Modul)
function klausurOf(name) {
  const today = iso(new Date());
  return state.todos
    .filter((t) => t.type === "klausur" && t.module === name && !t.done && t.date && t.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

// Dringlichkeit: offene Themen geteilt durch die Tage bis zur Klausur
function lernScores() {
  const out = [];
  for (const [name, m] of Object.entries(state.modules)) {
    if (m.archived) continue;
    const k = klausurOf(name);
    if (!k) continue;
    const offen = m.topics.filter((t) => !topicComplete(m, t)).length;
    const tage = Math.max(1, tageBis(k.date));
    out.push({ name, m, k, tage, offen, score: offen / tage, proTag: Math.ceil(offen / tage) });
  }
  return out.sort((a, b) => b.score - a.score);
}

// Freie Lücken von mindestens 45 Minuten zwischen den Vorlesungen von heute.
// Aufgaben mit Uhrzeit blockieren die Zeit genauso wie Termine.
function freieLuecken() {
  const now = new Date();
  const today = iso(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const evs = [
    ...state.events.filter((e) => e.date === today && !e.cancelled && e.start != null && e.end != null),
    ...state.todos.filter((t) => t.date === today && !t.done && t.time)
      .map((t) => ({ start: toMin(t.time), end: toMin(t.time) + (Number(t.duration) || DEFAULT_DURATION) })),
  ].sort((a, b) => a.start - b.start);
  const out = [];
  for (let i = 0; i < evs.length - 1; i++) {
    const von = Math.max(evs[i].end, nowMin);
    const bis = evs[i + 1].start;
    if (bis - von >= 45) out.push({ von, bis });
  }
  return out;
}

// Wiederholung: Basis ist die letzte Wiederholung, sonst das Erstellungsdatum
function wdhBasis(n) {
  const letzte = (n.wiederholt || []).slice(-1)[0];
  if (letzte) return letzte;
  return n.created ? iso(new Date(n.created)) : n.date;
}
// Wie viele Tage die Notiz jetzt ruhen darf. Neue Notizen starten wie bisher bei 3/7/21 Tagen.
// Danach bestimmt die Rückmeldung (Gewusst/Nochmal) das nächste Intervall.
function wdhInterval(n) {
  const iv = Number(n.wdhIv);
  if (Number.isFinite(iv) && iv >= 1) return Math.min(WDH_MAX, Math.round(iv));
  const count = (n.wiederholt || []).length;
  return WDH_TAGE[Math.min(count, WDH_TAGE.length - 1)];
}
// Fällig ab dem Intervall, nicht nur am exakten Tag: Wer an Tag 3 nicht in die App
// schaut, bekommt die Notiz an Tag 4 nachgeholt statt sie zu verlieren.
function wiederholungen(only) {
  const today = iso(new Date());
  const out = [];
  for (const [name, m] of Object.entries(state.modules)) {
    if (only && name !== only) continue;
    for (const n of m.notes) {
      if (!n.done && !(n.unklar || "").trim() && !noteUnklar(n).length) continue;
      const base = wdhBasis(n);
      if (!base) continue;
      const stufe = wdhInterval(n);
      const tage = Math.round((parseIso(today) - parseIso(base)) / LC_TAG);
      if (tage >= stufe) out.push({ name, m, n, tage, stufe, ueber: tage - stufe });
    }
  }
  return out.sort((a, b) => b.ueber - a.ueber);
}

// Offene Wissenslücken über alle Module – jede Zeile einzeln, nicht die ganze Notiz
function unklarListe(only) {
  const out = [];
  for (const [name, m] of Object.entries(state.modules)) {
    if (only && name !== only) continue;
    for (const n of m.notes) {
      for (const p of noteUnklar(n)) if (!p.done && p.text.trim()) out.push({ name, m, n, p });
    }
  }
  return out.sort((a, b) => (b.n.date || "").localeCompare(a.n.date || ""));
}

function notizTitel(name, m, n) {
  const thema = n.topicId ? (m.topics.find((t) => t.id === n.topicId) || {}).title : "";
  return `${name}${thema ? " · " + thema : ""} · ${fmtD(parseIso(n.date))}`;
}

// Rückmeldung nach dem Wiederholen: „Gewusst“ verlängert das Intervall, „Nochmal“
// holt die Notiz morgen wieder. Die Ease-Zahl merkt sich, wie leicht die Notiz fällt.
function wdhBewerten(name, id, result, quiet) {
  const n = state.modules[name] && state.modules[name].notes.find((x) => x.id === id);
  if (!n) return;
  const base = wdhInterval(n);
  n.wiederholt = [...(n.wiederholt || []), iso(new Date())];
  if (result === "again") {
    n.wdhEase = Math.max(1.3, (Number(n.wdhEase) || 2.3) - 0.25);
    n.wdhIv = 1;
    commit();
    if (!quiet) showToast("Morgen noch einmal · Intervall zurückgesetzt");
    return;
  }
  const ease = Math.min(3, (Number(n.wdhEase) || 2.3) + 0.12);
  n.wdhEase = ease;
  n.wdhIv = Math.min(WDH_MAX, Math.max(2, Math.round(base * ease)));
  commit();
  if (!quiet) showToast(`✓ Wiederholt · nächste Auffrischung in ${n.wdhIv} ${n.wdhIv === 1 ? "Tag" : "Tagen"}`);
}
// Alter Knopf bleibt als „Gewusst“ erhalten
function wdhMarkieren(name, id) { wdhBewerten(name, id, "good"); }
function unklarErledigen(name, id, pointId) {
  const n = state.modules[name] && state.modules[name].notes.find((x) => x.id === id);
  if (!n) return;
  const list = noteUnklar(n).map((p) => ({ ...p }));
  const p = list.find((x) => x.id === pointId) || list.find((x) => !x.done);
  if (!p) return;
  p.done = true;
  n.unklarList = list;
  n.unklar = noteUnklarText(n);
  delete n.unklarErledigt;
  commit();
  showToast("✓ Abgehakt");
}

// Lern-Prompt für NotebookLM aus den Daten dieses Moduls.
// Gibt Stand und Rahmen vor. Was du heute willst, schreibst du selbst hinein.
const SICHER_LABEL = { sicher: "sicher", wackelig: "wackelig", ueben: "muss üben", "": "nicht bewertet" };
function lernPromptText(name) {
  const m = state.modules[name];
  const k = klausurOf(name);
  const kurz = (s, max) => (s.length > max ? s.slice(0, max - 1) + "…" : s);
  const erledigt = m.topics.filter((t) => topicComplete(m, t)).map((t) => t.title);
  const offen = m.topics.filter((t) => !topicComplete(m, t)).map((t) => t.title);
  const unklar = m.notes.flatMap((n) => noteUnklar(n).filter((p) => !p.done && p.text.trim()).map((p) => p.text.trim())).slice(-10);
  const faellig = wiederholungen(name).slice(0, 8).map((x) => notizTitel(name, m, x.n));
  const letzte = m.notes
    .slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || (b.created || 0) - (a.created || 0))
    .slice(0, 3)
    .map((n) => `${notizTitel(name, m, n)}: ${kurz(String(n.done || "").split("\n").map((l) => l.trim().replace(/^[•\-]\s*/, "")).filter(Boolean).join(" · ") || "(keine Einträge)", 400)}`);
  const themen = m.topics.map((t, i) => `  #${i + 1} ${t.title} – Stand ${STAND_TXT[t.stand || "offen"]}, ${SICHER_LABEL[t.sicher || ""]}, Priorität ${PRIO_TXT[t.prio || "mittel"]}`);
  const datum = k ? `${fmtD(parseIso(k.date))} (in ${tageBis(k.date)} Tagen)` : "noch nicht eingetragen";
  return [
    `Ich lerne für die Klausur in ${name}. Termin: ${datum}. Stand meiner Notizen: ${fmtD(new Date())}.`,
    "",
    "Die Vorlesungsskripte liegen in diesem Notebook als Quellen. Nutze sie als Grundlage und nenne bei Erklärungen die passende Stelle.",
    "",
    "Mein aktueller Stand:",
    `- Abgeschlossen: ${lcListe(erledigt)}`,
    `- Noch offen: ${lcListe(offen)}`,
    `- Unklarheiten, die noch nicht geklärt sind: ${lcListe(unklar)}`,
    `- Zur Wiederholung fällig: ${lcListe(faellig)}`,
    "- Letzte Notizen:",
    ...(letzte.length ? letzte.map((l) => `  • ${l}`) : ["  keine"]),
    "",
    "Meine Themen (die Nummer brauche ich für die Rückmeldung):",
    ...(themen.length ? themen : ["  keine Themen angelegt"]),
    "",
    "Was ich jetzt brauche: [hier in einem Satz eintragen, z. B. „Erkläre Thema X mit Beispiel“, „Prüfe mich zu Kapitel 3“, „Lernplan für 2 Stunden“]",
    "",
    "Richte Umfang und Form der Antwort nach meinem Wunsch oben. Wenn mein Wunsch fehlt oder unklar ist, frag mich zuerst kurz nach, statt eine feste Anzahl Aufgaben vorzugeben. Wenn meine Notizen und die Skripte sich widersprechen oder etwas fehlt, sag mir das.",
    "",
    "Wenn ich am Ende „Lernstand“ schreibe, antworte nur mit diesem Block, ohne weiteren Text. Eine Zeile pro Thema, nur für die Themen, die sich geändert haben. Format:",
    "===LERNSTAND===",
    "Nummer | Thema | offen/dran/fertig | sicher/wackelig/ueben | kurze Notiz (oder -)",
    "===ENDE===",
  ].join("\n");
}

async function lernPromptKopieren(name) {
  const m = state.modules[name];
  if (!m) return;
  const url = safeUrl(m.notebookUrl);
  // Zuerst das Notebook öffnen, solange der Klick noch gilt (sonst blockiert der Browser das Fenster)
  if (url) window.open(url, "_blank", "noopener");
  const text = lernPromptText(name);
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch (_) {}
    ta.remove();
  }
  showToast(ok ? "Lern-Prompt kopiert!" : "Kopieren hat nicht geklappt");
}

// Modul-Detailansicht: Link speichern, Notebook öffnen, Prompt kopieren
function notebookCardHTML(name, m) {
  const n = enc(name);
  const url = safeUrl(m.notebookUrl);
  return `<div class="card">
    <div class="sec-title">NotebookLM</div>
    <form data-form="modnotebook" data-m="${n}" class="row quick-row">
      <input name="url" type="url" inputmode="url" placeholder="https://notebooklm.google.com/…" value="${esc(url)}" style="flex:1">
      <button class="btn">Speichern</button>
    </form>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
      ${url ? `<button class="btn" data-act="nbopen" data-m="${n}">Notebook öffnen</button>` : ""}
      <button class="btn ghost" data-act="nbprompt" data-m="${n}">Lern-Prompt kopieren &amp; Notebook öffnen</button>
      <button class="btn ghost" data-act="notexport" data-m="${n}">Notizen als Markdown</button>
      <button class="btn ghost" data-act="lernplan" data-m="${n}">Lernplan anlegen</button>
      <button class="btn ghost" data-act="themenpaste" data-m="${n}">Themen einfügen</button>
      <button class="btn ghost" data-act="lernstandpaste" data-m="${n}">Lernstand aus KI</button>
    </div>
  </div>`;
}

// Notizen eines Moduls als Markdown: zum Aufheben, Durchsuchen und Hochladen in NotebookLM
function moduleMarkdown(name) {
  const m = state.modules[name];
  if (!m) return "";
  const k = klausurOf(name);
  const md = [`# ${name}`, ""];
  if (k) md.push(`**Klausur:** ${fmtD(parseIso(k.date))}`, "");
  md.push(`**Stand:** ${fmtD(new Date())}`, "");
  if (m.topics.length) {
    md.push("## Themen", "");
    m.topics.forEach((t) => md.push(`- [${topicComplete(m, t) ? "x" : " "}] ${t.title}`));
    md.push("");
  }
  const notes = m.notes.slice().sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || (a.created || 0) - (b.created || 0));
  md.push("## Notizen", "");
  for (const n of notes) {
    const thema = n.topicId ? (m.topics.find((t) => t.id === n.topicId) || {}).title : "";
    md.push(`### ${fmtD(parseIso(n.date))}${thema ? " · " + thema : ""}`, "");
    for (const line of String(n.done || "").split("\n")) {
      const l = line.trim();
      if (!l) continue;
      md.push(l.startsWith("•") || l.startsWith("-") ? "- " + l.replace(/^[•\-]\s*/, "") : l);
    }
    const offen = noteUnklar(n).filter((p) => !p.done && p.text.trim());
    if (offen.length) {
      md.push("", "**Unklar:**");
      offen.forEach((p) => md.push(`- ${p.text.trim()}`));
    }
    md.push("");
  }
  return md.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
function exportModuleNotes(name) {
  const m = state.modules[name];
  if (!m) return;
  if (!m.notes.length && !m.topics.length) { showToast("Dieses Modul hat noch keine Notizen."); return; }
  const slug = name.toLowerCase().replace(/[^a-z0-9äöüß]+/gi, "-").replace(/^-+|-+$/g, "") || "modul";
  const blob = new Blob([moduleMarkdown(name)], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `studienplaner-${slug}-notizen.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(`Notizen als Markdown gespeichert (${m.notes.length} Einträge)`);
}

// Lernplan: offene Themen als Lernblöcke in den Kalender legen
function lernplanSlots(name, time, len) {
  const m = state.modules[name];
  if (!m) return [];
  const open = m.topics.filter((t) => !topicComplete(m, t));
  if (!open.length) return [];
  const k = klausurOf(name);
  const today = iso(new Date());
  // Der Tag vor der Klausur bleibt frei; ohne Termin verteilt sich der Plan über drei Wochen.
  const days = k ? Math.max(0, Math.round((parseIso(k.date) - parseIso(today)) / LC_TAG) - 1) : 21;
  const span = Math.max(0, Math.min(days, 3 * open.length));
  const last = k ? iso(addDays(parseIso(k.date), -1)) : "";
  const startMin = toMin(time || "17:00");
  const out = [];
  open.forEach((t, i) => {
    const offset = open.length === 1 ? 0 : Math.round((i * span) / (open.length - 1));
    const date = iso(addDays(parseIso(today), offset));
    const slot = placeLernBlock(date, startMin, len, last, out);
    if (slot) out.push({ ...slot, topic: t.title, topicId: t.id });
  });
  return out;
}
// Ersten freien Platz ab der gewünschten Uhrzeit suchen, sonst am nächsten Tag.
// lastDate begrenzt die Suche auf die Zeit vor der Klausur, planned sind die bereits
// gelegten Blöcke dieses Plans (sonst würden zwei Themen am selben Tag übereinander liegen).
function placeLernBlock(date, startMin, len, lastDate, planned) {
  let d = date, s = startMin;
  for (let guard = 0; guard < 80; guard++) {
    if (lastDate && d > lastDate) return null;
    if (s + len > 22 * 60) { d = iso(addDays(parseIso(d), 1)); s = startMin; continue; }
    const taken = (planned || []).some((p) => p.date === d && p.start < s + len && s < p.end);
    if (!taken && !lernSlotBusy(d, s, s + len)) return { date: d, start: s, end: s + len };
    s += 30;
  }
  return null;
}
function lernSlotBusy(date, s, e) {
  if (state.events.some((ev) => ev.date === date && !ev.cancelled && ev.start != null && ev.end != null && ev.start < e && s < ev.end)) return true;
  return state.todos.some((t) => t.date === date && t.time && !t.done
    && toMin(t.time) < e && s < toMin(t.time) + (Number(t.duration) || DEFAULT_DURATION));
}
function openLernplanModal(name) {
  const m = state.modules[name];
  if (!m) return;
  const open = m.topics.filter((t) => !topicComplete(m, t));
  if (!open.length) { showToast("Alle Themen sind erledigt – nichts zu planen."); return; }
  const k = klausurOf(name);
  const tage = k ? tageBis(k.date) : 0;
  openModal(`<h3>Lernplan anlegen</h3>
    <p class="muted" style="margin-top:0">${open.length} offene Themen${k ? ` · Klausur in ${tage} ${tage === 1 ? "Tag" : "Tagen"}` : " · kein Klausurtermin eingetragen"}. Jedes Thema wird ein Lernblock im Kalender.</p>
    <form data-form="lernplan" data-m="${enc(name)}">
      <div class="grid2">
        <div><label class="muted">Uhrzeit</label><input type="time" name="time" value="17:00" required></div>
        <div><label class="muted">Blocklänge</label><select name="len">${[30, 45, 60, 90].map((v) => `<option value="${v}" ${v === 60 ? "selected" : ""}>${v} Min</option>`).join("")}</select></div>
      </div>
      <p class="muted" style="margin-top:10px">Verteilt über die Tage bis zur Klausur, belegt nur freie Zeiten und lässt den letzten Tag vor der Prüfung frei.</p>
      <button class="btn wide">Lernblöcke anlegen</button>
    </form>`);
}

// ---------- Prüfungsreife: wie bereit ist ein Modul für die nächste Klausur? ----------
// Die Zahl ist bewusst einfach nachvollziehbar: Themenfortschritt zählt am meisten,
// dazu Notizen, abgezogen werden offene Wissenslücken und fällige Auffrischungen.
function pruefungsreife() {
  const wdh = wiederholungen();
  const out = [];
  for (const [name, m] of Object.entries(state.modules)) {
    if (m.archived) continue;
    const k = klausurOf(name);
    if (!k) continue;
    const total = m.topics.length;
    const done = m.topics.filter((t) => topicComplete(m, t)).length;
    const offen = Math.max(0, total - done);
    const topicPct = total ? done / total : 0;
    const coverage = Math.min(1, m.notes.length / Math.max(4, total * 2));
    const gaps = m.notes.flatMap((n) => noteUnklar(n)).filter((p) => !p.done && p.text.trim()).length;
    const due = wdh.filter((x) => x.name === name).length;
    const tage = Math.max(0, tageBis(k.date));
    const score = Math.max(0, Math.min(100, Math.round((topicPct * 0.55 + coverage * 0.2 + 0.17 - Math.min(0.22, gaps * 0.035) - Math.min(0.12, due * 0.025)) * 100)));
    // „kritisch“ erst kurz vor der Prüfung; früh im Semester ist ein niedriger Stand normal.
    const status = score >= 75 ? "bereit" : score >= 45 ? "auf Kurs" : tage <= 14 ? "kritisch" : "im Aufbau";
    const color = status === "bereit" ? "#22c55e" : status === "kritisch" ? "#f43f5e" : status === "auf Kurs" ? "#f59e0b" : "#60a5fa";
    let next;
    if (!total) next = "Themen im Protokoll anlegen";
    else if (topicPct < 0.7) next = `${offen} ${offen === 1 ? "Thema" : "Themen"} durchgehen`;
    else if (gaps) next = `${gaps} ${gaps === 1 ? "Wissenslücke" : "Wissenslücken"} klären`;
    else next = "Probeklausur schreiben";
    out.push({ name, m, k, total, done, offen, gaps, due, tage, score, status, color, next });
  }
  return out.sort((a, b) => a.tage - b.tage || a.score - b.score);
}

// ---------- Wochenlast und automatische Wochenplanung ----------
const WOCHE_STUNDEN_MAX = 7;   // mehr als das an einem Tag gilt als voll
function weekLast() {
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(now, i), ds = iso(d);
    const evs = state.events.filter((e) => e.date === ds && !e.cancelled && e.start != null && e.end != null);
    const evMin = evs.reduce((n, e) => n + Math.max(0, e.end - e.start), 0);
    const open = state.todos.filter((t) => !t.done && t.date === ds);
    const taskMin = open.reduce((n, t) => n + (t.time ? (Number(t.duration) || DEFAULT_DURATION) : 0), 0);
    const exams = open.filter((t) => t.type === "klausur").length;
    const h = (evMin + taskMin) / 60;
    return { d, ds, evs, open, exams, due: open.length, h, warn: h > WOCHE_STUNDEN_MAX || open.length >= 4 || exams > 0 };
  });
}
// Vorschlag: offene Themen der dringendsten Module auf die nächsten 7 Tage verteilen.
// Höchstens ein Block pro Tag, nur in freie Zeiten und vor dem letzten Tag vor der Prüfung.
let weekPlanDraft = null;
function weekPlanProposal() {
  const scores = lernScores();
  if (!scores.length) return [];
  const today = new Date();
  const topics = [];
  scores.forEach((s) => {
    s.m.topics.filter((t) => !topicComplete(s.m, t)).forEach((t) => {
      topics.push({ name: s.name, topic: t.title, exam: s.k.date, tage: s.tage });
    });
  });
  if (!topics.length) return [];
  topics.sort((a, b) => a.exam.localeCompare(b.exam) || a.name.localeCompare(b.name, "de"));
  const out = [];
  const used = new Set();
  topics.slice(0, 12).forEach((t, i) => {
    const maxOff = Math.max(0, Math.min(6, t.tage - 1));
    const last = iso(addDays(parseIso(t.exam), -1));
    let placed = null;
    for (let k = 0; k <= maxOff && !placed; k++) {
      const off = (i + k) % (maxOff + 1);
      if (used.has(off)) continue;
      const slot = placeLernBlock(iso(addDays(today, off)), 17 * 60, 60, last, out);
      if (slot && slot.date >= iso(today) && slot.date <= iso(addDays(today, 6))) placed = { ...slot, ...t };
    }
    if (placed) {
      out.push(placed);
      used.add(Math.round((parseIso(placed.date) - parseIso(iso(today))) / LC_TAG));
    }
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}
function openWeekPlan() {
  const proposal = weekPlanProposal();
  weekPlanDraft = proposal;
  const rows = weekLast().map((d) => {
    const add = proposal.filter((p) => p.date === d.ds).reduce((n, p) => n + (p.end - p.start), 0);
    const total = d.h + add / 60;
    return { ...d, add, total, warn: total > WOCHE_STUNDEN_MAX || d.due >= 4 || d.exams > 0 };
  });
  const warn = rows.filter((r) => r.warn);
  const bars = rows.map((r) => `<div class="wl-col" title="${WEEKDAYS_LONG[(r.d.getDay() + 6) % 7]} · ${r.total.toFixed(1).replace(".", ",")} h · ${r.due} offene Aufgaben"><span class="wl-val">${r.total ? r.total.toFixed(1).replace(".", ",") : "–"}</span><div class="wl-track"><i style="height:${Math.min(100, Math.round((r.total / 8) * 100))}%;background:${r.warn ? "var(--now)" : "var(--accent)"}"></i></div><b>${WEEKDAYS[(r.d.getDay() + 6) % 7]}</b><small>${parseIso(r.ds).getDate()}.</small></div>`).join("");
  const plan = proposal.length
    ? proposal.map((p) => `<div class="listrow"><span class="pdot" style="background:${colorOf(p.name)}"></span><div class="grow"><b>${esc(p.name)}</b><div class="muted">${WEEKDAYS_LONG[(parseIso(p.date).getDay() + 6) % 7]} ${fmtD(parseIso(p.date))} · ${fmtMin(p.start)}–${fmtMin(p.end)} · ${esc(p.topic)}</div></div></div>`).join("")
    : `<div class="muted">Keine offenen Themen mit Klausurtermin – lege zuerst eine Klausur und Themen an.</div>`;
  openModal(`<h3>Woche planen</h3>
    <p class="muted" style="margin-top:0">Vorschlag für die nächsten 7 Tage. Lernblöcke kommen nur in freie Zeiten und vor die jeweilige Prüfung.</p>
    <div class="wl-bars">${bars}</div>
    <div class="${warn.length ? "push-warn" : "muted"}" style="margin:12px 0">${warn.length
      ? `<b>Lastwarnung:</b> ${warn.map((r) => `${WEEKDAYS_LONG[(r.d.getDay() + 6) % 7]} ${r.total.toFixed(1).replace(".", ",")} h${r.due >= 4 ? ` · ${r.due} Aufgaben` : ""}${r.exams ? " · Klausur" : ""}`).join(" · ")}`
      : "Die Woche ist von der Last her machbar."}</div>
    <div class="sec-title">Vorschlag · ${proposal.length} ${proposal.length === 1 ? "Block" : "Blöcke"} je 60 Min</div>
    ${plan}
    <div class="sheet-actions">
      <button class="btn ghost" data-act="mclose">Abbrechen</button>
      <div class="right"><button class="btn" data-act="weekplanapply" ${proposal.length ? "" : "disabled"}>Lernblöcke anlegen</button></div>
    </div>`);
}
function applyWeekPlan() {
  const list = weekPlanDraft || [];
  if (!list.length) return;
  for (const p of list) state.events.push({ id: uid(), name: p.name, date: p.date, start: p.start, end: p.end, room: "Lernblock", desc: "Lernblock · " + p.topic });
  weekPlanDraft = null;
  closeModal();
  commit();
  showToast(`${list.length} ${list.length === 1 ? "Lernblock" : "Lernblöcke"} in den Kalender gelegt`);
}
// Freie Lücke aus dem Coach direkt als Lernblock einplanen (höchstens 60 Minuten).
// Beginnt erst ab jetzt, bleibt in der Lücke und weicht belegten Zeiten aus.
function planGap(von, bis, name) {
  const date = iso(new Date());
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let s = Math.ceil(Math.max(Number(von) || 0, nowMin) / 15) * 15;
  const len = Math.min(60, Math.floor(((Number(bis) || 0) - s) / 15) * 15);
  if (len < 30) { showToast("Die Lücke ist zu kurz für einen Lernblock."); return; }
  for (let guard = 0; guard < 8 && lernSlotBusy(date, s, s + len); guard++) s += 15;
  if (s + len > Number(bis)) { showToast("Die Lücke ist inzwischen belegt."); return; }
  const mod = name && state.modules[name] ? name : "";
  state.events.push({ id: uid(), name: mod || "Lernzeit", date, start: s, end: s + len, room: "Lernblock", desc: "Lernblock" + (mod ? " · " + mod : "") });
  commit();
  showToast(`Lernblock ${fmtMin(s)}–${fmtMin(s + len)} eingeplant`);
}

// Dashboard-Karte „Prüfungsreife“ mit Wochenlast
function cockpitHTML() {
  if (!Object.keys(state.modules).length) return "";
  const ready = pruefungsreife();
  const load = weekLast();
  const avg = ready.length ? Math.round(ready.reduce((n, r) => n + r.score, 0) / ready.length) : 0;
  const rows = ready.length
    ? ready.slice(0, 4).map((r) => `<div class="ready-row">
        <div class="ready-top"><span class="pdot" style="background:${r.m.color}"></span><b class="grow">${esc(r.name)}</b>
          <span class="ready-pill" style="color:${r.color};border-color:${r.color}">${r.status}</span>
          <span class="muted">${r.tage === 0 ? "heute" : "in " + r.tage + " T."}</span></div>
        <div class="progress" style="height:7px;margin:7px 0 5px"><div style="width:${r.score}%;background:${r.color}"></div></div>
        <div class="muted ready-next">${r.score} % · ${esc(r.next)}</div>
      </div>`).join("") + (ready.length > 4 ? `<div class="muted" style="font-size:12px;margin-top:4px">… und ${ready.length - 4} weitere</div>` : "")
    : `<div class="muted">Noch keine Klausur mit Termin. Lege eine Klausur als To-Do an, dann erscheint hier die Klausur-Bereitschaft.</div>`;
  const warn = load.filter((d) => d.warn);
  const bars = load.map((d) => `<div class="wl-col small" title="${WEEKDAYS_LONG[(d.d.getDay() + 6) % 7]} · ${d.h.toFixed(1).replace(".", ",")} h · ${d.due} offene Aufgaben"><div class="wl-track"><i style="height:${Math.min(100, Math.round((d.h / 8) * 100))}%;background:${d.warn ? "var(--now)" : "var(--accent)"}"></i></div><b>${WEEKDAYS[(d.d.getDay() + 6) % 7]}</b></div>`).join("");
  const focus = ready[0];
  return `<div class="card cockpit">
    <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
      <h3 style="margin:0">Klausur-Bereitschaft</h3>
      <div><b style="font-size:20px">${ready.length ? avg + " %" : "–"}</b><span class="muted"> Ø bereit</span></div>
    </div>
    <p class="muted" style="margin:6px 0 10px">Aus Themen, Notizen, Wissenslücken und Auffrischungen. Die nächste Prüfung steht oben.</p>
    ${rows}
    <div class="sec-title" style="margin-top:14px">Last diese Woche</div>
    <div class="wl-bars small">${bars}</div>
    <div class="${warn.length ? "push-warn" : "muted"}" style="margin-top:8px">${warn.length
      ? `<b>${warn.length} ${warn.length === 1 ? "Tag ist" : "Tage sind"} voll:</b> ${warn.map((d) => `${WEEKDAYS_LONG[(d.d.getDay() + 6) % 7]} ${d.h.toFixed(1).replace(".", ",")} h${d.due >= 4 ? ` · ${d.due} Aufgaben` : ""}${d.exams ? " · Klausur" : ""}`).join(", ")}`
      : "Keine Überlast erkennbar."}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
      <button class="btn" data-act="weekplan">Woche planen</button>
      ${focus ? `<button class="btn ghost" data-act="lernplan" data-m="${enc(focus.name)}">Lernplan ${esc(focus.name)}</button>` : ""}
    </div>
  </div>`;
}

// ---------- Geführte Auffrischung ----------
// Eine Notiz nach der anderen, die Antwort erst auf Tippen: so wird aus der Liste eine
// kurze Runde, die auch in zehn Minuten passt – und das Tagesziel bekommt Inhalt.
let review = null;
// Läuft beim Schließen des Fensters: Zurück-Taste, Tipp auf den Hintergrund, anderes Fenster.
// So bleibt kein halber Sitzungszustand zurück.
function reviewReset() {
  review = null;
}
function reviewStart(only) {
  const items = wiederholungen(only || null).map((x) => ({ name: x.name, m: x.m, n: x.n }));
  if (!items.length) {
    showToast(only ? "Nichts zur Auffrischung in diesem Modul." : "Nichts zur Auffrischung – alles aktuell.");
    return;
  }
  review = { only: only || "", items, i: 0, show: false, good: 0, again: 0 };
  openModal(reviewSheetHTML());
}
// Nur das Fenster neu zeichnen: die Ansicht dahinter bleibt, wo sie ist.
function reviewDraw() {
  const sheet = document.querySelector("#modalRoot .sheet");
  if (review && sheet) sheet.innerHTML = reviewSheetHTML();
}
function reviewShowAnswer() {
  if (!review) return;
  review.show = true;
  reviewDraw();
}
function reviewStep(result) {
  if (!review) return;
  const it = review.items[review.i];
  if (result && it) {
    if (result === "good") review.good++;
    else review.again++;
    wdhBewerten(it.name, it.n.id, result, true);   // Rückmeldung gibt die Auswertung am Ende
  }
  review.i++;
  review.show = false;
  reviewDraw();
}
function reviewClose() {
  closeModal();   // setzt die Sitzung über reviewReset zurück
}
function reviewSheetHTML() {
  const total = review.items.length;
  const goal = coachGoal();
  const hist = coachHistory(review.only || null);
  const today = hist[hist.length - 1].total;
  if (review.i >= total) {
    return `<h3>Auffrischung geschafft</h3>
      <p class="muted" style="margin-top:0">${coachPlural(total, "Notiz", "Notizen")} durchgegangen.</p>
      <div class="review-stat">
        <div><b>${review.good}</b><span class="muted">gewusst</span></div>
        <div><b>${review.again}</b><span class="muted">nochmal</span></div>
        <div><b>${today} von ${goal}</b><span class="muted">heute</span></div>
      </div>
      <p class="muted">${review.again ? "Was du auf „Nochmal“ gesetzt hast, kommt morgen wieder." : "Alles gewusst – die Abstände sind gewachsen."}</p>
      <button class="btn wide" data-act="reviewclose">Fertig</button>`;
  }
  const it = review.items[review.i];
  const offen = noteUnklar(it.n).filter((p) => !p.done && p.text.trim());
  const body = String(it.n.done || "").trim();
  const hint = body || offen.length ? "Was weißt du noch? Denk kurz nach, dann zeig die Notiz." : "Diese Notiz hat keinen Text – überspringen ist hier richtig.";
  return `<div class="review-top"><span class="muted">Auffrischung ${review.i + 1} von ${total}</span><span class="muted">${today} von ${goal} heute</span></div>
    <div class="progress review-progress"><div style="width:${Math.round((review.i / total) * 100)}%"></div></div>
    <div style="margin-top:14px"><span class="pdot" style="background:${it.m.color}"></span> <b>${esc(it.name)}</b></div>
    <div class="muted" style="font-size:13px">${esc(notizTitel(it.name, it.m, it.n))}</div>
    ${review.show
      ? `${body ? `<div class="review-quote">${esc(body)}</div>` : ""}
        ${offen.length ? `<div class="sec-title">Unklar</div>${offen.map((p) => `<div class="listrow">${esc(p.text.trim())}</div>`).join("")}` : ""}`
      : `<p class="review-hint">${hint}</p>`}
    <div class="review-actions">
      ${review.show
        ? `<button class="btn" data-act="reviewgood">Gewusst</button><button class="btn ghost" data-act="reviewagain">Nochmal</button>`
        : `<button class="btn" data-act="reviewshow">Notiz zeigen</button>`}
      <button class="btn ghost btn-sm" data-act="reviewskip">Überspringen</button>
    </div>
    <div style="margin-top:14px"><button class="btn ghost btn-sm" data-act="reviewclose">Beenden</button></div>`;
}

// Lerncoach-Karte. Ohne Angabe für den Reiter (alle Module), mit Modulnamen für das Modul-Detail.
function coachCardHTML(only) {
  if (!Object.keys(state.modules).length) return "";
  const scores = only ? lernScores().filter((s) => s.name === only) : lernScores();
  const focus = scores[0] || null;
  const luecken = freieLuecken();
  const unklar = unklarListe(only);
  const fokusName = focus ? focus.name : "";
  const readyList = pruefungsreife().filter((r) => !only || r.name === only);
  const ready = readyList[0] || null;
  const avg = readyList.length ? Math.round(readyList.reduce((n, r) => n + r.score, 0) / readyList.length) : 0;
  const gap = luecken[0] || null;
  const detailKey = "coachFold-detail" + (only ? "-" + enc(only) : "-all");

  // Der Kopf sagt Modul, Tage und Tempo schon – hier bleiben Termin und Prompt.
  const fokusSection = focus
    ? `<div class="sec-title" style="margin-top:6px">Fokus heute</div>
      <div class="listrow" style="align-items:center;gap:8px">
        <div class="grow"><b>${esc(focus.name)}</b><div class="muted">Klausur am ${fmtD(parseIso(focus.k.date))} · ${focus.offen} offene ${focus.offen === 1 ? "Thema" : "Themen"}</div></div>
        <button class="btn ghost btn-sm" data-act="nbprompt" data-m="${enc(focus.name)}">Lern-Prompt</button>
      </div>`
    : "";

  const lueckenBlock = luecken.length
    ? luecken.map((l) => `<div class="listrow" style="align-items:center;gap:8px"><div class="grow">Freie Lernzeit von ${fmtMin(l.von)} bis ${fmtMin(l.bis)}${fokusName ? ` – ideal für ${esc(fokusName)}` : ""}</div><button class="btn ghost btn-sm" data-act="lueckeplan" data-v="${l.von}" data-e="${l.bis}" data-m="${enc(fokusName || only || "")}">Einplanen</button></div>`).join("")
    : `<div class="muted">Heute keine Lücke von 45 Minuten mehr.</div>`;

  const unklarBlock = unklar.length
    ? unklar.map((x) => `<div class="listrow" style="align-items:center;gap:8px">
        <div class="grow"><b>${esc(x.p.text.trim())}</b><div class="muted" style="font-size:12px">${esc(notizTitel(x.name, x.m, x.n))}</div></div>
        <button class="btn ghost btn-sm" data-act="lcopen" data-m="${enc(x.name)}">Öffnen</button>
        <button class="btn btn-sm" data-act="unklarok" data-m="${enc(x.name)}" data-id="${x.n.id}" data-p="${esc(x.p.id)}">Abhaken</button>
      </div>`).join("")
    : `<div class="muted">Keine offenen Wissenslücken. Trag im Notizfenster unter „Unklar“ ein, was du vertiefen willst.</div>`;

  return `<div class="card ${only ? "coach-module" : "lerncoach"}">
    ${heuteFrage(only)}
    <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
      <h3 style="margin:0">Lerncoach</h3>
      ${only && ready ? `<span class="ready-pill" style="color:${ready.color};border-color:${ready.color}">${ready.status}</span>` : readyList.length ? `<span class="muted">Ø ${avg} % Klausur-Bereitschaft</span>` : ""}
    </div>
    ${coachBarsHTML(only)}
    <div class="ch-today">
      <div class="ch-row">
        <div class="grow"><b>${focus ? esc(focus.name) : "Kein Klausurtermin"}</b>
          <div class="muted">${focus ? `Klausur in ${coachPlural(focus.tage, "Tag", "Tagen")} · ${focus.offen} offene ${focus.offen === 1 ? "Thema" : "Themen"} · ${focus.proTag} ${focus.proTag === 1 ? "Lernblock" : "Lernblöcke"} pro Tag` : only ? "Lege eine Klausur als To-Do an (Art „Klausur“, Modul wählen)." : "Lege eine Klausur an (To-Do, Art „Klausur“, mit Modul)."}</div></div>
        ${focus ? `<button class="btn ghost btn-sm" data-act="lernplan" data-m="${enc(focus.name)}">Lernplan</button>` : ""}
      </div>
      <div class="ch-row">
        <div class="grow"><b>${gap ? `${fmtMin(gap.von)}–${fmtMin(gap.bis)} frei` : "Keine Lücke mehr heute"}</b>
          <div class="muted">${gap ? "Direkt als Lernblock in den Kalender legen." : "Der Coach meldet sich wieder, wenn Zeit frei wird."}</div></div>
        ${gap ? `<button class="btn ghost btn-sm" data-act="lueckeplan" data-v="${gap.von}" data-e="${gap.bis}" data-m="${enc(focus ? focus.name : only || "")}">Einplanen</button>` : ""}
      </div>
    </div>
    ${heuteLernblockHTML(only)}
    <div class="sec-title" style="margin-top:10px">Heute üben</div>
    ${uebenBlockHTML(only)}
    <details class="coach-fold" id="${detailKey}" ${coachOpen[detailKey] ? "open" : ""}>
      <summary>Details${unklar.length ? ` <span class="fold-n">${unklar.length}</span>` : ""}</summary>
      ${fokusSection}
      <div class="sec-title" style="margin-top:14px">Freie Lernzeit heute</div>
      ${lueckenBlock}
      <div class="sec-title" style="margin-top:14px">Offene Wissenslücken</div>
      ${unklarBlock}
    </details>
  </div>`;
}

// ---------- Tagesziel und Verlauf ----------
// Gezählt wird, was man im Coach und im Protokoll wirklich tut: jede bewertete
// Auffrischung, jede Gelernt-Antwort am Thema und jeder abgehakte Eintrag.
const coachPlural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const coachGoal = () => Math.max(1, Math.round(Number(state.settings.coachGoal) || 3));

// Gelernt-Antworten zählen wie eine Auffrischung: sie sind Arbeit am Thema, auch wenn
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
}
function coachHistory(name, days = COACH_TAGE) {
  const today = new Date();
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(today, i - (days - 1));
    const ds = iso(d);
    return { ds, d, ...coachDay(name, ds) };
  });
}
// Serie: aufeinanderfolgende Tage mit mindestens einer Einheit. Ein noch leerer
// heutiger Tag bricht die Serie nicht ab, solange gestern etwas geschafft wurde.
function coachStreak(hist) {
  let i = hist.length - 1;
  if (i >= 0 && !hist[i].total) i--;
  let n = 0;
  for (; i >= 0 && hist[i].total; i--) n++;
  return n;
}
// Fortschritt heute + Balken der letzten 14 Tage, für ein Modul oder alles
function coachBarsHTML(name) {
  const hist = coachHistory(name);
  const goal = coachGoal();
  const today = hist[hist.length - 1].total;
  const week = hist.slice(-7).reduce((n, x) => n + x.total, 0);
  const streak = coachStreak(hist);
  const max = Math.max(goal, ...hist.map((x) => x.total));
  const bars = hist.map((x) => `<div class="wl-col" title="${fmtD(x.d)} · ${coachPlural(x.total, "Einheit", "Einheiten")} (${x.haken} abgehakt, ${x.wdh} aufgefrischt${x.gelernt ? `, ${x.gelernt} gelernt` : ""})"><div class="wl-track"><i style="height:${Math.round((x.total / max) * 100)}%;background:${x.total >= goal ? "var(--accent)" : "color-mix(in srgb, var(--accent) 45%, transparent)"}"></i></div><b>${WEEKDAYS[(x.d.getDay() + 6) % 7].charAt(0)}</b></div>`).join("");
  return `<div class="ch-wrap">
    <div class="ch-head"><b>${today} von ${goal} heute</b><span class="muted">${week} in 7 Tagen${streak ? ` · ${coachPlural(streak, "Tag", "Tage")} Serie` : ""}</span></div>
    <div class="progress ch-goal"><div style="width:${Math.min(100, Math.round((today / goal) * 100))}%"></div></div>
    <div class="wl-bars small">${bars}</div>
  </div>`;
}

// Kleine Coach-Zeile auf der Modulkarte im Lerncoach-Reiter
function coachBadgeHTML(name) {
  const r = pruefungsreife().find((x) => x.name === name);
  if (!r) return "";
  return `<div class="coach-badge"><span class="ready-pill" style="color:${r.color};border-color:${r.color}">${r.status}</span><span class="muted">${r.score} % · ${esc(r.next)}</span></div>`;
}

// Dashboard-Karte „Lerncoach“: kurze Zusammenfassung und Sprung in den Reiter
function lerncoachHTML() {
  if (!Object.keys(state.modules).length) return "";
  const focus = lernScores()[0] || null;
  const unklar = unklarListe().length;
  const goal = coachGoal();
  const today = coachDay("", iso(new Date())).total;
  const an = [];
  if (unklar) an.push(coachPlural(unklar, "offene Wissenslücke", "offene Wissenslücken"));
  if (focus) an.push(`nächste Klausur ${esc(focus.name)} in ${coachPlural(focus.tage, "Tag", "Tagen")}`);
  return `<div class="card lerncoach">
    <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
      <h3 style="margin:0">Lerncoach</h3>
      <span class="muted">${today} von ${goal} heute</span>
    </div>
    <p style="margin:8px 0 10px">${an.length ? an.join(" · ") : "Nichts fällig – alles im Griff."}</p>
    <div class="progress" style="height:6px"><div style="width:${Math.min(100, Math.round((today / goal) * 100))}%"></div></div>
    <div class="row" style="gap:8px;margin-top:12px"><button class="btn" data-act="coachgo">Zum Lerncoach</button></div>
  </div>`;
}

// ---------- Themen einfügen, Lernstand aus der KI, Gelernt abhaken ----------
const LS_STAND = { offen: "offen", dran: "dran", fertig: "fertig" };
const LS_SICHER = { sicher: "sicher", wackelig: "wackelig", ueben: "ueben", "üben": "ueben" };
const PRIO_W = { hoch: 3, mittel: 2, niedrig: 1 };
const SICHER_W = { ueben: 3, wackelig: 2, "": 2, sicher: 1 };
let lernstandPending = null;

// Aufzählungszeichen und Nummern vor einem Thema entfernen
function cleanLine(l) { return l.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "").trim(); }

async function kopiereText(text, okText) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {}
  showToast(ok ? okText : "Kopieren hat nicht geklappt");
}

function themenPromptText(name) {
  return `Liste alle Themen auf, die in den Vorlesungsskripten dieses Notebooks für die Klausur ${name} vorkommen. Antworte nur mit der Liste: eine Zeile pro Thema, ohne Nummerierung, ohne Erklärungen und ohne Überschriften.`;
}

function openThemenModal(name) {
  openModal(`<h3>Themen einfügen</h3>
    <p class="muted" style="margin-top:0">Eine Zeile pro Thema. Aufzählungszeichen und Nummern werden entfernt, doppelte Themen übersprungen.</p>
    <form data-form="themen" data-m="${enc(name)}">
      <textarea name="liste" rows="8" required style="width:100%" placeholder="Thema 1&#10;Thema 2"></textarea>
      <button class="btn wide">Themen anlegen</button>
    </form>
    <button class="btn ghost wide" style="margin-top:8px" data-act="themenprompt" data-m="${enc(name)}">Prompt für die Themenliste kopieren</button>`);
}

function openLernstandModal(name) {
  openModal(`<h3>Lernstand aus der KI</h3>
    <p class="muted" style="margin-top:0">Den Block aus der Antwort einfügen. Vorher siehst du eine Vorschau und entscheidest, was übernommen wird.</p>
    <form data-form="lernstand" data-m="${enc(name)}">
      <textarea name="stand" rows="8" required style="width:100%" placeholder="1 | Thema A | dran | wackelig | Formel noch nicht hergeleitet"></textarea>
      <button class="btn wide">Vorschau</button>
    </form>`);
}

// Zeilen „Nummer | Thema | Stand | Sicherheit | Notiz“ lesen. Zählt der Titel, wird er vorrangig genommen,
// so verrutscht eine verwechselte Nummer nicht. Ältere Zeilen ohne Thema-Spalte gehen auch.
function lernstandParsen(name, text) {
  const m = state.modules[name];
  const norm = (x) => String(x || "").trim().toLowerCase();
  const eintraege = [];
  const fehler = [];
  for (const raw of String(text || "").split("\n")) {
    if (!raw.includes("|")) continue;
    const teile = raw.split("|").map((x) => x.trim());
    if (/^nummer\b/i.test(teile[0])) continue;        // Kopfzeile
    const neu = teile.length >= 5;
    const nr = Number(teile[0].replace(/^#/, ""));
    const titel = neu ? teile[1] : "";
    const rest = neu ? teile.slice(2) : teile.slice(1);
    let t = null;
    let grund = "";
    if (neu && titel) {
      t = m.topics.find((x) => norm(x.title) === norm(titel)) || null;
      if (!t) grund = `Thema „${titel}“ nicht gefunden`;
    } else if (Number.isInteger(nr)) {
      t = m.topics[nr - 1] || null;
      if (!t) grund = `Nummer ${teile[0]} gibt es nicht`;
    } else grund = "Nummer fehlt";
    if (!t) { fehler.push({ roh: raw.trim(), grund }); continue; }
    const st = (rest[0] || "").toLowerCase();
    const si = (rest[1] || "").toLowerCase();
    const stand = !st || st === "-" ? null : LS_STAND[st];
    const sicher = !si || si === "-" ? null : LS_SICHER[si];
    if (st && st !== "-" && !stand) { fehler.push({ roh: raw.trim(), grund: `Stand „${rest[0]}“ unbekannt` }); continue; }
    if (si && si !== "-" && !sicher) { fehler.push({ roh: raw.trim(), grund: `Sicherheit „${rest[1]}“ unbekannt` }); continue; }
    const notiz = rest.slice(2).join(" | ").trim();
    eintraege.push({ t, stand, sicher, notiz: notiz === "-" ? "" : notiz });
  }
  return { eintraege, fehler };
}

function lernstandVorschau(name, text) {
  const { eintraege, fehler } = lernstandParsen(name, text);
  if (!eintraege.length) {
    openModal(`<h3>Nichts übernommen</h3>
      <p class="muted" style="margin-top:0">Keine Zeile war lesbar. Erwartet wird: Nummer | Thema | Stand | Sicherheit | Notiz</p>
      ${fehler.map((f) => `<div class="muted" style="font-size:13px">„${esc(f.roh)}“ – ${esc(f.grund)}</div>`).join("")}`);
    return;
  }
  lernstandPending = { name, eintraege };
  openModal(`<h3>Vorschau</h3>
    <p class="muted" style="margin-top:0">Nur angehakte Zeilen werden übernommen.</p>
    ${eintraege.map((e, i) => `<label class="listrow" style="align-items:flex-start;gap:8px">
      <input type="checkbox" data-ls="${i}" checked style="margin-top:4px">
      <div class="grow"><b>${esc(e.t.title)}</b>
        <div class="muted" style="font-size:13px">${e.stand ? `Stand: ${STAND_TXT[e.t.stand || "offen"]} → ${STAND_TXT[e.stand]}` : ""}${e.sicher ? `${e.stand ? " · " : ""}Sicherheit: ${SICHER_TXT[e.t.sicher || ""]} → ${SICHER_TXT[e.sicher]}` : ""}</div>
        ${e.notiz ? `<div class="muted" style="font-size:13px">Notiz: ${esc(e.notiz)}</div>` : ""}
      </div></label>`).join("")}
    ${fehler.length ? `<div class="sec-title" style="margin-top:12px">Nicht erkannt (${fehler.length})</div>${fehler.map((f) => `<div class="muted" style="font-size:13px">„${esc(f.roh)}“ – ${esc(f.grund)}</div>`).join("")}` : ""}
    <button class="btn wide" data-act="lernstandok" data-m="${enc(name)}" style="margin-top:12px">Übernehmen</button>`);
}

function uebernehmeLernstand(name) {
  const p = lernstandPending;
  const m = state.modules[name];
  if (!p || p.name !== name || !m) return;
  let n = 0;
  document.querySelectorAll("[data-ls]").forEach((c) => {
    if (!c.checked) return;
    const e = p.eintraege[Number(c.dataset.ls)];
    if (!e) return;
    if (e.stand) e.t.stand = e.stand;
    if (e.sicher) e.t.sicher = e.sicher;
    if (e.stand || e.sicher) e.t.zuletzt = iso(new Date());
    if (e.notiz) m.notes.push({ id: uid(), date: iso(new Date()), done: e.notiz, todo: "", created: Date.now(), topicId: e.t.id });
    n++;
  });
  lernstandPending = null;
  closeModal(); commit();
  showToast(n ? `✓ Lernstand bei ${n} ${n === 1 ? "Thema" : "Themen"} übernommen` : "Nichts ausgewählt");
}

// Formulare aus diesem Teil: Themen-Liste und Lernstand-Block
function lernFormSubmit(f, data) {
  const name = dec(f.dataset.m);
  const m = state.modules[name];
  if (!m) return;
  if (f.dataset.form === "themen") {
    const seen = new Set(m.topics.map((t) => t.title.trim().toLowerCase()));
    let neu = 0;
    for (const raw of String(data.liste || "").split("\n")) {
      const title = cleanLine(raw).slice(0, 200);
      if (!title || seen.has(title.toLowerCase())) continue;
      seen.add(title.toLowerCase());
      m.topics.push({ id: uid(), title, stand: "offen", sicher: "", prio: "mittel" });
      neu++;
    }
    closeModal(); commit();
    showToast(neu ? `✓ ${neu} ${neu === 1 ? "Thema" : "Themen"} angelegt` : "Keine neuen Themen gefunden");
    return;
  }
  if (f.dataset.form === "lernstand") lernstandVorschau(name, data.stand);
}

// Gelernt: drei Antworten, die die Sicherheit des Themas setzen
function openLernModal(name, id) {
  const m = state.modules[name];
  const t = m && topicOf(m, id);
  if (!t) return;
  openModal(`<h3>Gelernt: ${esc(t.title)}</h3>
    <p class="muted" style="margin-top:0">Wie sicher bist du?</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button class="btn" data-act="tlearnset" data-m="${enc(name)}" data-id="${id}" data-v="gut">Sicher</button>
      <button class="btn ghost" data-act="tlearnset" data-m="${enc(name)}" data-id="${id}" data-v="geht">Wackelig</button>
      <button class="btn ghost" data-act="tlearnset" data-m="${enc(name)}" data-id="${id}" data-v="noch">Üben</button>
      <button class="btn ghost" data-act="tspaeter" data-m="${enc(name)}" data-id="${id}">Heute nicht</button>
    </div>`);
}

// Setzt Sicherheit und Stand eines Themas nach einer Antwort. Gibt die Sicherheit zurück oder null.
function themaGelernt(t, v) {
  const sicher = { gut: "sicher", geht: "wackelig", noch: "ueben" }[v];
  if (!t || !sicher) return null;
  t.sicher = sicher;
  delete t.nichtHeute; t.aufschub = 0;
  if ((t.stand || "offen") === "offen") t.stand = "dran";
  t.zuletzt = iso(new Date());
  return sicher;
}
const GELERNT_TXT = { gut: "gut gelernt", geht: "geht so", noch: "noch nicht" };
const SPAETER_TXT = "Kommt in den nächsten Tagen öfter, bis du es gemacht hast";

// „Heute nicht“: heute ausblenden, danach mit jedem Aufschub höher einordnen
function themaSpaeter(t) {
  if (!t) return;
  t.nichtHeute = iso(new Date());
  t.aufschub = (t.aufschub || 0) + 1;
}
function setzeSpaeter(name, id) {
  const m = state.modules[name];
  const t = m && topicOf(m, id);
  if (!t) { showToast("Das Thema gibt es nicht mehr"); closeModal(); return; }
  themaSpaeter(t);
  closeModal(); commit();
  showToast(SPAETER_TXT);
}

function setzeGelernt(name, id, v) {
  const m = state.modules[name];
  const t = m && topicOf(m, id);
  if (!t) { showToast("Das Thema gibt es nicht mehr"); closeModal(); return; }
  if (!themaGelernt(t, v)) return;
  lernEinheit(name);
  closeModal(); commit();
  showToast(v === "gut" ? "✓ Gut gelernt" : v === "geht" ? "Bleibt auf dem Plan" : "Kommt bald wieder");
}

// Heute üben: offene Themen nach Priorität, Sicherheit und Nähe der Klausur
function uebenListe(only, max = 5) {
  const out = [];
  const heute = iso(new Date());
  for (const [name, m] of Object.entries(state.modules)) {
    if (m.archived || (only && name !== only)) continue;
    const k = klausurOf(name);
    const eile = k ? 1 + 14 / Math.max(1, tageBis(k.date)) : 1;
    for (const t of m.topics) {
      if ((t.stand || "offen") === "fertig") continue;
      if (t.nichtHeute === heute) continue;
      const aufschub = 1 + 0.6 * Math.min(5, t.aufschub || 0);
      const score = (PRIO_W[t.prio || "mittel"] || 2) * (SICHER_W[t.sicher || ""] ?? 2) * eile * aufschub;
      out.push({ name, m, t, score });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}

// Heute üben, zuerst nach Fach gegliedert, darin die Themen. Das Fach mit dem dringendsten Thema ist offen.
function uebenNachFach(only) {
  const alle = uebenListe(only, 1000);
  const gruppen = new Map();
  for (const x of alle) {
    if (!gruppen.has(x.name)) gruppen.set(x.name, { name: x.name, m: x.m, anzahl: 0, eintraege: [], best: x.score });
    const g = gruppen.get(x.name);
    g.anzahl++;
    if (g.eintraege.length < 5) g.eintraege.push(x);
  }
  return [...gruppen.values()].sort((a, b) => b.best - a.best);
}

function uebenBlockHTML(only) {
  const gruppen = uebenNachFach(only);
  if (!gruppen.length) return `<div class="muted">Keine offenen Themen. Lege Themen im Modul an oder füge eine Liste ein.</div>`;
  return gruppen.map((g, gi) => `<details class="fach-fold"${gi === 0 ? " open" : ""}>
    <summary style="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer;list-style:none">
      <span style="width:10px;height:10px;border-radius:50%;background:${g.m.color};flex:none"></span>
      <b class="grow">${esc(g.name)}</b>
      <span class="muted" style="font-size:12px">${g.anzahl} offen</span>
    </summary>
    ${g.eintraege.map((x) => {
      const cur = x.t.sicher || "";
      const btn = (v, label, sich) => `<button class="btn btn-sm${cur === sich ? "" : " ghost"}" data-act="tlearnset" data-m="${enc(x.name)}" data-id="${x.t.id}" data-v="${v}">${label}</button>`;
      return `<div class="listrow" style="flex-direction:column;align-items:flex-start;gap:8px">
      <div><b>${esc(x.t.title)}</b> <span class="muted" style="font-size:12px">${PRIO_TXT[x.t.prio || "mittel"]} · ${SICHER_TXT[cur]}${x.t.aufschub ? ` · ${x.t.aufschub}× verschoben` : ""}</span></div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        ${btn("gut", "Sicher", "sicher")}${btn("geht", "Wackelig", "wackelig")}${btn("noch", "Üben", "ueben")}
        <button class="btn btn-sm ghost" data-act="tspaeter" data-m="${enc(x.name)}" data-id="${x.t.id}">Heute nicht</button>
      </div>
    </div>`;}).join("")}
  </details>`).join("");
}

// Lernblock im Kalender: Antwort setzt das Thema und markiert den Termin
function openLernblockModal(evId) {
  const ev = state.events.find((x) => x.id === evId);
  if (!ev || !ev.topicId) return;
  openModal(`<h3>Gelernt: ${esc(ev.desc.replace(/^Lernblock · /, ""))}</h3>
    <p class="muted" style="margin-top:0">Wie sicher bist du?</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button class="btn" data-act="lbset" data-id="${evId}" data-v="gut">Sicher</button>
      <button class="btn ghost" data-act="lbset" data-id="${evId}" data-v="geht">Wackelig</button>
      <button class="btn ghost" data-act="lbset" data-id="${evId}" data-v="noch">Üben</button>
      <button class="btn ghost" data-act="lbspaeter" data-id="${evId}">Heute nicht</button>
    </div>`);
}
function lernblockSpaeter(evId) {
  const ev = state.events.find((x) => x.id === evId);
  if (!ev) { closeModal(); return; }
  const m = state.modules[ev.name];
  const t = m && topicOf(m, ev.topicId);
  themaSpaeter(t);
  ev.spaeter = iso(new Date());
  closeModal(); commit();
  showToast(SPAETER_TXT);
}
function lernblockSetzen(evId, v) {
  const ev = state.events.find((x) => x.id === evId);
  const m = ev && state.modules[ev.name];
  const t = m && topicOf(m, ev.topicId);
  if (!t) { showToast("Das Thema zu diesem Termin gibt es nicht mehr"); closeModal(); return; }
  if (!themaGelernt(t, v)) return;
  ev.gelernt = true;
  lernEinheit(ev.name);
  closeModal(); commit();
  showToast(`✓ ${GELERNT_TXT[v]} · ${t.title}`);
}

// Notizmaske: angetippte Themen mit einer Antwort abhaken, ohne etwas zu schreiben
// Sicherheit eines Themas setzen. Der Stand (offen/dran/fertig) bleibt, wie er ist.
function setzeSicherheit(t, v) {
  const sicher = { gut: "sicher", geht: "wackelig", noch: "ueben" }[v];
  if (!t || !sicher) return null;
  t.sicher = sicher;
  delete t.nichtHeute; t.aufschub = 0;
  t.zuletzt = iso(new Date());
  return sicher;
}
// Hebt die Sicherheit des oben gewählten Themas hervor (Standard: Üben)
function syncLernRow() {
  const row = document.getElementById("lernRow");
  if (!row) return;
  const m = state.modules[dec(row.dataset.m)];
  const title = (document.querySelector('#modalRoot input[name="topic"]') || {}).value || "";
  const t = m && m.topics.find((x) => x.title === title);
  const cur = t && t.sicher ? t.sicher : "ueben";
  const key = { gut: "sicher", geht: "wackelig", noch: "ueben" };
  row.querySelectorAll("[data-v]").forEach((b) => b.classList.toggle("ghost", key[b.dataset.v] !== cur));
}
// Notizfenster: das oben gewählte Thema bekommt die Sicherheit. Das Fenster bleibt offen.
function notelernen(el) {
  const name = dec(el.dataset.m);
  const m = state.modules[name];
  const title = (document.querySelector('#modalRoot input[name="topic"]') || {}).value || "";
  const t = m && m.topics.find((x) => x.title === title);
  if (!t) { showToast("Erst oben ein Thema wählen"); return; }
  const sicher = setzeSicherheit(t, el.dataset.v);
  if (!sicher) return;
  lernEinheit(name);
  const heute = iso(new Date());
  const text = `Sicherheit: ${SICHER_TXT[sicher]} – ${t.title}`;
  // Pro Thema und Tag nur ein Protokoll-Eintrag, der beim nächsten Tippen aktualisiert wird
  const eintrag = m.notes.find((x) => x.date === heute && x.topicId === t.id && String(x.done || "").startsWith("Sicherheit:"));
  if (eintrag) eintrag.done = text;
  else m.notes.push({ id: uid(), date: heute, done: text, todo: "", created: Date.now(), topicId: t.id });
  commit();
  syncLernRow();
  showToast(`✓ ${t.title} · ${SICHER_TXT[sicher]}`);
}

// Heute geplante Lernblöcke im Coach, mit Gelernt-Knopf
function heuteLernblockHTML(only) {
  const heute = iso(new Date());
  const evs = state.events
    .filter((e) => e.room === "Lernblock" && e.date === heute && e.spaeter !== heute && (!only || e.name === only))
    .sort((a, b) => a.start - b.start);
  if (!evs.length) return "";
  return `<div class="sec-title" style="margin-top:10px">Heute geplant</div>` + evs.map((e) => `<div class="listrow" style="align-items:center;gap:8px">
    <div class="grow"><b>${esc(String(e.desc || "").replace(/^Lernblock · /, ""))}</b><div class="muted" style="font-size:12px">${esc(e.name)} · ${fmtMin(e.start)}–${fmtMin(e.end)}${e.gelernt ? " · gelernt ✓" : ""}</div></div>
    ${e.topicId && !e.gelernt ? `<button class="btn btn-sm" data-act="lbgelernt" data-id="${e.id}">Gelernt</button>` : ""}
  </div>`).join("");
}

// Oben im Coach: die eine Frage „Was mache ich heute?“
function heuteFrage(only) {
  const heute = iso(new Date());
  const block = state.events
    .filter((e) => e.room === "Lernblock" && e.date === heute && !e.gelernt && e.spaeter !== heute && (!only || e.name === only))
    .sort((a, b) => a.start - b.start)[0];
  const kopf = `<div class="muted" style="font-size:12px">Was mache ich heute?</div>`;
  if (block) {
    return `<div class="heute-frage">${kopf}<b>${esc(String(block.desc || "").replace(/^Lernblock · /, ""))}</b> <span class="muted">· ${esc(block.name)} · ${fmtMin(block.start)}</span></div>`;
  }
  const top = uebenListe(only, 1)[0];
  if (top) return `<div class="heute-frage">${kopf}<b>${esc(top.t.title)}</b> <span class="muted">· ${esc(top.name)}</span></div>`;
  return `<div class="heute-frage">${kopf}<span class="muted">Heute nichts Dringendes.</span></div>`;
}
