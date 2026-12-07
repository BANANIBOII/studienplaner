// Klicks, Eingaben und Formulare, Backup
// Teil von app.js (aufgeteilt). Reihenfolge der Dateien in index.html beachten.
// ---------- Klicks, Eingaben, Formulare ----------
// Erneutes Tippen auf den aktiven Reiter (jeder Reiter hat seine eigene Abfolge)
function activeTabTap(key) {
  if (key === "dashboard") return dashNextCard();
  if (key === "stundenplan") return planActiveTap();
  if (key === "kalender") return calActiveTap();
  if (key === "einstellungen") { ui.setPage = null; ui.nfOnly = null; ui.setQuery = ""; render(); window.scrollTo(0, 0); return; }
  window.scrollTo(0, 0);
}
// Dashboard: zur nächsten Karte springen, nach der letzten wieder ganz nach oben
function dashNextCard() {
  const y = window.scrollY + 70;
  const cards = [...document.querySelectorAll(".card")].filter((c) => c.offsetParent && !(c.parentElement && c.parentElement.closest(".card")));
  const next = cards.find((c) => c.getBoundingClientRect().top + window.scrollY > y + 8);
  if (next) window.scrollTo({ top: next.getBoundingClientRect().top + window.scrollY - 64, behavior: "smooth" });
  else window.scrollTo({ top: 0, behavior: "smooth" });
}
// Stundenplan: aktuelle Woche → heute → Wochenansicht
function planActiveTap() {
  const todayK = iso(new Date());
  if (ui.view === "day") {
    if (ui.dayDate !== todayK) { ui.dayDate = todayK; ui.anim = "zoom"; render(); }
    else toWeekView();
    return;
  }
  if (ui.weekOffset) { ui.weekOffset = 0; ui.anim = "zoom"; render(); return; }
  ui.view = "day"; ui.dayDate = todayK; ui.anim = "zoom"; render();
}
// Kalender: heutiger Tag → Filter und Suche zurücksetzen → nach oben
function calActiveTap() {
  const now = new Date();
  const todayK = iso(now);
  const curMonth = ui.month && ui.month.getFullYear() === now.getFullYear() && ui.month.getMonth() === now.getMonth();
  if (!curMonth || ui.selDate !== todayK) { ui.month = new Date(now.getFullYear(), now.getMonth(), 1); ui.selDate = todayK; render(); return; }
  if (ui.calSearch || ui.calFrom || ui.calTo || ui.calType || ui.calMod || ui.calFilterOpen) {
    ui.calSearch = ""; ui.calFrom = ""; ui.calTo = ""; ui.calType = ""; ui.calMod = ""; ui.calFilterOpen = false; render(); return;
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("click", async (e) => {
  if (longFired) { longFired = false; e.preventDefault(); e.stopPropagation(); return; }
  if (tabPressFired) { tabPressFired = false; e.preventDefault(); e.stopPropagation(); return; }
  // Dashboard: Tippen auf eine leere Stelle im Tages-Stundenplan schließt das Notizfeld
  if (ui.tab === "dashboard" && e.target.closest(".excerpt .grid") && !e.target.closest(".ev")) {
    ui.noteFor = null;
    ui.editNote = null;
    ui.dashNoteDismissed = true;
    render();
    return;
  }
  const tabBtn = e.target.closest("[data-tab]");
  if (tabBtn) {
    const key = tabBtn.dataset.tab;
    if (key === ui.tab) { activeTabTap(key); return; }
    ui.tab = key;
    ui.modOpen = null;
    ui.topicOpen = null;
    // Zurück-Taste: springt vom Reiter aus zurück zum Startbildschirm
    render();
    window.scrollTo(0, 0);
    return;
  }
  const el = e.target.closest("[data-act]");
  // Bearbeiten nur per Doppeltippen: To-Dos, Abgaben, Klausuren (✎-Button bleibt direkt)
  const editRow = e.target.closest(".listrow[data-drag]");
  const editId = el && el.dataset.act === "tedit" && !el.classList.contains("btn") ? el.dataset.id
    : (editRow && !e.target.closest("button, input, select, textarea, label") ? editRow.dataset.drag : null);
  if (editId && e.target.closest("#modalRoot")) { hapt(8); openTodoModal(editId); return; }  // im Tagesfenster: ein Tipp
  // Stundenplan: ein kurzer Tipp öffnet die Aktionen (bearbeiten, abhaken, löschen)
  if (editId && (ui.tab === "stundenplan" || ui.tab === "dashboard")) { hapt(8); openTodoActions(editId); return; }
  if (editId) {
    const now = Date.now();
    const dbl = lastEditTap.id === editId && now - lastEditTap.t < 450;
    lastEditTap = dbl ? { id: null, t: 0 } : { id: editId, t: now };
    if (dbl) { hapt(10); openTodoModal(editId); }
    return;
  }
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  const m = el.dataset.m ? dec(el.dataset.m) : null;

  switch (act) {
    case "mbg": if (e.target.classList.contains("modal")) closeModal(); break;
    case "confyes": { const r = modalResolve; modalResolve = null; closeModal(); if (r) r(true); break; }
    case "confno": closeModal(); break;
    case "mclose": closeModal(); break;
    case "undo": undo(); break;
    case "profile": openProfileSheet(); break;
    case "profgo": {
      const v = el.dataset.v;
      closeModal();
      if (v === "einstellungen") { ui.tab = "einstellungen"; ui.setPage = null; ui.nfOnly = null; render(); window.scrollTo(0, 0); }
      else if (v === "layout") { ui.layEdit = !ui.layEdit; render(); }
      else if (v === "navside") toggleNavSide();
      else if (v === "undo") undo();
      else if (v === "redo") redo();
      else if (v === "logout") { if (await appConfirm("Wirklich abmelden? Deine Daten bleiben in der Cloud und sind nach dem Anmelden wieder da.", "Abmelden")) cloudSignOut(); }
      break;
    }
    case "rueckblick": openRueckblick(); break;
    case "rueckrange": ui.rueckRange = el.dataset.v; openRueckblick(); break;
    case "calsfreset": ui.calFrom = ui.calTo = ui.calType = ui.calMod = ui.calSearch = ""; render(); break;
    case "redo": redo(); break;

    case "modetoggle": { const m = currentMode(); state.settings.themeMode = ""; state.settings.dark = m !== "dark"; commit(); break; }
    case "themeset": {
      const v = el.dataset.v;
      state.settings.themeMode = v === "system" ? "system" : "";
      if (v !== "system") state.settings.dark = v === "dark";
      commit(); break;
    }
    case "startset": state.settings.startTab = el.dataset.v; commit(); break;

    // Stundenplan
    case "wk": {
      const v = Number(el.dataset.v);
      if (v === 0) {
        if (ui.weekOffset !== 0) { ui.weekOffset = 0; render(); }          // erst aktuelle Woche
        else { ui.view = "day"; ui.dayDate = iso(new Date()); render(); }  // dann heutiger Tag
      } else navigate(v);
      break;
    }
    case "heutewoche": toWeekView(); break; // Tagesansicht → Woche des gewählten Tages
    case "dayopen": ui.view = "day"; ui.dayDate = el.dataset.d; ui.anim = "zoom"; render(); break;
    case "toweek": toWeekView(); break;
    case "dprev": navigate(-1); break;
    case "dnext": navigate(1); break;
    case "planmenu": openPlanMenu(); break;
    case "mensafilter": ui.mensaNoMeat = !ui.mensaNoMeat; render(); break;
    case "planedit": clearModalQuiet(); ui.planEdit = true; render(); break;
    case "planeditdone": ui.planEdit = false; render(); break;
    case "evdrop": {
      const ev = state.events.find((x) => x.id === id);
      if (!ev) break;
      const start = Number(el.dataset.min), dur = ev.end - ev.start, date = el.dataset.d;
      if (el.dataset.mode === "copy") state.events.push({ ...ev, id: uid(), date, start, end: start + dur });
      else if (el.dataset.mode === "series") {
        // Alle späteren Termine um dieselbe Anzahl Tage verschieben und auf die neue Uhrzeit setzen
        const shift = Math.round((parseIso(date) - parseIso(ev.date)) / 86400000);
        seriesOf(ev).forEach((x) => { x.date = iso(addDays(parseIso(x.date), shift)); x.start = start; x.end = start + dur; });
        Object.assign(ev, { date, start, end: start + dur });
      } else Object.assign(ev, { date, start, end: start + dur });
      ui.selDate = date;
      clearModalQuiet();
      commit(); break;
    }
    case "markadd":
      state.settings.planMarks = [...(state.settings.planMarks || []), { id: uid(), time: "12:00", end: "", label: "" }];
      commit(); openPlanMenu(); break;
    case "markdel":
      state.settings.planMarks = (state.settings.planMarks || []).filter((mk) => mk.id !== el.dataset.id);
      commit(); openPlanMenu(); break;
    case "planreset":
      // Nur Hintergrund und Linie zurücksetzen; die Kategorie-Farben gelten überall und bleiben
      state.settings.plan = { ...state.settings.plan, grid: "", now: "" };
      commit(); openPlanMenu(); break;
    case "note": {
      const ev = state.events.find((x) => x.id === id);
      if (!ev) break;
      hapt(8);
      // Kurz tippen = Notiz (Stundenplan und Dashboard). Gedrückt halten = Infos.
      openNoteModal(ev.name, ev.date);
      break;
    }
    case "evnote": {
      const ev = state.events.find((x) => x.id === id);
      if (!ev) break;
      openNoteModal(ev.name, ev.date);
      break;
    }
    case "evopen": openEventEdit(id); break;
    case "evcancel": openCancelRange(id); break;
    case "npclose":
      closeModal();
      ui.noteFor = null;
      ui.editNote = null;
      ui.dashNoteDismissed = true;
      render();
      break;
    case "dashmenu": openDashMenu(); break;
    case "dashreset":
      state.settings.dash = { zoomY: 1, grid: "", now: "" };
      commit(); openDashMenu(); break;
    case "npedit": ui.editNote = id; render(); break;
    case "npcancel": ui.editNote = null; render(); break;
    case "npdelete": {
      const mod = state.modules[m];
      if (!mod) break;
      if (!(await appConfirm("Diesen Eintrag wirklich löschen?"))) break;
      mod.notes = mod.notes.filter((x) => x.id !== id);
      if (ui.editNote === id) ui.editNote = null;
      commit(); break;
    }
    case "ncheck": {
      const n = state.modules[m] && state.modules[m].notes.find((x) => x.id === id);
      if (n) { n.checked = !n.checked; if (n.checked) n.checkedAt = iso(new Date()); else delete n.checkedAt; commit(); }
      break;
    }
    case "evcolor": {
      const form = el.closest("form");
      form.elements.color.value = el.dataset.c;
      form.querySelectorAll(".sw").forEach((s) => s.classList.toggle("on", s === el));
      break;
    }
    case "evdelmenu": openDeleteChoice(id); break;
    case "evdelall": {
      const ev = state.events.find((x) => x.id === id);
      if (!ev) break;
      const all = state.events.filter((x) => x.name === ev.name);
      if (!(await appConfirm(`${all.length} Termine von „${ev.name}“ in den Papierkorb verschieben?`))) break;
      all.forEach((x) => trashAdd("event", x));
      state.events = state.events.filter((x) => x.name !== ev.name);
      closeModal(); commit(); break;
    }
    case "evdel": {
      if (!(await appConfirm("Diesen Termin in den Papierkorb verschieben?"))) break;
      const ev = state.events.find((x) => x.id === id);
      if (ev) trashAdd("event", ev);
      state.events = state.events.filter((x) => x.id !== id);
      showUndo("Termin gelöscht");
      closeModal(); commit(); break;
    }

    case "evdelfuture": {
      const ev = state.events.find((x) => x.id === id);
      if (!ev) break;
      const isLater = (x) => x.name === ev.name && x.date >= ev.date;
      const count = state.events.filter(isLater).length;
      if (!(await appConfirm(`${count} Termine von „${ev.name}“ ab ${fmtD(parseIso(ev.date))} in den Papierkorb verschieben?`))) break;
      state.events.filter(isLater).forEach((x) => trashAdd("event", x));
      state.events = state.events.filter((x) => !isLater(x));
      closeModal(); commit(); break;
    }

    // Kalender
    case "mon": calGo(Number(el.dataset.v)); break;
    case "calfold": {
      const c = calSet();
      const old = document.querySelector(".month");
      const h0 = old ? old.getBoundingClientRect().height : 0;
      state.settings.cal = { ...c, fold: !c.fold };
      ui.anim = "fold";
      commit();
      // Höhe sanft von alt nach neu übergehen lassen, statt zu springen
      const el = document.querySelector(".month");
      const h1 = el ? el.getBoundingClientRect().height : 0;
      if (el && h0 && Math.abs(h1 - h0) > 4 && el.animate) {
        el.animate([{ height: h0 + "px", overflow: "hidden" }, { height: h1 + "px", overflow: "hidden" }],
          { duration: 460, easing: "cubic-bezier(.32,.72,0,1)" });
      }
      break;
    }
    case "calweek": calGo(Number(el.dataset.v)); break;
    case "calToday":
      ui.month = new Date();
      ui.selDate = iso(new Date());
      render(); break;
    case "calfilter": ui.calFilter = el.dataset.v; render(); break;
    case "modkind": ui.modKind = el.dataset.v; render(); break;
    case "navside": toggleNavSide(); break;
    case "navset": state.settings.navSide = el.dataset.v; commit(); break;
    case "calmenu": openCalMenu(); break;
    case "checkset": state.settings.checkSide = el.dataset.v; commit(); break;
    case "laytoggle": ui.layEdit = !ui.layEdit; render(); break;
    case "mensareload": loadMensa(true); break;
    case "kichat": kiChatOpen(); break;
    case "kichatopt": kiChatSend(el.dataset.text); break;
    case "kichatanlegen": await kiChatAnlegen(el.dataset.id); break;
    case "kichatclear": await kiChatClear(); break;
    case "kichatolder": await kiChatOlder(); break;
    case "kichatedit": kiChatEdit(el.dataset.id); break;
    case "kichatkal": kiChatKal(el.dataset.id); break;
    case "kichatretry": await kiChatRetry(el.dataset.id); break;
    case "kichatdrop": await kiChatDrop(el.dataset.id); break;
    case "nbopen": { const u = safeUrl(state.modules[dec(el.dataset.m)]?.notebookUrl); if (u) window.open(u, "_blank", "noopener"); break; }
    case "nbprompt": await lernPromptKopieren(dec(el.dataset.m)); break;
    case "notexport": exportModuleNotes(dec(el.dataset.m)); break;
    case "lernplan": openLernplanModal(dec(el.dataset.m)); break;
    case "themenpaste": openThemenModal(dec(el.dataset.m)); break;
    case "themenprompt": await kopiereText(themenPromptText(dec(el.dataset.m)), "Themen-Prompt kopiert"); break;
    case "lernstandpaste": openLernstandModal(dec(el.dataset.m)); break;
    case "lernstandok": uebernehmeLernstand(dec(el.dataset.m)); break;
    case "tlearn": openLernModal(dec(el.dataset.m), id); break;
    case "lbgelernt": openLernblockModal(id); break;
    case "lbset": lernblockSetzen(id, el.dataset.v); break;
    case "lernpick": lernpick(el); break;
    case "tlearnset": setzeGelernt(dec(el.dataset.m), id, el.dataset.v); break;
    case "tspaeter": setzeSpaeter(dec(el.dataset.m), id); break;
    case "lbspaeter": lernblockSpaeter(id); break;
    case "weekplan": openWeekPlan(); break;
    case "weekplanapply": applyWeekPlan(); break;
    case "wdhmark": wdhMarkieren(dec(el.dataset.m), el.dataset.id); break;
    case "wdhgood": wdhBewerten(dec(el.dataset.m), el.dataset.id, "good"); break;
    case "wdhagain": wdhBewerten(dec(el.dataset.m), el.dataset.id, "again"); break;
    case "unklarok": unklarErledigen(dec(el.dataset.m), el.dataset.id, el.dataset.p); break;
    case "reviewstart": reviewStart(el.dataset.m ? m : null); break;
    case "reviewshow": reviewShowAnswer(); break;
    case "reviewgood": reviewStep("good"); break;
    case "reviewagain": reviewStep("again"); break;
    case "reviewskip": reviewStep(null); break;
    case "reviewclose": reviewClose(); break;
    case "lueckeplan": planGap(el.dataset.v, el.dataset.e, m); break;
    case "lcopen": ui.tab = "protokolle"; ui.modOpen = dec(el.dataset.m); ui.topicOpen = null; commit(); window.scrollTo(0, 0); break;
    case "dtoday": ui.dayDate = iso(new Date()); ui.anim = null; render(); break;
    case "planview": planToggle(); break;
    case "mensanav": mensaStep(Number(el.dataset.v)); break;
    case "layreset": {
      if (!(await appConfirm("Layout auf diesem Gerät auf die Standardanordnung zurücksetzen?", "Zurücksetzen"))) break;
      pushLayHist("Layout zurückgesetzt");
      state.settings.layouts = {};
      state.settings.dashOrder = [];
      commit(); break;
    }
    case "layorder": openLayOrder(); break;
    case "layordermove": {
      const arr = layOrderDraft || [];
      const i = arr.indexOf(el.dataset.id), j = i + Number(el.dataset.v);
      if (i < 0 || j < 0 || j >= arr.length) break;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      const list = document.getElementById("layOrderList");
      if (list) list.innerHTML = layOrderListHTML();
      break;
    }
    case "layorderapply": {
      if (!layOrderDraft || !layOrderDraft.length) break;
      pushLayHist("Karten sortiert");
      state.settings.dashOrder = [...layOrderDraft];
      layOrderDraft = null;
      closeModal();
      commit(); break;
    }
    case "layorderclose": layOrderDraft = null; closeModal(); break;

    case "calstyle": state.settings.cal = { ...calSet(), style: el.dataset.v }; commit(); openCalMenu(); break;
    case "calreset": state.settings.cal = { ...DEVICE_DEFAULTS.cal }; commit(); openCalMenu(); break;
    case "calshowdone": ui.calShowDone = el.checked; render(); break;
    case "calgo": {
      const d = parseIso(el.dataset.d);
      ui.selDate = el.dataset.d;
      ui.month = new Date(d.getFullYear(), d.getMonth(), 1);
      ui.calSearch = "";
      render(); break;
    }
    case "sel": openDayModal(el.dataset.d); break;
    case "calfiltertoggle": ui.calFilterOpen = !ui.calFilterOpen; render(); break;
    case "daypopopen":
      ui.tab = "stundenplan";
      ui.view = "day";
      ui.dayDate = el.dataset.d;
      ui.anim = null;
      clearModalQuiet();
      render();
      break;
    case "tnew": openTodoModal(null, ui.selDate || iso(new Date())); break;
    case "tnewday": openTodoModal(null, el.dataset.d); break;
    case "exportdata": exportData(); break;
    case "pushon": enablePush(); break;
    case "pushoff": disablePush(); break;
    case "pushtest": pushTest(el.dataset.kind); break;
    case "setopen": ui.setPage = el.dataset.k; ui.nfOnly = null; render(); window.scrollTo(0, 0); break;
    case "headset": state.settings.planHead = el.dataset.v; commit(); break;
    case "zoomstep": {
      const z = el.dataset.v === "reset" ? 1 : (state.settings.zoomY || 1) + Number(el.dataset.v);
      state.settings.zoomY = Math.round(Math.min(2, Math.max(zoomMin("plan"), z)) * 100) / 100;
      commit();
      break;
    }
    case "setback": ui.setPage = null; ui.nfOnly = null; render(); window.scrollTo(0, 0); break;
    case "qkkind": { const f = el.closest("form"); if (f) quickKind(f, el.dataset.v); break; }
    case "qkday": { const f = el.closest("form"); if (f) quickDays(f, el.dataset.v); break; }
    case "looksel": state.settings.look = el.dataset.v; saveDevice(); render(); break;
    case "geminidel": if (await appConfirm("Gemini-Key wirklich entfernen?", "Entfernen")) deleteGeminiKey(); break;
    case "geraetabmelden": await geraetAbmelden(el.dataset.id); break;
    case "geraeteneu": geraeteData = null; geraeteErr = ""; render(); break;
    case "fontsel": state.settings.font = el.dataset.v; saveDevice(); applyFont(); render(); break;
    case "nfvib": state.settings.nfDev = { ...(state.settings.nfDev || {}), vib: el.dataset.v }; saveDevice(); render(); break;
    case "nfopen":
      ui.nfOnly = el.dataset.k;
      if (ui.nfOnly === "log") ui.nfLog = undefined;
      render();
      window.scrollTo(0, 0);
      break;
    case "nfback": ui.nfOnly = null; render(); window.scrollTo(0, 0); break;
    case "tedit": openTodoModal(id); break;
    case "todoedit": openTodoModal(id); break;
    case "todoopen": openTodoActions(id); break;
    case "evinfo": openEventInfo(id); break;
    case "todocal": {
      clearModalQuiet();
      ui.tab = "kalender";
      ui.selDate = el.dataset.d;
      ui.dayPop = el.dataset.d;
      render();
      break;
    }
    case "search": openSearch(); break;
    case "tdelm": {
      if (!(await appConfirm("Eintrag in den Papierkorb verschieben?"))) break;
      const t = state.todos.find((x) => x.id === id);
      if (t) trashAdd("todo", t);
      state.todos = state.todos.filter((x) => x.id !== id);
      showUndo("Aufgabe gelöscht");
      closeModal(); commit(); break;
    }
    case "subadd": {
      const tid = el.dataset.tid;
      const t = state.todos.find((x) => x.id === tid);
      const inp = document.querySelector(`[data-subinput="${tid}"]`);
      const title = inp ? inp.value.trim() : "";
      if (!t || !title) { if (inp) inp.focus(); break; }
      t.subs = [...(t.subs || []), { id: uid(), title, done: false }];
      commit(); refreshSubs(tid);
      const again = document.querySelector(`[data-subinput="${tid}"]`);
      if (again) again.focus();
      break;
    }
    case "subdone": {
      const t = state.todos.find((x) => x.id === el.dataset.tid);
      const s = t && (t.subs || []).find((x) => x.id === el.dataset.sid);
      if (!s) break;
      s.done = el.checked;
      commit(); refreshSubs(t.id); break;
    }
    case "subdel": {
      const t = state.todos.find((x) => x.id === el.dataset.tid);
      if (!t) break;
      t.subs = (t.subs || []).filter((x) => x.id !== el.dataset.sid);
      commit(); refreshSubs(t.id); break;
    }
    case "brkdel": {
      const b = (state.settings.breaks || []).find((x) => x.id === el.dataset.id);
      if (!b) break;
      if (!(await appConfirm(`„${b.name}“ entfernen?`, "Entfernen"))) break;
      state.settings.breaks = state.settings.breaks.filter((x) => x.id !== b.id);
      commit(); break;
    }
    case "tstand":
    case "tsicher":
    case "tprio": {
      const m = state.modules[dec(el.dataset.m)];
      const t = m && topicOf(m, id);
      if (!t) break;
      const [liste, feld, start] = act === "tstand" ? [STAND, "stand", "offen"]
        : act === "tsicher" ? [SICHER, "sicher", ""] : [PRIO, "prio", "mittel"];
      const cur = t[feld] ?? start;
      t[feld] = liste[(liste.indexOf(cur) + 1) % liste.length];
      commit(); break;
    }
    case "tdone": {
      const t = state.todos.find((x) => x.id === id);
      if (!t) break;
      if (!canCheck(t)) { appAlert("Klausuren kannst du erst am Prüfungstag abhaken."); render(); break; }
      // Abgaben werden erst nach einer Bestätigung als erledigt markiert
      if (!t.done && t.type === "abgabe") {
        if (!(await appConfirm(`Abgabe „${t.title}“ als erledigt markieren?`, "Ja, erledigt"))) { render(); break; }
      }
      t.done = !t.done;
      t.doneAt = t.done ? iso(new Date()) : null;
      // Rückmeldung, sobald heute (und alles Überfällige) erledigt ist
      if (t.done) {
        const todayIso = iso(new Date());
        const leftOver = state.todos.some((x) => x.id !== t.id && !x.done && x.date && x.date <= todayIso);
        if (!leftOver) setTimeout(() => showToast("Alles für heute erledigt"), 400);
      }
      ui.popId = id;
      setTimeout(() => { ui.popId = null; }, 900);
      if (el.closest("#modalRoot")) closeModal();   // aus dem Aktionsfenster heraus: schließen
      commit(); break;
    }

    // Protokolle
    case "showhidden": ui.showHidden = !ui.showHidden; render(); break;
    case "showarchive": ui.showArchived = !ui.showArchived; render(); break;
    case "icsexport": exportICS(); break;
    case "reloadapp": location.reload(); break;
    case "standnow": {
      const before = readStands().slice(-1)[0];
      storeStand("Manuell", true);
      const after = readStands().slice(-1)[0];
      showToast(!before || (after && after.t !== before.t) ? "Stand gesichert" : "Unverändert – keine neue Sicherung nötig");
      render();
      break;
    }
    case "swupdate": {
      if (!("serviceWorker" in navigator)) { showToast("Service Worker nicht verfügbar"); break; }
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update()));
        showToast(regs.length ? "Nach Update gesucht" : "Noch kein Service Worker registriert");
      } catch (_) { showToast("Update-Prüfung fehlgeschlagen"); }
      break;
    }
    case "pushcheck": ui.nfLog = undefined; checkPushState(); loadNotifyLog(); showToast("Prüfe Benachrichtigungen …"); break;
    case "briefingnow": {
      if (!notifyCfg().briefing.on) { showToast("Tagesbriefing ist ausgeschaltet"); break; }
      const changed = briefingEnsure();
      if (changed) { saveLocal(); saveDevice(); scheduleCloud(); }
      briefingAt = Date.now();
      render();
      showToast(changed ? "Tagesbriefing vorbereitet" : "Tagesbriefing ist aktuell");
      break;
    }
    case "standrestore": {
      if (!(await appConfirm("Diesen lokalen Stand wiederherstellen? Der jetzige Stand bleibt als Rückgängig-Schritt erhalten.", "Wiederherstellen"))) break;
      restoreLocalStand(Number(el.dataset.t));
      break;
    }
    case "marchive": {
      const name = dec(el.dataset.m);
      const mod = state.modules[name];
      if (!mod) break;
      mod.archived = !mod.archived;
      closeModal();
      commit();
      showToast(mod.archived ? `„${name}“ archiviert` : `„${name}“ aus dem Archiv geholt`);
      break;
    }
    case "mopen": ui.modOpen = m; ui.topicOpen = null; render(); break;
    case "ntopic": {
      const form = document.querySelector('#modalRoot form[data-form="note"]');
      const inp = form && form.querySelector('input[name="topic"]');
      if (inp) { inp.value = dec(el.dataset.t); form.querySelectorAll('[data-act="pickt"]').forEach((b) => b.classList.toggle("on", b.dataset.val === inp.value)); }
      break;
    }
    case "pickt": {
      const form = el.closest("form");
      const hid = form && form.querySelector('input[name="topic"]');
      if (!hid) break;
      hid.value = el.dataset.val;
      form.querySelectorAll('[data-act="pickt"]').forEach((b) => b.classList.toggle("on", b === el));
      // Neues Thema: die vorher angetippte Sicherheit gilt nicht mehr
      const sic = form.querySelector('input[name="sicher"]'); if (sic) sic.value = "";
      const nt = form.querySelector("[data-newtopic]");
      if (nt) { nt.style.display = el.dataset.val === "__new" ? "" : "none"; if (el.dataset.val === "__new") nt.focus(); }
      syncLernRow();
      break;
    }
    case "modgo": ui.tab = "protokolle"; ui.modOpen = state.modules[m] ? m : null; ui.topicOpen = null; render(); window.scrollTo(0, 0); break;
    case "coachgo": ui.tab = "protokolle"; ui.modOpen = null; ui.topicOpen = null; render(); window.scrollTo(0, 0); break;
    case "coachgoalset": state.settings.coachGoal = Math.max(1, Number(el.dataset.v) || 3); commit(); break;
    case "mback": ui.modOpen = null; ui.topicOpen = null; render(); break;
    case "mmenu": openModuleMenu(m); break;
    case "mkind": openKindPicker(m); break;
    case "mexport": exportModuleText(m); break;
    case "mkindset": {
      const mod = state.modules[m];
      if (mod) mod.kind = el.dataset.v;
      clearModalQuiet();
      commit(); break;
    }
    case "kinddel": {
      const id = el.dataset.id;
      const list = kindList();
      const gone = list.find((k) => k.id === id);
      const rest = list.filter((k) => k.id !== id);
      if (!gone || !rest.length) { showToast("Mindestens eine Art muss bleiben"); break; }
      // Name merken, damit alte Module weiter ihre Art zeigen
      state.settings.kinds = rest;
      state.settings.kindGone = { ...(state.settings.kindGone || {}), [id]: gone.label };
      commit(); break;
    }
    case "mcolor": state.modules[ui.modOpen].color = el.dataset.c; commit(); break;
    case "mcolorm": state.modules[m].color = el.dataset.c; commit(); openModuleEdit(m); break;
    case "medit": openModuleEdit(m); break;
    case "cnnew": openCustomEdit(null); break;
    case "cnedit": openCustomEdit(id); break;
    case "cndel": {
      if (!(await appConfirm("Diese Erinnerung löschen?"))) break;
      const list = customList();
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
      closeModal(); commit(); break;
    }
    case "qa": {
      const v = el.dataset.v;
      if (v === "search") { openSearch(); break; }
      if (v === "reminder") { openQuickReminder(); break; }
      const today = iso(new Date());
      const now = new Date();
      if (v === "todo") { openTodoModal(null, today); break; }
      const nm = now.getHours() * 60 + now.getMinutes();
      openEventCreate(today, Math.min(Math.ceil(nm / 30) * 30, END_MIN - 90));
      break;
    }
    case "qaopen": {
      const k = el.dataset.k;
      const key = dec(el.dataset.id);
      closeModal();
      if (k === "mod") { ui.tab = "protokolle"; ui.modOpen = key; ui.topicOpen = null; commit(); window.scrollTo(0, 0); }
      else if (k === "note") { ui.tab = "protokolle"; ui.modOpen = dec(el.dataset.m); ui.topicOpen = null; commit(); window.scrollTo(0, 0); }
      else if (k === "topic") { ui.tab = "protokolle"; ui.modOpen = dec(el.dataset.m); ui.topicOpen = key; commit(); window.scrollTo(0, 0); }
      else if (k === "card") openCardModal(key);
      else if (k === "todo") openTodoModal(key);
      else if (k === "ev") openEventEdit(key);
      else if (k === "set") { ui.tab = "einstellungen"; ui.setPage = key; ui.nfOnly = null; commit(); window.scrollTo(0, 0); }
      break;
    }
    case "planTasks": {
      // Nur umschalten, nicht neu aufbauen: so läuft die Leiste sanft auf und zu
      ui.planTasksOpen = ui.planTasksOpen !== true;
      const wrap = document.querySelector(".plan-top-wrap");
      const btn = document.querySelector(".plan-corner");
      if (wrap && btn) {
        wrap.classList.toggle("open", ui.planTasksOpen);
        btn.classList.toggle("on", ui.planTasksOpen);
        btn.querySelector("span").innerHTML = ui.planTasksOpen ? ICON.up : ICON.down;
      } else render();
      break;
    }
    case "planDense": ui.planDense = !ui.planDense; render(); break;
    case "mlnew": openModLinkEdit(m, null); break;
    case "mledit": openModLinkEdit(m, id); break;
    case "mldel": {
      if (!(await appConfirm("Diesen Link löschen?"))) break;
      const mod = state.modules[m];
      if (mod && mod.links) mod.links = mod.links.filter((x) => x.id !== id);
      closeModal(); commit(); break;
    }
    case "evrnew": openEvReminderEdit(id, null); break;
    case "evredit": openEvReminderEdit(id, el.dataset.rid); break;
    case "evrdel": {
      if (!(await appConfirm("Diese Erinnerung löschen?"))) break;
      const ev = state.events.find((x) => x.id === id);
      if (ev && ev.reminders) ev.reminders = ev.reminders.filter((x) => x.id !== el.dataset.rid);
      closeModal(); commit(); break;
    }
    case "mtrash": {
      if (!(await appConfirm(`Protokoll „${m}“ in den Papierkorb verschieben? Die Termine im Stundenplan bleiben.`))) break;
      const mod = state.modules[m];
      if (mod) trashAdd("module", { color: mod.color, topics: mod.topics, notes: mod.notes }, { name: m });
      delete state.modules[m];
      ui.modOpen = null;
      showUndo("Protokoll gelöscht");
      closeModal(); commit(); break;
    }
    case "topen": ui.topicOpen = id; render(); break;
    case "tback": ui.topicOpen = null; render(); break;
    case "tdoneTopic": {
      const mod = state.modules[m];
      const t = mod && topicOf(mod, id);
      if (t) setThemaErledigt(t, !topicComplete(mod, t));
      commit(); break;
    }
    case "ttitle": await renameTopicFlow(m, id); break;
    case "tdel": {
      if (!(await appConfirm("Thema in den Papierkorb verschieben? Die Einträge bleiben erhalten."))) break;
      const mod = state.modules[m];
      const topic = topicOf(mod, id);
      const noteIds = mod.notes.filter((x) => x.topicId === id).map((x) => x.id);
      if (topic) trashAdd("topic", { topic, noteIds }, { module: m });
      mod.topics = mod.topics.filter((t) => t.id !== id);
      mod.notes.forEach((x) => { if (x.topicId === id) delete x.topicId; });
      ui.topicOpen = null;
      commit(); break;
    }
    case "nnew": openNoteModal(m, iso(new Date()), null, null, true); break;
    case "notenew": openNoteModal(m, el.dataset.day, null, null, true); break;
    case "nnewt": openNoteModal(m, iso(new Date()), null, el.dataset.t); break;
    case "nedit": openNoteModal(m, null, id); break;
    case "unklaradd": {
      const box = document.getElementById("unklarRows");
      if (!box) break;
      box.insertAdjacentHTML("beforeend", unklarRowHTML("", "", false));
      const inp = box.lastElementChild.querySelector('input[type="text"]');
      if (inp) inp.focus();
      break;
    }
    case "unklardel": {
      const row = el.closest("[data-unklar-row]");
      if (row) row.remove();
      break;
    }
    case "notesplit": {
      const src = document.getElementById("splitText");
      const ta = document.getElementById("noteDone");
      const box = document.getElementById("unklarRows");
      if (!src || !ta || !box) break;
      const parts = splitNoteText(src.value);
      if (!parts.done.length && !parts.unklar.length) { showToast("Kein Text zum Aufteilen"); break; }
      const lines = ta.value.split("\n").map((x) => x.trim()).filter(Boolean);
      for (const l of parts.done) if (!lines.includes("• " + l)) lines.push("• " + l);
      ta.value = lines.join("\n");
      growNoteBox(ta);
      // leere Zeilen zuerst weg, dann die neuen Unklar-Punkte anhängen
      [...box.querySelectorAll("[data-unklar-row]")].forEach((r) => {
        if (!r.querySelector('input[type="text"]').value.trim()) r.remove();
      });
      for (const l of parts.unklar) box.insertAdjacentHTML("beforeend", unklarRowHTML("", l, false));
      if (!box.children.length) box.insertAdjacentHTML("beforeend", unklarRowHTML("", "", false));
      src.value = "";
      showToast(`${parts.done.length} Stichpunkte und ${parts.unklar.length} unklar übernommen`);
      break;
    }
    case "ndel": {
      if (!(await appConfirm("Eintrag in den Papierkorb verschieben?"))) break;
      const n = state.modules[m].notes.find((x) => x.id === id);
      if (n) trashAdd("note", n, { module: m });
      state.modules[m].notes = state.modules[m].notes.filter((x) => x.id !== id);
      showUndo("Eintrag gelöscht");
      commit(); break;
    }

    // Papierkorb
    case "trestore": restoreTrash(id); break;
    case "tpurge":
      if (!(await appConfirm("Endgültig löschen? Das kann nicht rückgängig gemacht werden."))) break;
      purgeTrash(id); break;
    case "trashempty":
      if (!(await appConfirm("Papierkorb endgültig leeren?"))) break;
      state.trash = []; commit(); break;

    case "gotoprot": {
      ui.dayPop = null; ui.noteFor = null; ui.editNote = null; ui.noteWindow = false;
      ui.tab = "protokolle";
      ui.modOpen = m;
      ui.topicOpen = null;
      ui.modSearch = "";
      clearModalQuiet();
      render();
      window.scrollTo(0, 0);
      break;
    }

    // Design-Vorschläge
    case "preset": applyPreset(el.dataset.pid); break;
    case "designopen": openDesignModal(); break;
    case "dashnext": ui.dashNext = { stamp: iso(new Date()), date: iso(nextWorkday(new Date())) }; render(); break;
    case "dashtoday": ui.dashNext = null; render(); break;
    case "caltoggle": {
      const id = el.dataset.id;
      const col = { ...(ui.calCollapsed || {}) };
      if (col[id]) delete col[id]; else col[id] = true;
      ui.calCollapsed = col;
      render();
      break;
    }
    case "calgroup": {
      const ty = el.dataset.v;
      const fold = { ...(ui.calFolded || {}) };
      if (fold[ty]) delete fold[ty]; else fold[ty] = true;
      ui.calFolded = fold;
      render();
      break;
    }
    case "dlgo": dlScroll(Number(el.dataset.v) || 1); break;
    case "presetsave": {
      const name = await appPrompt("Name für dieses Design:");
      if (!name || !name.trim()) break;
      state.settings.presets = [...(state.settings.presets || []), {
        id: uid(), name: name.trim(),
        colors: JSON.parse(JSON.stringify(state.settings.colors)),
      }];
      commit(); break;
    }
    case "presetdel": {
      if (!(await appConfirm("Dieses Design löschen?"))) break;
      state.settings.presets = state.settings.presets.filter((p) => p.id !== el.dataset.pid.slice(2));
      commit(); break;
    }

    case "resetall": {
      if (!(await appConfirm("Wirklich ALLE Daten zurücksetzen? Stundenplan, Protokolle, To-Dos, Karten und Papierkorb werden gelöscht."))) break;
      if (!(await appConfirm("Letzte Warnung. Das lässt sich nur mit „Rückgängig“ wieder herstellen. Jetzt zurücksetzen?"))) break;
      // Der Rückgängig-Verlauf bleibt im Arbeitsspeicher (histStack) und wird von commit() gefüllt
      state = defaultState();
      commit(); break;
    }

    // Eigene Karten
    case "cardnew": if (ui.tab === "dashboard") openCardModal(); break;
    case "cardedit": openCardModal(id); break;
    case "carddel": {
      if (!(await appConfirm("Karte in den Papierkorb verschieben?"))) break;
      const c = state.cards.find((x) => x.id === id);
      if (c) trashAdd("card", c);
      state.cards = state.cards.filter((x) => x.id !== id);
      closeModal(); commit(); break;
    }

    // Einstellungen
    case "colorreset": state.settings.colors[currentMode()] = {}; commit(); break;
    case "export": exportBackup(); break;
    case "impgo": applyPendingImport(); break;
    case "expgo": doExport(); break;
    case "syncnow": cloudPull(); break;
    case "logout": cloudSignOut(); break;

    // Konflikte beim Abgleich
    case "conflicts": openConflictModal(); break;
    case "conflictpick": {
      const c = syncConflicts[Number(el.dataset.i)];
      if (!c) break;
      resolveSyncConflict(c, el.dataset.side === "remote" ? "remote" : "local");
      if (document.querySelector("#modalRoot .modal")) closeModal();
      if (syncConflicts.length) openConflictModal();
      break;
    }
    case "conflictdrop": {
      if (!syncConflicts.length) break;
      if (!(await appConfirm(`Alle ${syncConflicts.length} offenen Konflikte verwerfen? Die Fassungen des anderen Geräts gehen dann verloren.`, "Verwerfen"))) break;
      syncConflicts = [];
      showConflictBar();
      if (document.querySelector("#modalRoot .modal")) closeModal();
      render();
      break;
    }
  }
});

