// Lerncoach und NotebookLM-Verknüpfung. Rein lokal: alles wird aus den vorhandenen Daten berechnet,
// ohne externe KI und ohne API-Schlüssel.

const LC_TAG = 86400000;
const WDH_TAGE = [3, 7, 21];
// Aufgeklappt-Zustand der Auffrischungsliste, damit sie nach dem Neuaufbau offen bleibt
let coachWdhOpen = false;
document.addEventListener("toggle", (e) => {
  if (e.target && e.target.id === "coachWdh") coachWdhOpen = e.target.open;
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
// Fällig ab der nächsten Stufe, nicht nur am exakten Tag: Wer an Tag 3 nicht in die App
// schaut, bekommt die Notiz an Tag 4 nachgeholt statt sie zu verlieren.
function wiederholungen() {
  const today = iso(new Date());
  const out = [];
  for (const [name, m] of Object.entries(state.modules)) {
    for (const n of m.notes) {
      if (!n.done && !(n.unklar || "").trim() && !noteUnklar(n).length) continue;
      const base = wdhBasis(n);
      if (!base) continue;
      const count = (n.wiederholt || []).length;
      if (count >= WDH_TAGE.length) continue;
      const stufe = WDH_TAGE[count];
      const tage = Math.round((parseIso(today) - parseIso(base)) / LC_TAG);
      if (tage >= stufe) out.push({ name, m, n, tage, stufe, ueber: tage - stufe });
    }
  }
  return out.sort((a, b) => b.ueber - a.ueber);
}

// Offene Wissenslücken über alle Module – jede Zeile einzeln, nicht die ganze Notiz
function unklarListe() {
  const out = [];
  for (const [name, m] of Object.entries(state.modules)) {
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

function wdhMarkieren(name, id) {
  const n = state.modules[name] && state.modules[name].notes.find((x) => x.id === id);
  if (!n) return;
  n.wiederholt = [...(n.wiederholt || []), iso(new Date())];
  commit();
  showToast("✓ Als wiederholt markiert");
}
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

// Lern-Prompt für NotebookLM aus den Daten dieses Moduls
function lernPromptText(name) {
  const m = state.modules[name];
  const k = klausurOf(name);
  const erledigt = m.topics.filter((t) => topicComplete(m, t)).map((t) => t.title);
  const offen = m.topics.filter((t) => !topicComplete(m, t)).map((t) => t.title);
  const unklar = m.notes.flatMap((n) => noteUnklar(n).filter((p) => !p.done && p.text.trim()).map((p) => p.text.trim())).slice(-10);
  const datum = k ? `${fmtD(parseIso(k.date))} (in ${tageBis(k.date)} Tagen)` : "(Termin noch nicht eingetragen)";
  return `Ich bereite mich auf die Klausur in ${name} am ${datum} vor. Bereits erledigte Themen: ${lcListe(erledigt)}. Noch offene Themen: ${lcListe(offen)}. Meine letzten Notizen zu Unklarheiten & klausurrelevanten Punkten: ${lcListe(unklar)}. Bitte erkläre mir basierend auf meinen hochgeladenen Skripten zuerst meine offenen Unklarheiten verständlich und erstelle mir danach einen kompakten Lernplan für heute sowie 5 Prüfungsfragen zu den noch offenen Themen.`;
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
    if (slot) out.push({ ...slot, topic: t.title });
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

// Dashboard-Karte „Lerncoach“
function lerncoachHTML() {
  if (!Object.keys(state.modules).length) return "";
  const scores = lernScores();
  const focus = scores[0] || null;
  const luecken = freieLuecken();
  const wdh = wiederholungen();
  const unklar = unklarListe();
  const fokusName = focus ? focus.name : "";

  const fokusBlock = focus
    ? `<div class="coach-focus" style="border-left:6px solid ${focus.m.color}">
        <span class="muted">Klausur in ${focus.tage} ${focus.tage === 1 ? "Tag" : "Tagen"} · ${focus.offen} offene ${focus.offen === 1 ? "Thema" : "Themen"}</span>
        <b style="font-size:1.15rem">${esc(focus.name)}</b>
        <span>Empfehlung: ${focus.proTag} ${focus.proTag === 1 ? "Thema" : "Themen"} pro Tag bis zur Prüfung</span>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px"><button class="btn" data-act="nbprompt" data-m="${enc(focus.name)}">Lern-Prompt kopieren</button><button class="btn ghost" data-act="lernplan" data-m="${enc(focus.name)}">Lernplan anlegen</button></div>
      </div>`
    : `<div class="muted">Lege eine Klausur an (To-Do, Art „Klausur“, mit Modul). Dann zeige ich hier das dringendste Modul.</div>`;

  const lueckenBlock = luecken.length
    ? luecken.map((l) => `<div class="listrow">Freie Lernzeit von ${fmtMin(l.von)} bis ${fmtMin(l.bis)}${fokusName ? ` – ideal für ${esc(fokusName)}` : ""}</div>`).join("")
    : `<div class="muted">Heute keine Lücke von 45 Minuten mehr.</div>`;

  const wdhBlock = wdh.length
    ? wdh.slice(0, 8).map((x) => `<div class="listrow" style="flex-direction:column;align-items:flex-start;gap:6px">
        <div><b>Zeit zur Auffrischung: ${esc(notizTitel(x.name, x.m, x.n))}</b> <span class="muted">${x.ueber ? `überfällig seit ${x.ueber} ${x.ueber === 1 ? "Tag" : "Tagen"}` : "heute fällig"}</span></div>
        <div class="muted" style="font-size:13px">${esc((x.n.done || x.n.unklar || "").slice(0, 120))}</div>
        <button class="btn ghost btn-sm" data-act="wdhmark" data-m="${enc(x.name)}" data-id="${x.n.id}">Als wiederholt markieren</button>
      </div>`).join("") + (wdh.length > 8 ? `<div class="muted">… und ${wdh.length - 8} weitere</div>` : "")
    : `<div class="muted">Heute steht nichts zur Auffrischung an.</div>`;

  const wdhFold = `<details class="coach-fold" id="coachWdh" ${coachWdhOpen ? "open" : ""}>
    <summary>Zur Auffrischung${wdh.length ? ` <span class="fold-n">${wdh.length}</span>` : ""}</summary>
    ${wdhBlock}
  </details>`;

  const unklarBlock = unklar.length
    ? unklar.slice(0, 12).map((x) => `<div class="listrow" style="align-items:center;gap:8px">
        <div class="grow"><b>${esc(x.p.text.trim())}</b><div class="muted" style="font-size:12px">${esc(notizTitel(x.name, x.m, x.n))}</div></div>
        <button class="btn ghost btn-sm" data-act="lcopen" data-m="${enc(x.name)}">Öffnen</button>
        <button class="btn btn-sm" data-act="unklarok" data-m="${enc(x.name)}" data-id="${x.n.id}" data-p="${esc(x.p.id)}">Abhaken</button>
      </div>`).join("") + (unklar.length > 12 ? `<div class="muted">… und ${unklar.length - 12} weitere</div>` : "")
    : `<div class="muted">Keine offenen Wissenslücken. Trag im Notizfenster unter „Unklar“ ein, was du vertiefen willst.</div>`;

  return `<div class="card lerncoach">
    <h3 style="margin:0">Lerncoach</h3>
    <div class="sec-title" style="margin-top:12px">Fokus heute</div>
    ${fokusBlock}
    <div class="sec-title" style="margin-top:14px">Freie Lernzeit heute</div>
    ${lueckenBlock}
    ${wdhFold}
    <div class="sec-title" style="margin-top:14px">Offene Wissenslücken</div>
    ${unklarBlock}
  </div>`;
}