// Beschriftung eines Reglers wird beim Ziehen sofort aktualisiert (nicht erst beim Öffnen neu)
function updateRangeLabel(t) {
  const v = t.value;
  let txt = null;
  if (t.dataset.change === "fontscale") txt = `Schriftgröße: ${v} % (nur auf diesem Gerät)`;
  else if (t.hasAttribute("data-dash-zoom") || t.hasAttribute("data-plan-zoom")) txt = `Höhe: ${v} %`;
  else if (t.dataset.calrange === "w") txt = `Breite des Kalenders: ${v} %`;
  else if (t.dataset.calrange === "h") txt = `Höhe der Tage: ${v} %`;
  const lab = t.previousElementSibling;
  if (txt && lab && lab.tagName === "LABEL") lab.textContent = txt;
}

document.addEventListener("input", (e) => {
  if (e.target.type === "range") updateRangeLabel(e.target);
  if (e.target.dataset && e.target.dataset.qsearch) { const r = document.getElementById("qsRes"); if (r) r.innerHTML = searchResultsHTML(e.target.value); return; }
  if (e.target.id === "calSearch") {
    const pos = e.target.selectionStart;
    ui.calSearch = e.target.value;
    render();
    const again = document.getElementById("calSearch");
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
    return;
  }
  if (e.target.id === "modSearch") {
    const pos = e.target.selectionStart;
    ui.modSearch = e.target.value;
    render();
    const again = document.getElementById("modSearch");
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  }
  if (e.target.dataset.change === "catcolor") {
    state.settings.plan[e.target.dataset.key] = e.target.value;
    applyTheme();
    clearTimeout(colorTimer);
    colorTimer = setTimeout(commit, 400);
  }
  if (e.target.dataset.change === "color") {
    const mode = currentMode();
    state.settings.colors[mode] = { ...(state.settings.colors[mode] || {}), [e.target.dataset.key]: e.target.value };
    applyTheme();
    clearTimeout(colorTimer);
    colorTimer = setTimeout(commit, 400);
  }
  // Semesterwechsel: Stichtag ändern zeigt sofort, was davor liegt
  if (e.target.dataset.change === "swab") { ui.swAb = e.target.value; render(); }
});
let colorTimer = null;

document.addEventListener("change", async (e) => {
  const t = e.target;
  // Thema im Notizfenster antippen: Stichpunkt an-/abwählen, Haken setzt das Speichern
  if (t.matches && t.matches("[data-topicpick]")) {
    const ta = document.getElementById("noteDone");
    if (!ta) return;
    const line = "• " + t.value.trim();
    const lines = ta.value.split("\n").map((x) => x.trim()).filter(Boolean);
    const at = lines.indexOf(line);
    const aufklappen = ta.closest("details"); if (aufklappen) aufklappen.open = true;
    if (t.checked && at < 0) lines.push(line);
    if (!t.checked && at >= 0) lines.splice(at, 1);
    ta.value = lines.join("\n");
    growNoteBox(ta);
    return;
  }
  if (t.dataset.change === "kindlabel") {
    const id = t.dataset.id;
    const label = String(t.value || "").trim();
    if (!label) { render(); return; }
    state.settings.kinds = kindList().map((k) => (k.id === id ? { ...k, label } : k));
    commit();
    return;
  }
  if (t.dataset.change === "grade") {
    const mod = state.modules[dec(t.dataset.m)];
    if (!mod) return;
    const key = t.dataset.f === "ects" ? "ects" : "grade";
    const raw = String(t.value || "").replace(",", ".").trim();
    if (raw === "") { delete mod[key]; commit(); return; }
    const val = Number(raw);
    if (!Number.isFinite(val) || (key === "grade" && (val < 1 || val > 5)) || (key === "ects" && (val < 0 || val > 60))) {
      appAlert("Bitte eine gültige " + (key === "grade" ? "Note zwischen 1,0 und 5,0" : "ECTS-Zahl zwischen 0 und 60") + " eingeben.");
      return;
    }
    mod[key] = key === "ects" ? Math.round(val) : Math.round(val * 10) / 10;
    commit();
    return;
  }
  if (t.dataset.change === "gradegoal") {
    const f = ["ects", "scenario"].includes(t.dataset.f) ? t.dataset.f : "avg";
    const raw = String(t.value || "").replace(",", ".").trim();
    const val = Number(raw);
    const ok = raw !== "" && Number.isFinite(val) && val >= 1 && (f === "ects" ? val <= 400 : val <= 5);
    if (!ok) {
      appAlert(f === "ects" ? "Bitte eine ECTS-Zahl zwischen 1 und 400 eingeben." : "Bitte eine Note zwischen 1,0 und 5,0 eingeben.");
      render();
      return;
    }
    state.settings.gradeGoal = { ...gradeGoal(), [f]: f === "ects" ? Math.round(val) : Math.round(val * 10) / 10 };
    saveDevice();
    render();
    return;
  }
  if (t.dataset.cnon) { const c = customList().find((x) => x.id === t.dataset.cnon); if (c) c.on = t.checked; commit(); return; }
  if (t.dataset.evrnon) { const [eid, rid] = t.dataset.evrnon.split("|"); const ev = state.events.find((x) => x.id === eid); const r = ev && (ev.reminders || []).find((x) => x.id === rid); if (r) r.on = t.checked; commit(); return; }
  if (t.name === "topic") {
    const w = document.getElementById("newTopicWrap");
    if (w) w.style.display = t.value === "__new" ? "block" : "none";
    const nt = t.form && t.form.querySelector("[data-newtopic]");
    if (nt) nt.style.display = t.value === "__new" ? "block" : "none";
  }
  if (t.name === "repeat") {
    const w = document.getElementById("untilWrap");
    if (w) w.style.display = t.value === "once" ? "none" : "block";
  }
  if (t.hasAttribute && t.hasAttribute("data-dash-zoom")) {
    state.settings.dash.zoomY = Number(t.value) / 100;
    commit();
    return;
  }
  if (t.dataset.change === "nfsound") {
    state.settings.nfDev = { ...(state.settings.nfDev || {}), sound: t.checked };
    saveDevice();
    return;
  }
  if (t.dataset.change === "fontscale") {
    state.settings.fontScale = Number(t.value);
    saveDevice();
    applyTheme();
    if (typeof fitMensaCard === "function") fitMensaCard();
    return;
  }
  if (t.dataset.change === "icontag") {
    await saveIcon(t.dataset.hash, t.value);
    return;
  }
  if (t.dataset.change === "dynslot") {
    const cur = DAY_SLOTS.map((_, j) => slotSetting(j));
    const i = Number(t.dataset.i);
    cur[i] = t.dataset.f === "dark" ? { ...cur[i], dark: t.value === "dark" } : { ...cur[i], preset: t.value };
    state.settings.daySlots = cur;
    commit();
    return;
  }
  if (t.dataset.change === "dynday") {
    state.settings.dynDay = t.checked;
    commit();
    return;
  }
  if (t.dataset.change === "scrollbars") {
    state.settings.scrollbars = t.checked;
    commit();
    return;
  }
  if (t.dataset.change === "autorange") {
    state.settings.autoRange = t.checked;
    commit();
    return;
  }
  if (t.dataset.dashColor) {
    state.settings.dash[t.dataset.dashColor] = t.value;
    commit();
    return;
  }
  if (t.dataset.calrange) {
    state.settings.cal = { ...calSet(), [t.dataset.calrange === "w" ? "w" : "h"]: Number(t.value) };
    commit();
    return;
  }
  if (t.hasAttribute && t.hasAttribute("data-plan-step")) {
    state.settings.planStep = Number(t.value);
    commit();
    return;
  }
  if (t.dataset.mark) {
    const mk = (state.settings.planMarks || []).find((x) => x.id === t.dataset.id);
    if (mk) mk[t.dataset.mark] = t.value;
    commit();
    return;
  }
  if (t.dataset.change === "planlines") {
    state.settings.planLines = t.checked;
    commit();
    return;
  }
  if (t.dataset.change === "planbounds") {
    state.settings.planBounds = t.checked;
    commit();
    return;
  }
  if (t.hasAttribute && t.hasAttribute("data-plan-zoom")) {
    state.settings.zoomY = Number(t.value) / 100;
    commit();
    return;
  }
  if (t.dataset.planRange) {
    const key = t.dataset.planRange;
    const val = Number(t.value);
    const s = state.settings;
    const start = key === "dayStart" ? val : s.dayStart;
    const end = key === "dayEnd" ? val : s.dayEnd;
    if (end <= start) { appAlert("Das Ende muss nach dem Beginn liegen."); return; }
    s[key] = val;
    commit();
    return;
  }
  if (t.id === "evColorPick") {
    const f = t.closest("form");
    f.elements.color.value = t.value;
    f.querySelectorAll(".sw").forEach((s) => s.classList.remove("on"));
    return;
  }
  if (t.dataset.mcolorpick) {
    const mod = state.modules[dec(t.dataset.m)];
    if (mod) { mod.color = t.value; commit(); }
    return;
  }
  if (t.dataset.plan) {
    state.settings.plan[t.dataset.plan] = t.value;
    commit();
    return;
  }
  const kind = t.dataset.change;
  if (kind === "notify") { notifySet(t); return; }
  if (kind === "dark") { state.settings.dark = t.checked; commit(); }
  if (kind === "weekend") { state.settings.weekend = t.checked; commit(); }
  if (kind === "ics") {
    const file = t.files[0];
    if (!file) return;
    const events = parseICS(await file.text());
    if (!events.length) { appAlert("In dieser Datei wurden keine Termine gefunden."); return; }
    // Protokolle entstehen nicht mehr automatisch beim Import, nur wenn du eine Notiz oder ein Thema anlegst
    state.events = events;
    t.value = "";
    commit();
    appAlert(`${events.length} Termine wurden geladen.`);
  }
  if (kind === "icssync") {
    const file = t.files[0];
    if (!file) return;
    const parsed = parseICSCalendar(await file.text());
    if (!parsed.events.length) { appAlert("In dieser Datei wurden keine Termine gefunden."); return; }
    const r = syncICS(parsed);
    state.settings.icsSync = { at: Date.now(), name: parsed.calName || file.name, ...r };
    t.value = "";
    commit();
    appAlert(`Abgleich: ${r.added} neu · ${r.updated} aktualisiert · ${r.removed} entfernt. Von Hand angelegte Termine bleiben unverändert.`);
  }
  if (kind === "import") {
    const file = t.files[0];
    if (!file) return;
    try {
      pendingImport = readBackup(JSON.parse(await file.text()));
      openImportChoice();
    } catch {
      appAlert("Die Datei konnte nicht gelesen werden.");
    }
  }
});

// Reiterleiste: ohne Wahl links am PC und unten am Handy; der Knopf wechselt dorthin zurück
function toggleNavSide() {
  const wide = window.matchMedia("(min-width: 760px) and (orientation: landscape), (min-width: 1100px)").matches;
  const effective = state.settings.navSide || (wide ? "left" : "bottom");
  state.settings.navSide = effective === "left" ? "bottom" : "left";
  commit();
}

// KI-Knopf in der oberen Leiste und in der Seitenleiste: auf allen Seiten außer Einstellungen, nur wenn angemeldet
function kiFabSync() {
  const top = document.getElementById("kiTop");
  if (top && !top.dataset.ready) { top.innerHTML = ICON.spark; top.dataset.ready = "1"; }
  const hide = ui.tab === "einstellungen" || !session;
  const last = kiLastAnswer();
  const unread = !!last && String(last.id) !== kiReadGet();
  [top, document.getElementById("kiSide")].forEach((b) => {
    if (!b) return;
    b.hidden = hide;
    b.classList.toggle("has-unread", unread);
  });
}

// KI-Chat: Verlauf in der Tabelle ki_chat (nur eigene Zeilen), die Antworten kommen von der Funktion ki-chat
let kiChatMsgs = [];
// Vom Server kommen nur die letzten 15 Nachrichten; ältere werden beim Hochscrollen (oder per
// Knopf) seitenweise nachgeladen. Der ganze Verlauf wäre bei jedem Abgleich zu viel Egress.
const KI_PAGE = 15;
let kiServerMsgs = [];
let kiChatMore = true;        // evtl. gibt es noch ältere Nachrichten auf dem Server
let kiChatMoreBusy = false;
let kiChatLoadedOnce = false;
const kiMsgTime = (m) => String((m && m.erstellt) || "");
const kiSortMsgs = (a, b) => kiMsgTime(a).localeCompare(kiMsgTime(b)) || String(a.id).localeCompare(String(b.id));
const DATUM_OK = /^\d{4}-\d{2}-\d{2}$/;
let kiLastPaint = "";
let kiChatBusy = false;
const KI_ART_LABEL = { todo: "To-Do", abgabe: "Abgabe", klausur: "Klausur", erinnerung: "Erinnerung" };
const KI_REP_LABEL = { einmal: "einmalig", woechentlich: "jede Woche", gerade_kw: "gerade KW", ungerade_kw: "ungerade KW" };
const kiDateLabel = (s) => (s ? parseIso(s).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" }) : "ohne Datum");
function kiChatHTML() {
  return `<h3>KI-Chat</h3>
    <div id="kiChatBox" style="max-height:55vh;overflow:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:10px"></div>
    <form data-form="kichat" class="row" style="gap:8px">
      <textarea name="text" required rows="2" maxlength="500" placeholder="z. B. Was ist heute fällig?" style="flex:1"></textarea>
      <button class="btn" id="kiChatSendBtn">Senden</button>
    </form>
    <div style="text-align:right;margin-top:8px"><button type="button" class="btn ghost btn-sm" data-act="kichatclear">Verlauf löschen</button></div>`;
}
function kiChatPaint(keepScroll) {
  const box = document.getElementById("kiChatBox");
  if (!box) return;
  if (!session) { box.innerHTML = `<div class="muted">Zum Chatten bitte anmelden.</div>`; return; }
  let html = kiChatMsgs.length ? "" : `<div class="muted">Frag z. B. „Was ist heute fällig?“ oder sag „Erinnere mich jeden Montag um 8 Uhr an Wäsche“.</div>`;
  if (kiChatMore && kiServerMsgs.length) html += `<div style="text-align:center;margin-bottom:2px"><button type="button" class="btn ghost btn-sm" data-act="kichatolder"${kiChatMoreBusy ? " disabled" : ""}>Ältere Nachrichten laden</button></div>`;
  const letzte = [...kiChatMsgs].reverse().find((m) => m.rolle !== "user");
  for (const m of kiChatMsgs) {
    const user = m.rolle === "user";
    html += `<div style="align-self:${user ? "flex-end" : "flex-start"};max-width:85%;padding:8px 12px;border-radius:12px;background:${user ? "#2563eb" : "rgba(127,127,127,.15)"};color:${user ? "#fff" : "inherit"};white-space:pre-line;line-height:1.45">${esc(m.text)}${m.unsent ? `<div style="font-size:12px;opacity:.85;margin-top:4px">Nicht gesendet${m.fehler ? ": " + esc(m.fehler) : ""}</div>` : ""}</div>`;
    if (m.unsent) html += `<div class="row" style="justify-content:flex-end;gap:6px"><button type="button" class="btn ghost btn-sm" data-act="kichatretry" data-id="${esc(m.id)}">↻ Erneut senden</button><button type="button" class="btn ghost btn-sm" data-act="kichatdrop" data-id="${esc(m.id)}">Verwerfen</button></div>`;
    if (!user && m === letzte && m.optionen?.length && !kiChatBusy) {
      html += `<div class="row" style="flex-wrap:wrap;gap:6px">${m.optionen.map((o) => `<button type="button" class="btn ghost btn-sm" data-act="kichatopt" data-text="${esc(o)}">${esc(o)}</button>`).join("")}</div>`;
    }
    const v = m.vorschlag;
    if (!user && v && !v.erledigt && ["termin_ausfall", "termin_verschieben", "termin_wiederherstellen", "notiz"].includes(v.typ)) {
      html += kiSonderKarte(m, v);
    } else if (!user && v && !v.erledigt) {
      const wann = [kiDateLabel(v.datum), v.uhrzeit ? "um " + v.uhrzeit + " Uhr" : ""].filter(Boolean).join(" ");
      const aendern = v.typ === "erledigt" || v.typ === "verschieben";
      const rep = !aendern && v.art === "erinnerung" ? " · " + (KI_REP_LABEL[v.wiederholung] || "einmalig") : "";
      const kopf = v.typ === "erledigt" ? "Als erledigt markieren" : v.typ === "verschieben" ? "Verschieben" : KI_ART_LABEL[v.art] || "Aufgabe";
      const titel = aendern ? v.ziel_titel : v.titel;
      const zeile = v.typ === "erledigt" ? "" : (v.typ === "verschieben" && !v.datum && !v.uhrzeit ? "" : wann);
      html += `<div class="card" style="align-self:stretch;padding:10px">
        <div class="muted" style="font-size:12px">${esc(kopf)}</div>
        <b>${esc(titel)}</b>
        <div class="muted" style="font-size:13px">${esc(zeile)}${esc(rep)}</div>
        <div class="row" style="gap:6px;margin-top:6px">${aendern ? "" : `<button type="button" class="btn ghost btn-sm" data-act="kichatedit" data-id="${esc(m.id)}">Bearbeiten</button>`}<button type="button" class="btn btn-sm" data-act="kichatanlegen" data-id="${esc(m.id)}">${aendern ? "Ausführen" : "Anlegen"}</button></div>
      </div>`;
    }
    if (!user && v && v.erledigt && v.ziel_datum) {
      html += `<div><button type="button" class="btn ghost btn-sm" data-act="kichatkal" data-id="${esc(m.id)}">Im Kalender zeigen</button></div>`;
    }
  }
  if (kiChatBusy) html += `<div class="muted">KI denkt nach …</div>`;
  const h0 = box.scrollHeight, t0 = box.scrollTop;
  box.innerHTML = html;
  // Beim Nachladen älterer Nachrichten oben bleiben, statt ans Ende zu springen
  box.scrollTop = keepScroll ? t0 + Math.max(0, box.scrollHeight - h0) : box.scrollHeight;
  const btn = document.getElementById("kiChatSendBtn");
  if (btn) btn.disabled = kiChatBusy;
}
// Angezeigte Liste aus geladenen + nicht gesendeten Nachrichten bauen und zeichnen
function kiChatRefresh(keepScroll) {
  kiChatMsgs = [...kiServerMsgs, ...kiUnsentGet().map((u) => ({ id: u.id, rolle: "user", text: u.text, fehler: u.fehler, unsent: true }))];
  const sig = JSON.stringify(kiChatMsgs);
  if (sig !== kiLastPaint || keepScroll) { kiLastPaint = sig; kiChatPaint(keepScroll); }
  kiFabSync();
}
async function kiChatLoad() {
  if (sb && session) {
    const { data, error } = await sb.from("ki_chat")
      .select("id, rolle, text, optionen, vorschlag, erstellt")
      .eq("user_id", session.user.id)
      .order("erstellt", { ascending: false })
      .order("id", { ascending: false })
      .limit(KI_PAGE);
    if (!error) {
      const newest = (data || []).slice().reverse();
      const known = new Set(newest.map((m) => String(m.id)));
      // Schon nachgeladene ältere Nachrichten behalten, solange sich die Fenster überschneiden.
      // Kommen mehr als 15 neue Nachrichten dazu, beginnt die Liste neu (keine Lücke).
      const overlap = newest.some((m) => kiServerMsgs.some((o) => String(o.id) === String(m.id)));
      const older = kiChatLoadedOnce && overlap ? kiServerMsgs.filter((m) => !known.has(String(m.id))) : [];
      kiServerMsgs = [...older, ...newest].sort(kiSortMsgs);
      if (!kiChatLoadedOnce || !overlap) kiChatMore = newest.length >= KI_PAGE;
      kiChatLoadedOnce = true;
    }
  }
  // Erste Nutzung auf diesem Gerät: vorhandene Antworten gelten als gelesen
  if (!kiReadGet() && kiLastAnswer()) kiMarkRead();
  kiChatRefresh(false);
}
// Ältere Nachrichten seitenweise nachladen: eine Seite statt des ganzen Verlaufs
async function kiChatOlder() {
  if (kiChatMoreBusy || !kiChatMore || !sb || !session) return;
  const oldest = kiServerMsgs[0];
  if (!oldest) return;
  kiChatMoreBusy = true;
  kiChatPaint(true);
  let added = [];
  try {
    const { data, error } = await sb.from("ki_chat")
      .select("id, rolle, text, optionen, vorschlag, erstellt")
      .eq("user_id", session.user.id)
      .lte("erstellt", oldest.erstellt)
      .order("erstellt", { ascending: false })
      .order("id", { ascending: false })
      .limit(KI_PAGE);
    if (!error) {
      const known = new Set(kiServerMsgs.map((m) => String(m.id)));
      added = (data || []).filter((m) => !known.has(String(m.id))).reverse();
      kiChatMore = !!added.length && (data || []).length >= KI_PAGE;
    }
  } finally {
    kiChatMoreBusy = false;
    if (added.length) kiServerMsgs = [...added, ...kiServerMsgs];
    kiChatRefresh(true);
  }
}
function kiChatOpen() {
  openModal(kiChatHTML());
  kiLastPaint = "";
  const box = document.getElementById("kiChatBox");
  // Ganz oben angekommen: ältere Nachrichten nachladen
  if (box) box.addEventListener("scroll", () => { if (box.scrollTop < 48) kiChatOlder(); });
  kiChatPaint();
  kiChatLoad().then(kiMarkRead);
  setTimeout(() => document.querySelector('form[data-form="kichat"] textarea')?.focus(), 50);
}
async function kiChatSend(text) {
  text = String(text || "").trim();
  if (!text || kiChatBusy) return;
  if (!session) { showToast("Zum Chatten bitte anmelden"); return; }
  kiChatBusy = true;
  kiChatMsgs = [...kiChatMsgs, { id: "tmp", rolle: "user", text }];
  kiChatPaint();
  let fehler = "";
  try {
    const r = await fetch(SUPABASE_URL + "/functions/v1/ki-chat", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.access_token, apikey: SUPABASE_ANON_KEY, "content-type": "application/json" },
      body: JSON.stringify({ text, mensa: kiMensaDays() }),
      signal: AbortSignal.timeout(60000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.fehler) {
      fehler = j.fehler === "kein-key" ? "Erst einen Gemini-Key im KI-Assistenten eintragen" : "KI gerade nicht erreichbar";
      showToast(fehler);
    }
  } catch (_) { fehler = "KI gerade nicht erreichbar"; showToast(fehler); }
  kiChatBusy = false;
  // Schlägt das Senden fehl, bleibt die Nachricht als „nicht gesendet“ stehen (auch nach Neustart der App)
  if (fehler) kiUnsentSet([...kiUnsentGet(), { id: "u" + Date.now(), text, fehler }]);
  await kiChatLoad();
}
// Speiseplan der nächsten Tage aus dem Mensa-Cache, damit die KI Fragen zur Mensa beantworten kann
function kiMensaDays() {
  const c = mensaCache();
  const out = [];
  for (let k = 0; k < 3; k++) {
    const day = iso(addDays(new Date(), k));
    const t = c[day];
    if (t && Array.isArray(t.gerichte) && t.gerichte.length && (!t.datum || t.datum === day)) {
      out.push({ datum: day, gerichte: t.gerichte.map((g) => g.name).filter(Boolean) });
    }
  }
  return out;
}
// Termin-Änderung anwenden: Vorlesung in dem Zeitraum ausfallen lassen, optional einen Ersatztermin anlegen
function kiTerminAnwenden(v) {
  const treffer = state.events.filter((e) => e.name === v.modul && !e.cancelled && e.date >= v.von && e.date <= v.bis);
  if (!treffer.length) return false;
  const vorlage = treffer[0];
  state.events.forEach((x) => {
    if (x.name === v.modul && x.date >= v.von && x.date <= v.bis) x.cancelled = true;
  });
  if (v.ersatz_datum) {
    const start = v.ersatz_uhrzeit ? toMin(v.ersatz_uhrzeit) : vorlage.start;
    state.events.push({ ...vorlage, id: uid(), date: v.ersatz_datum, start, end: start + (vorlage.end - vorlage.start), cancelled: false });
  }
  return true;
}
// Ausfall zurücknehmen: ausgefallene Termine im Zeitraum wieder stattfinden lassen
function kiTerminWiederherstellen(v) {
  const treffer = state.events.filter((e) => e.name === v.modul && e.cancelled && e.date >= v.von && e.date <= v.bis);
  if (!treffer.length) return false;
  state.events.forEach((x) => {
    if (x.name === v.modul && x.cancelled && x.date >= v.von && x.date <= v.bis) x.cancelled = false;
  });
  return true;
}
// Vorschlagskarte für Termin-Änderungen und Notizen
function kiSonderKarte(m, v) {
  let kopf, titel, zeile;
  if (v.typ === "notiz") {
    kopf = "Notiz"; titel = v.modul; zeile = `${kiDateLabel(v.datum)} · ${v.text}`;
  } else {
    kopf = v.typ === "termin_verschieben" ? "Vorlesung verschieben" : v.typ === "termin_wiederherstellen" ? "Ausfall zurücknehmen" : "Vorlesung ausfallen lassen";
    titel = v.modul;
    const zeitraum = v.von === v.bis ? kiDateLabel(v.von) : `${kiDateLabel(v.von)} – ${kiDateLabel(v.bis)}`;
    zeile = zeitraum + (v.ersatz_datum && v.typ !== "termin_wiederherstellen" ? ` → Ersatz ${kiDateLabel(v.ersatz_datum)}${v.ersatz_uhrzeit ? " um " + v.ersatz_uhrzeit : ""}` : "");
  }
  return `<div class="card" style="align-self:stretch;padding:10px">
        <div class="muted" style="font-size:12px">${esc(kopf)}</div>
        <b>${esc(titel)}</b>
        <div class="muted" style="font-size:13px">${esc(zeile)}</div>
        <button type="button" class="btn btn-sm" data-act="kichatanlegen" data-id="${esc(m.id)}" style="margin-top:6px">${v.typ === "notiz" ? "Anlegen" : "Ausführen"}</button>
      </div>`;
}
function kiUnsentGet() { try { return JSON.parse(localStorage.getItem("studienplaner-ki-unsent") || "[]"); } catch (_) { return []; } }
function kiUnsentSet(a) { try { localStorage.setItem("studienplaner-ki-unsent", JSON.stringify(a)); } catch (_) {} }
// Gelesen-Stand liegt in den Einstellungen und wird mit dem Konto synchronisiert (gilt auf allen Geräten)
function kiReadGet() { return String(state.settings.kiGelesen || ""); }
function kiLastAnswer() { return [...kiServerMsgs].reverse().find((m) => m.rolle !== "user"); }
function kiMarkRead() {
  const last = kiLastAnswer();
  if (!last || kiReadGet() === String(last.id)) { kiFabSync(); return; }
  state.settings.kiGelesen = String(last.id);
  // Kein Eintrag im Rückgängig-Verlauf, nur speichern und synchronisieren
  lastSnap = snapshot();
  state.updatedAt = Date.now();
  saveLocal();
  scheduleCloud();
  kiFabSync();
}
async function kiChatRetry(id) {
  if (kiChatBusy) { showToast("Bitte kurz warten, die KI antwortet noch"); return; }
  const list = kiUnsentGet();
  const u = list.find((x) => x.id === id);
  if (!u) return;
  kiUnsentSet(list.filter((x) => x.id !== id));
  await kiChatSend(u.text);
}
async function kiChatDrop(id) {
  kiUnsentSet(kiUnsentGet().filter((x) => x.id !== id));
  await kiChatLoad();
}
function kiChatKal(id) {
  const m = kiChatMsgs.find((x) => String(x.id) === String(id));
  const d = m && m.vorschlag && m.vorschlag.ziel_datum;
  if (!d) return;
  clearModalQuiet();
  ui.tab = "kalender";
  ui.selDate = d;
  ui.dayPop = d;
  render();
}
function kiChatEdit(id) {
  const m = kiChatMsgs.find((x) => String(x.id) === String(id));
  const v = m && m.vorschlag;
  if (!v || v.erledigt || v.typ !== "anlegen") return;
  openModal(`<h3>Vorschlag bearbeiten</h3>
    <form data-form="kichatedit" data-id="${esc(m.id)}">
      <label class="muted">Art</label>
      <select name="art">${Object.keys(KI_ART_LABEL).map((k) => `<option value="${k}"${k === v.art ? " selected" : ""}>${KI_ART_LABEL[k]}</option>`).join("")}</select>
      <label class="muted" style="margin-top:8px">Titel</label>
      <input name="titel" required value="${esc(v.titel)}">
      <div class="grid2" style="margin-top:8px">
        <div><label class="muted">Datum</label><input type="date" name="datum" value="${esc(v.datum || "")}"></div>
        <div><label class="muted">Uhrzeit</label><input type="time" name="uhrzeit" value="${esc(v.uhrzeit || "")}"></div>
      </div>
      <div class="grid2" style="margin-top:8px">
        <div><label class="muted">Priorität</label><select name="prioritaet">${["hoch", "mittel", "niedrig"].map((k) => `<option value="${k}"${k === (v.prioritaet || "mittel") ? " selected" : ""}>${k}</option>`).join("")}</select></div>
        <div><label class="muted">Dauer (Min.)</label><input type="number" name="dauer" min="0" max="600" value="${v.dauer > 0 ? v.dauer : ""}" placeholder="Standard"></div>
      </div>
      <label class="muted" style="margin-top:8px">Wiederholung (nur Erinnerungen)</label>
      <select name="wiederholung">${Object.keys(KI_REP_LABEL).map((k) => `<option value="${k}"${k === (v.wiederholung || "einmal") ? " selected" : ""}>${KI_REP_LABEL[k]}</option>`).join("")}</select>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-act="mclose">Abbrechen</button>
        <button class="btn">Speichern</button>
      </div>
    </form>`);
}
// Vor dem Übernehmen prüfen und in Klartext zeigen, was die KI anlegen will.
// So landet kein unvollständiger oder falsch zugeordneter Vorschlag still in den Daten.
function kiProposalProblem(v) {
  if (!v || typeof v !== "object") return "Der Vorschlag ist unvollständig. Bitte neu formulieren.";
  if (v.typ === "notiz") {
    if (!String(v.text || "").trim()) return "Der Text der Notiz fehlt. Bitte über „Bearbeiten“ ergänzen.";
    if (!v.modul || !state.modules[v.modul]) return "Das Modul der Notiz ist unklar. Bitte über „Bearbeiten“ ein vorhandenes Modul wählen.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.datum || "")) return "Das Datum der Notiz fehlt.";
    return "";
  }
  if (["termin_ausfall", "termin_verschieben", "termin_wiederherstellen"].includes(v.typ)) {
    if (!v.modul) return "Welche Vorlesung gemeint ist, ist unklar.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.von || "")) return "Das Datum der Vorlesung fehlt.";
    return "";
  }
  if (v.typ === "erledigt" || v.typ === "verschieben") {
    const t = state.todos.find((x) => x.id === v.ziel_id);
    if (!t) return "Die gemeinte Aufgabe gibt es nicht mehr.";
    if (v.typ === "erledigt" && t.done) return "Diese Aufgabe ist schon erledigt.";
    return "";
  }
  if (!String(v.titel || "").trim()) return "Der Titel fehlt. Bitte über „Bearbeiten“ ergänzen.";
  if (v.datum && !/^\d{4}-\d{2}-\d{2}$/.test(v.datum)) return "Das Datum ist ungültig.";
  return "";
}
function kiProposalText(v) {
  const lines = [];
  if (v.typ === "notiz") lines.push(`Notiz zu „${v.modul}“ am ${fmtD(parseIso(v.datum))}:`, `„${v.text}“`);
  else if (v.typ === "termin_ausfall") lines.push(`Vorlesung „${v.modul}“ am ${fmtD(parseIso(v.von))} als ausgefallen eintragen.`);
  else if (v.typ === "termin_verschieben") lines.push(`Vorlesung „${v.modul}“ vom ${fmtD(parseIso(v.von))} auf ${v.ersatz_datum ? fmtD(parseIso(v.ersatz_datum)) : "einen neuen Termin"} verschieben.`);
  else if (v.typ === "termin_wiederherstellen") lines.push(`Vorlesung „${v.modul}“ am ${fmtD(parseIso(v.von))} wiederherstellen.`);
  else if (v.typ === "erledigt") { const t = state.todos.find((x) => x.id === v.ziel_id); lines.push(`„${t ? t.title : v.ziel_id}“ als erledigt markieren.`); }
  else if (v.typ === "verschieben") { const t = state.todos.find((x) => x.id === v.ziel_id); lines.push(`„${t ? t.title : v.ziel_id}“ auf ${v.datum ? fmtD(parseIso(v.datum)) : "einen neuen Tag"} verschieben.`); }
  else if (v.art === "erinnerung") lines.push(`Erinnerung „${v.titel}“${v.datum ? ` am ${fmtD(parseIso(v.datum))}` : ""} um ${v.uhrzeit || "08:00"}${v.wiederholung && v.wiederholung !== "einmal" ? " (wiederholt)" : ""}.`);
  else lines.push(`Neue ${CAT_LABEL[v.art] || "Aufgabe"}: „${v.titel}“ am ${fmtD(parseIso(v.datum || iso(new Date())))}${v.uhrzeit ? ` um ${v.uhrzeit}` : ""}${v.modul ? ` · ${v.modul}` : ""}.`);
  if (v.modul && !state.modules[v.modul]) lines.push("", `Hinweis: „${v.modul}“ gibt es noch nicht und wird neu angelegt.`);
  if (v.titel && v.datum && state.todos.some((t) => !t.done && t.title.trim().toLowerCase() === String(v.titel).trim().toLowerCase() && t.date === v.datum)) {
    lines.push("", "Hinweis: Eine gleichnamige offene Aufgabe gibt es an diesem Tag schon.");
  }
  return lines.join("\n") + "\n\nÜbernehmen?";
}

async function kiChatAnlegen(id) {
  const m = kiChatMsgs.find((x) => String(x.id) === String(id));
  const v = m && m.vorschlag;
  if (!v || v.erledigt) return;
  const problem = kiProposalProblem(v);
  if (problem) { appAlert(problem); return; }
  if (!(await appConfirm(kiProposalText(v), "Übernehmen"))) return;
  let ziel = {};
  if (["termin_ausfall", "termin_verschieben", "termin_wiederherstellen", "notiz"].includes(v.typ)) {
    if (v.typ === "notiz") {
      ensureModule(v.modul).notes.push({ id: uid(), date: v.datum, done: v.text, todo: "", created: Date.now() });
      ziel = { ziel_datum: v.datum };
    } else {
      const ok = v.typ === "termin_wiederherstellen" ? kiTerminWiederherstellen(v) : kiTerminAnwenden(v);
      if (!ok) { showToast("Diese Vorlesung gibt es in dem Zeitraum nicht"); return; }
      ziel = { ziel_datum: v.ersatz_datum || v.von };
    }
    await sb.from("ki_chat").update({ vorschlag: { ...v, erledigt: true, ...ziel } }).eq("id", m.id);
    commit();
    showToast("✓ Angelegt");
    await kiChatLoad();
    return;
  }
  // Bestehende Aufgabe abhaken oder verschieben
  if (v.typ === "erledigt" || v.typ === "verschieben") {
    const t = state.todos.find((x) => x.id === v.ziel_id);
    if (!t || t.done) { showToast("Die Aufgabe gibt es nicht mehr"); return; }
    if (v.typ === "erledigt") { t.done = true; t.doneAt = iso(new Date()); }
    else { if (v.datum) t.date = v.datum; if (v.uhrzeit) t.time = v.uhrzeit; }
    await sb.from("ki_chat").update({ vorschlag: { ...v, erledigt: true } }).eq("id", m.id);
    commit();
    showToast("✓ Geändert");
    await kiChatLoad();
    return;
  }
  if (v.art === "erinnerung") {
    const rep = v.wiederholung || "einmal";
    const c = { id: uid(), on: true, title: v.titel, body: "", time: v.uhrzeit || "08:00" };
    if (rep === "einmal" && v.datum) c.date = v.datum;
    else {
      if (!v.datum) { showToast("Bitte ein Datum nennen"); return; }
      c.days = [parseIso(v.datum).getDay()];
      if (rep === "gerade_kw") c.kw = "even";
      if (rep === "ungerade_kw") c.kw = "odd";
    }
    customList().push(c);
  } else {
    const tid = uid();
    state.todos.push({ id: tid, title: v.titel, type: v.art === "abgabe" || v.art === "klausur" ? v.art : "todo", module: v.modul || "", priority: v.prioritaet || "mittel", date: v.datum || iso(new Date()), time: v.uhrzeit || "", duration: v.dauer > 0 ? v.dauer : DEFAULT_DURATION, done: false });
    ziel = { ziel_id: tid, ziel_datum: v.datum || iso(new Date()) };
  }
  await sb.from("ki_chat").update({ vorschlag: { ...v, erledigt: true, ...ziel } }).eq("id", m.id);
  commit();
  showToast("✓ Angelegt");
  await kiChatLoad();
}
async function kiChatClear() {
  if (!session) return;
  if (!(await appConfirm("Den ganzen KI-Chat-Verlauf löschen?", "Löschen"))) return;
  await sb.from("ki_chat").delete().eq("user_id", session.user.id);
  kiChatMsgs = [];
  showToast("Verlauf gelöscht");
}

document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.form) return;
  e.preventDefault();
  const data = Object.fromEntries(new FormData(f));
  // Welcher Knopf geklickt wurde, steht nur am Ereignis (z. B. „Vorlesung besucht“)
  if (e.submitter && e.submitter.name) data[e.submitter.name] = e.submitter.value;

  if (f.dataset.form === "kichat") {
    const t = String(data.text || "").trim();
    f.reset();
    await kiChatSend(t);
    return;
  }
  if (f.dataset.form === "kichatedit") {
    const m = kiChatMsgs.find((x) => String(x.id) === String(f.dataset.id));
    const v = m && m.vorschlag;
    const titel = String(data.titel || "").trim();
    if (!v || v.erledigt || !titel || !session) return;
    const neu = { ...v, art: data.art || v.art, titel, datum: data.datum || "", uhrzeit: data.uhrzeit || "", wiederholung: data.wiederholung || "einmal", prioritaet: data.prioritaet || "mittel", dauer: Number(data.dauer) > 0 ? Math.min(600, Math.round(Number(data.dauer))) : 0 };
    await sb.from("ki_chat").update({ vorschlag: neu }).eq("id", m.id);
    kiChatOpen();
    return;
  }
  if (f.dataset.form === "modnotebook") {
    const m = state.modules[dec(f.dataset.m)];
    if (!m) return;
    const raw = String(data.url || "").trim();
    const url = raw ? safeUrl(raw) : "";
    if (raw && !url) { showToast("Bitte einen https-Link eingeben"); return; }
    if (url) m.notebookUrl = url; else delete m.notebookUrl;
    commit();
    return;
  }
  if (f.dataset.form === "themen" || f.dataset.form === "lernstand") { lernFormSubmit(f, data); return; }
  if (f.dataset.form === "lernplan") {
    const name = dec(f.dataset.m);
    const mod = state.modules[name];
    if (!mod) return;
    const len = Math.min(180, Math.max(15, Number(data.len) || 60));
    const time = /^\d{2}:\d{2}$/.test(data.time || "") ? data.time : "17:00";
    const openN = mod.topics.filter((t) => !topicComplete(mod, t)).length;
    const slots = lernplanSlots(name, time, len);
    if (!slots.length) { showToast("Keine freien Lernzeiten gefunden"); return; }
    // Name bleibt der Modulname, damit ein Tipp auf den Block die richtige Notiz öffnet
    for (const s of slots) state.events.push({ id: uid(), name, date: s.date, start: s.start, end: s.end, room: "Lernblock", desc: "Lernblock · " + s.topic, topicId: s.topicId });
    closeModal();
    commit();
    showToast(slots.length < openN
      ? `${slots.length} Lernblöcke angelegt – für ${openN - slots.length} Themen war vor der Klausur kein Platz mehr`
      : `${slots.length} Lernblöcke angelegt`);
    return;
  }
  if (f.dataset.form === "geminikey") {
    const key = (data.key || "").trim();
    if (!key) return;
    if (await saveGeminiKey(key)) {
      showToast("✓ Key gespeichert");
      await refreshKeyStatus();   // holt das Datum vom Server
      render();
    }
    return;
  }

  if (f.dataset.form === "appprompt") {
    const r = modalResolve;
    modalResolve = null;
    closeModal();
    if (r) r(new FormData(f).get("value").trim());
    return;
  }
  switch (f.dataset.form) {
    case "qkrem": {
      const err = f.querySelector(".qkerr");
      const fail = (t) => { if (err) err.textContent = t; };
      const title = (data.title || "").trim();
      if (!title) { fail("Bitte einen Text schreiben."); break; }
      if (data.kind === "once") {
        if (!data.date) { fail("Bitte ein Datum wählen."); break; }
        if (timeAlreadyPast(data.date, data.time)) { fail("Diese Uhrzeit ist heute schon vorbei. Wähle ein späteres Datum oder eine spätere Uhrzeit."); break; }
        pruneExpiredOnce();
        customList().push({ id: uid(), title, body: "", time: data.time, days: [], date: data.date, on: true });
        setTimeout(() => showToast(`Erinnerung gespeichert: ${fmtD(parseIso(data.date))} um ${data.time}`), 300);
      } else {
        const days = [...f.querySelectorAll('input[name="d"]:checked')].map((x) => Number(x.value));
        if (!days.length) { fail("Bitte mindestens einen Tag wählen."); break; }
        customList().push({ id: uid(), title, body: "", time: data.time, days, on: true });
        setTimeout(() => showToast(`Erinnerung gespeichert: ${daysLabel(days)} um ${data.time}`), 300);
      }
      closeModal(); commit(); break;
    }
    case "cnsave": {
      const list = customList();
      const old = f.dataset.id ? list.find((x) => x.id === f.dataset.id) : null;
      const base = { id: old ? old.id : uid(), title: (data.title || "").trim(), body: (data.body || "").trim(), time: data.time, on: old ? old.on : true };
      let item;
      if (data.kind === "once") {
        if (!data.date) { appAlert("Bitte ein Datum wählen."); break; }
        if (timeAlreadyPast(data.date, data.time)) { appAlert("Diese Uhrzeit ist heute schon vorbei. Wähle ein späteres Datum oder eine spätere Uhrzeit."); break; }
        item = { ...base, days: [], date: data.date };
      } else {
        const days = [...f.querySelectorAll('input[name="d"]:checked')].map((x) => Number(x.value));
        if (!days.length) { appAlert("Bitte mindestens einen Tag wählen."); break; }
        item = { ...base, days };
      }
      if (old) { delete old.date; Object.assign(old, item); } else list.push(item);
      pruneExpiredOnce();
      closeModal(); commit(); break;
    }
    case "modlink": {
      const name = dec(f.dataset.m);
      const m = state.modules[name];
      if (!m) break;
      if (!Array.isArray(m.links)) m.links = [];
      const url = (data.url || "").trim();
      if (!/^https?:\/\//i.test(url)) { appAlert("Der Link muss mit https:// beginnen."); break; }
      const old = f.dataset.id ? m.links.find((x) => x.id === f.dataset.id) : null;
      const item = { id: old ? old.id : uid(), title: (data.title || "").trim(), url };
      if (old) Object.assign(old, item); else m.links.push(item);
      closeModal(); commit(); break;
    }
    case "evrsave": {
      const ev = state.events.find((x) => x.id === f.dataset.id);
      if (!ev) break;
      if (!Array.isArray(ev.reminders)) ev.reminders = [];
      const old = f.dataset.rid ? ev.reminders.find((x) => x.id === f.dataset.rid) : null;
      const item = { id: old ? old.id : uid(), before: Math.max(0, Math.min(1440, Math.round(Number(data.before)) || 0)), title: (data.title || "").trim(), body: (data.body || "").trim(), repeat: ["once", "weekly", "even", "odd"].includes(data.repeat) ? data.repeat : "once", on: old ? old.on : true };
      if (old) Object.assign(old, item); else ev.reminders.push(item);
      closeModal(); commit(); break;
    }
    case "layoutform": {
      const p = { c: parseInt(data.c, 10), r: parseInt(data.r, 10), w: parseInt(data.w, 10), h: parseInt(data.h, 10) };
      if ([p.c, p.r, p.w, p.h].some((n) => !Number.isFinite(n))) { await appAlert("Bitte nur ganze Zahlen eingeben."); break; }
      p.w = layClamp(p.w, 1, LAY_COLS);
      p.c = layClamp(p.c, 1, LAY_COLS - p.w + 1);
      p.r = Math.max(1, p.r);
      p.h = Math.max(1, p.h);
      if (layOverlaps(f.dataset.scope, f.dataset.id, p)) { await appAlert("Dort liegt schon eine andere Karte. Bitte andere Werte wählen."); break; }
      closeModal();
      saveScopeLayout(f.dataset.scope, f.dataset.id, p);
      break;
    }
    case "topic": {
      const mod = state.modules[dec(f.dataset.m)];
      mod.topics.push({ id: uid(), title: data.title.trim(), stand: "offen" });
      f.reset(); commit(); break;
    }
    case "note": {
      // Mindestens Text oder Thema: sonst entsteht nur ein leerer Eintrag
      if (!(data.done || "").trim() && !(data.topic || "").trim()) { showToast("Schreib etwas oder wähle ein Thema, bevor du speicherst"); break; }
      const mod = ensureModule(data.module);
      const title = (data.topic || "").trim();
      // Neue Notiz: an demselben Tag gibt es zum selben Thema (oder ohne Thema) schon eine
      if (!data.id) {
        const hitT = title ? mod.topics.find((t) => t.title.toLowerCase() === title.toLowerCase()) : null;
        const dup = title ? (!!hitT && mod.notes.some((x) => x.date === data.date && x.topicId === hitT.id))
          : mod.notes.some((x) => x.date === data.date && !x.topicId);
        if (dup) { showToast("Zu diesem Thema gibt es an dem Tag schon eine Notiz. Tippe sie an, um sie zu ändern."); break; }
      }
      let topicId = "";
      // Beim Ändern einer Notiz: ist der neue Name nur ein Schreibfehler-Abstand zum bisherigen Thema, wird dieses umbenannt
      const editing = data.id ? mod.notes.find((x) => x.id === data.id) : null;
      const curTopic = editing && editing.topicId ? mod.topics.find((t) => t.id === editing.topicId) : null;
      if (title && curTopic && curTopic.title.toLowerCase() !== title.toLowerCase()
        && !mod.topics.some((t) => t.title.toLowerCase() === title.toLowerCase())
        && similarTitle(curTopic.title, title)) {
        curTopic.title = title;
        topicId = curTopic.id;
      } else if (title) {
        const hit = mod.topics.find((t) => t.title.toLowerCase() === title.toLowerCase());
        if (hit) topicId = hit.id;
        else { topicId = uid(); mod.topics.push({ id: topicId, title, stand: "offen" }); }
      }
      // Sicherheit aus dem Knopf: erst jetzt beim Speichern / Ändern übernommen
      if (data.sicher && topicId) setzeSicherheit(mod.topics.find((t) => t.id === topicId), data.sicher);
      // Unklar-Punkte aus dem Formular: geänderter Text gilt wieder als offen,
      // damit ein neuer Gedanke nicht unter einem alten Haken verschwindet.
      const unklarList = [...f.querySelectorAll("[data-unklar-row]")].map((row) => {
        const txt = (row.querySelector('input[type="text"]').value || "").trim();
        if (!txt) return null;
        const changed = txt !== (row.dataset.text || "");
        const box = row.querySelector('input[type="checkbox"]');
        const done = !changed && !!box && box.checked;
        return { id: row.dataset.id || uid(), text: txt, done };
      }).filter(Boolean);
      const unklar = unklarList.filter((p) => !p.done).map((p) => p.text).join("\n");
      // Angetippte Themen gelten als behandelt
      const body = data.quick ? ((data.done || "").trim() || "Vorlesung besucht") : (data.done || "").trim();
      if (data.id) {
        const n = mod.notes.find((x) => x.id === data.id);
        if (n) {
          Object.assign(n, { date: data.date, done: body, todo: "", unklarList, unklar });
          delete n.unklarErledigt;
          if (topicId) n.topicId = topicId; else delete n.topicId;
        }
      } else {
        const entry = { id: uid(), date: data.date, done: body, todo: "", unklarList, unklar, created: Date.now() };
        if (topicId) entry.topicId = topicId;
        mod.notes.push(entry);
        if (f.dataset.draft) { try { localStorage.removeItem(f.dataset.draft); } catch (_) {} }
      }
      closeModal(); commit(); break;
    }
    case "evcreate": {
      const start = toMin(data.start);
      const end = toMin(data.end);
      if (!(end > start)) { appAlert("Das Ende muss nach dem Beginn liegen."); break; }
      const dates = seriesDates(data.date, data.repeat, data.until);
      if (!dates.length) { appAlert("Mit diesen Angaben entsteht kein Termin."); break; }
      const name = data.name.trim();
      dates.forEach((d) => state.events.push({
        id: uid(), name, date: d, start, end, room: (data.room || "").trim(), desc: "",
      }));
      if (data.protokoll) ensureModule(name);
      closeModal(); commit(); break;
    }
    case "cancelrange": {
      const ev = state.events.find((x) => x.id === f.dataset.id);
      if (!ev) break;
      let von = data.von || ev.date;
      let bis = data.bis || von;
      if (bis < von) [von, bis] = [bis, von];
      const cancel = data.mode !== "restore";
      state.events.forEach((x) => {
        if (x.name !== ev.name) return;
        if (x.date < von || x.date > bis) return;
        x.cancelled = cancel;
      });
      if (cancel && DATUM_OK.test(data.ersatz_datum || "")) {
        const start = data.ersatz_uhrzeit ? toMin(data.ersatz_uhrzeit) : ev.start;
        state.events.push({ ...ev, id: uid(), date: data.ersatz_datum, start, end: start + (ev.end - ev.start), cancelled: false });
      }
      closeModal(); commit(); break;
    }
    case "evedit": {
      const ev = state.events.find((x) => x.id === f.dataset.id);
      if (!ev) break;
      const start = toMin(data.start);
      const end = toMin(data.end);
      if (!(end > start)) { appAlert("Das Ende muss nach dem Beginn liegen."); break; }
      const old = ev.name;
      const oldDate = ev.date, oldStart = ev.start, oldEnd = ev.end;
      const nw = (data.name || "").trim() || old;
      if (nw !== old) {
        state.events.forEach((x) => { if (x.name === old) x.name = nw; });
        if (state.modules[old]) {
          if (state.modules[nw]) {
            state.modules[nw].topics = [...state.modules[nw].topics, ...state.modules[old].topics];
            state.modules[nw].notes = [...state.modules[nw].notes, ...state.modules[old].notes];
          } else {
            state.modules[nw] = state.modules[old];
          }
          delete state.modules[old];
        }
      }
      ev.date = data.date;
      ev.start = start;
      ev.end = end;
      ev.room = (data.room || "").trim();
      // Auf Wunsch auch alle späteren Termine derselben Stunde (gleicher Wochentag, gleiche Uhrzeit)
      if (data.scope === "future") {
        const wd = new Date(oldDate + "T12:00:00Z").getUTCDay();
        state.events.forEach((x) => {
          if (x === ev || x.name !== nw || x.start !== oldStart || x.end !== oldEnd || x.date <= oldDate) return;
          if (new Date(x.date + "T12:00:00Z").getUTCDay() !== wd) return;
          x.room = ev.room;
          x.start = start;
          x.end = end;
        });
      }
      // Nur diese Stunde fällt aus (gilt nicht für die anderen Termine der Vorlesung)
      ev.cancelled = !!data.cancelled;
      // Kürzel gilt für alle Termine dieser Vorlesung (wie der Titel)
      const short = (data.short || "").trim();
      const doz = (data.dozent || "").trim();
      state.events.forEach((x) => { if (x.name === nw) { x.short = short; x.dozent = doz; } });
      if (state.modules[nw] || data.protokoll) ensureModule(nw).color = data.color;
      closeModal(); commit(); break;
    }
    case "todo": {
      const entry = {
        title: data.title.trim(),
        type: data.type,
        module: data.module || "",
        priority: data.priority || "mittel",
        date: data.date || "",
        endDate: data.date && data.endDate && data.endDate > data.date ? data.endDate : "",
        time: data.time || "",
        duration: Math.max(15, Number(data.duration) || DEFAULT_DURATION),
      };
      if (data.id) {
        const t = state.todos.find((x) => x.id === data.id);
        if (t) Object.assign(t, entry);
      } else {
        state.todos.push({ id: uid(), done: false, ...entry });
      }
      closeModal(); commit(); break;
    }
    case "break": {
      const name = (data.name || "").trim();
      const from = data.from || "";
      const to = data.to || from;
      if (!name || !from) break;
      if (to < from) { appAlert("Das Ende liegt vor dem Anfang. Bitte prüfe die Daten."); break; }
      state.settings.breaks = [...(state.settings.breaks || []), { id: uid(), name, from, to }]
        .sort((a, b) => a.from.localeCompare(b.from));
      f.reset(); commit(); break;
    }
    case "quicknote": {
      const text = (data.text || "").trim();
      if (!text) break;
      const mod = ensureModule(data.module);
      mod.notes.push({ id: uid(), date: iso(new Date()), done: text, todo: "", created: Date.now() });
      f.reset(); commit(); break;
    }
    case "notepanel": {
      const text = (data.text || "").trim();
      if (!text) break;
      const mod = ensureModule(dec(f.dataset.m));
      let topicId = data.topic && mod.topics.some((t) => t.id === data.topic) ? data.topic : "";
      if (data.topic === "__new") {
        const title = (data.newTopic || "").trim();
        if (title) { topicId = uid(); mod.topics.push({ id: topicId, title, stand: "offen" }); }
      }
      if (data.id) {
        const n = mod.notes.find((x) => x.id === data.id);
        if (n) {
          n.done = text;
          if (topicId) n.topicId = topicId; else delete n.topicId;
        }
        ui.editNote = null;
      } else {
        const entry = { id: uid(), date: f.dataset.date, done: text, todo: "", created: Date.now() };
        if (topicId) entry.topicId = topicId;
        mod.notes.push(entry);
      }
      commit(); break;
    }
    case "kindadd": {
      const label = (data.label || "").trim();
      if (!label) break;
      const list = kindList();
      if (list.some((k) => k.label.toLowerCase() === label.toLowerCase())) { showToast("Diese Art gibt es schon"); break; }
      state.settings.kinds = [...list, { id: "k" + Date.now().toString(36), label }];
      commit(); break;
    }
    case "quicktodo": {
      const title = (data.title || "").trim();
      if (!title) break;
      state.todos.push({ id: uid(), title, type: "todo", priority: "mittel", date: data.date || "", time: "", duration: DEFAULT_DURATION, done: false });
      f.reset(); commit(); break;
    }
    case "card": {
      let url = (data.url || "").trim();
      if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
      const entry = { title: data.title.trim(), url, note: (data.note || "").trim(), color: data.color || "" };
      if (data.id) {
        const c = state.cards.find((x) => x.id === data.id);
        if (c) Object.assign(c, entry);
      } else {
        state.cards.push({ id: uid(), ...entry });
      }
      closeModal(); commit(); break;
    }
    case "semester":
      state.settings.semester = data.semester.trim();
      commit(); break;
    case "semwechsel": {
      const st = data.ab || iso(new Date());
      const stand = semesterStand(st);
      const teile = [];
      if (data.termine) teile.push(`${stand.termine} Termine`);
      if (data.erledigt) teile.push(`${stand.erledigt} erledigte To-Dos`);
      if (data.offen) teile.push(`${stand.offen} offene To-Dos`);
      if (data.archiv && stand.module.length) teile.push(`${stand.module.length} Module archivieren`);
      if (data.papierkorb) teile.push("Papierkorb leeren");
      const neu = String(data.semester || "").trim();
      if (!teile.length && !neu) { showToast("Nichts ausgewählt", 2600); break; }
      const frage = `Semesterwechsel zum ${fmtD(parseIso(st))}${neu ? ` nach „${neu}“` : ""}: ${teile.join(", ") || "nur die Bezeichnung ändern"}.`;
      if (!(await appConfirm(frage, "Durchführen"))) break;
      const alt = applySemesterWechsel({ ab: st, semester: neu, termine: !!data.termine, erledigt: !!data.erledigt, offen: !!data.offen, archiv: !!data.archiv, papierkorb: !!data.papierkorb });
      commit();
      const weg = alt.erledigt + (data.offen ? alt.offen : 0);
      showToast(`Semesterwechsel: ${alt.termine} Termine, ${weg} To-Dos entfernt${alt.module.length ? `, ${alt.module.length} Module archiviert` : ""}`, 5000);
      break;
    }
    case "login":
      await cloudSignIn(data.email.trim(), data.password);
      break;
  }
});

// ---------- Backup: Teile einzeln wählen ----------
// Design-Einstellungen; alle übrigen Einstellungen gehören zu „Einstellungen“
const DESIGN_KEYS = ["dark", "colors", "plan", "zoomY", "dash", "presets"];
let pendingImport = null;
const pickDesign = (s) => Object.fromEntries(DESIGN_KEYS.filter((k) => k in s).map((k) => [k, s[k]]));
const pickRest = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => !DESIGN_KEYS.includes(k)));

// Einen der automatisch gesicherten lokalen Stände zurückholen
function restoreLocalStand(t) {
  const s = readStands().find((x) => x.t === t);
  if (!s) { showToast("Dieser Stand ist nicht mehr vorhanden."); return; }
  let parsed;
  try { parsed = JSON.parse(s.data); } catch (err) {
    console.error("Stand lesen", err);
    appAlert("Dieser Stand ist beschädigt und lässt sich nicht laden.");
    return;
  }
  const cur = snapshot();
  state = normalize(parsed);
  histStack = [...histStack, cur].slice(-HISTORY_MAX);
  futStack = [];
  state.updatedAt = Date.now();
  lastSnap = snapshot();
  saveLocal();
  storeStand("Wiederhergestellt", true);
  scheduleCloud();
  render();
  showToast("Lokaler Stand wiederhergestellt");
}

// Vor dem Speichern wählen, was ins Backup soll
function exportBackup() {
  openModal(`<h3>Backup speichern</h3>
    <p class="muted">Wähle, was ins Backup soll. Nicht gewählte Teile fehlen in der Datei.</p>
    ${[["plan", "Stundenplan, Module, Aufgaben & Karten"], ["design", "Design & Darstellung"], ["einstellungen", "Einstellungen"]]
      .map(([k, l]) => `<label class="row" style="margin:10px 0"><input type="checkbox" data-exp="${k}" checked> ${l}</label>`).join("")}
    <div class="modal-foot">
      <button type="button" class="btn ghost" data-act="mclose">Abbrechen</button>
      <button type="button" class="btn" data-act="expgo">Speichern</button>
    </div>`);
}
function doExport() {
  const chosen = [...document.querySelectorAll("[data-exp]:checked")].map((x) => x.dataset.exp);
  if (!chosen.length) { appAlert("Bitte wähle mindestens einen Teil aus."); return; }
  const s = state.settings;
  const out = { format: "studienplaner-backup", version: 2 };
  if (chosen.includes("plan")) out.plan = { events: state.events, modules: state.modules, todos: state.todos, cards: state.cards || [] };
  if (chosen.includes("design")) out.design = pickDesign(s);
  if (chosen.includes("einstellungen")) out.einstellungen = pickRest(s);
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `studienplaner-backup-${iso(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  closeModal();
}
// Liest eine Backup-Datei: neues Format mit Teilen oder das alte Format (alles in einer Datei)
function readBackup(obj) {
  if (obj && obj.format === "studienplaner-backup") {
    return { plan: obj.plan || null, design: obj.design || null, einstellungen: obj.einstellungen || null };
  }
  if (!obj || !obj.events || !obj.modules) throw new Error("falsches Format");
  const s = obj.settings || {};
  return {
    plan: { events: obj.events, modules: obj.modules, todos: obj.todos || [], cards: obj.cards || [] },
    design: pickDesign(s),
    einstellungen: pickRest(s),
  };
}
function openImportChoice() {
  const labels = [
    ["plan", "Stundenplan, Module, Aufgaben & Karten"],
    ["design", "Design & Darstellung"],
    ["einstellungen", "Einstellungen"],
  ].filter(([k]) => pendingImport[k]);
  if (!labels.length) { pendingImport = null; appAlert("Im Backup wurde nichts gefunden, was sich einspielen lässt."); return; }
  openModal(`<h3>Backup einspielen</h3>
    <p class="muted">Wähle, was aus dem Backup übernommen werden soll. Das Gewählte ersetzt die aktuellen Daten, Nicht-Gewähltes bleibt unverändert.</p>
    ${labels.map(([k, l]) => `<label class="row" style="margin:10px 0"><input type="checkbox" data-imp="${k}" checked> ${l}</label>`).join("")}
    <div class="modal-foot">
      <button type="button" class="btn ghost" data-act="mclose">Abbrechen</button>
      <button type="button" class="btn danger" data-act="impgo">Einspielen</button>
    </div>`);
}
function applyPendingImport() {
  if (!pendingImport) return;
  const chosen = [...document.querySelectorAll("[data-imp]:checked")].map((x) => x.dataset.imp);
  if (!chosen.length) { appAlert("Bitte wähle mindestens einen Teil aus."); return; }
  const next = { ...state, settings: { ...state.settings } };
  if (chosen.includes("plan") && pendingImport.plan) Object.assign(next, pendingImport.plan);
  if (chosen.includes("design") && pendingImport.design) Object.assign(next.settings, pendingImport.design);
  if (chosen.includes("einstellungen") && pendingImport.einstellungen) Object.assign(next.settings, pendingImport.einstellungen);
  pendingImport = null;
  state = normalize(next);
  commit();
  closeModal();
}

// KI-Chat: Verlauf aktualisieren, wenn die App wieder sichtbar wird und regelmäßig (Sync zwischen Geräten).
// Der Verlauf kann bis zu 200 Nachrichten groß sein – deshalb höchstens alle zwei Minuten und
// nicht bei jedem Reiterwechsel, sonst kostet das unnötig Supabase-Egress.
let kiChatSyncAt = 0;
function kiChatSync() {
  if (document.hidden || !session) return;
  if (Date.now() - kiChatSyncAt < 120000) return;
  kiChatSyncAt = Date.now();
  kiChatLoad();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) kiChatSync(); });
setInterval(kiChatSync, 300000);
