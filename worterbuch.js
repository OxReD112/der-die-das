/* Home · Wörterbuch lookup (data: ./worterbuch/german-*.json)
   20.11.2026 (design chat; native app, stage 5): everything without a page — loading, the search, what an input leads
   to, the list and the card as data — is in worterbuch/worterbuch-model.js (WorterbuchModel); this file draws it, the
   same markup as before. */
(function initHomeWorterbuch() {
  const input = document.getElementById("dictionarySearchInput");
  const form = document.getElementById("dictionarySearchForm");
  const results = document.getElementById("dictionaryResults");
  const clear = document.getElementById("dictionarySearchClear");
  const intro = document.getElementById("dictionaryIntro");
  const entryBackbar = document.getElementById("dictionaryEntryBackbar");
  const entryType = document.getElementById("dictionaryEntryType");
  const backButton = document.getElementById("dictionaryBack");
  const open = document.getElementById("dictionaryOpen");
  const content = results.closest(".dictionary-content");
  const marksToggle = document.getElementById("dictionaryMarksToggle");
  const M = window.WorterbuchModel;
  if (!input || !form || !results || !open || !M) return;

  let selected = null;
  // 12.12.2026 (Alena): «Meine Wörter» — words marked here (the ribbon of a card) and while reading in the Bibliothek, one
  // list; the rules are in worterbuch/marks-model.js (WorterbuchMarks), this file reads / stores and draws
  const WM = window.WorterbuchMarks;
  const MARKS_VIEW_KEY = "deutschWoerterbuchMarksViewV1"; // the chosen sort, on this device only
  let marks = WM ? WM.read(storageGet(WM.KEY)) : null, reading = null, words = [];
  // 19.12.2026 (Alena): the list opens with the ribbon to the right of the field (outline — closed, mint — open), in
  // place of the results; opening it puts the keyboard away, the second tap closes it and gives the field the keyboard.
  // Typing (or ×) searches again. Kind = Alle · Wörterbuch · Bücher; in «Bücher» one book can be chosen (a menu);
  // sort = A–Z / Neueste (a menu)
  let marksOpen = false, marksSort = "az", marksKind = "all", marksBook = "all";
  try { if (JSON.parse(storageGet(MARKS_VIEW_KEY) || "null")?.sort === "new") marksSort = "new"; } catch (_) {}
  // 30.11.2026 (Alena): the cards a link was tapped in, oldest first — { card, scroll }; «‹ Zurück» takes one step back
  let steps = [];

  function storageGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } }
  // the Bibliothek ribbon, closed at the top (in a book it hangs from the popup's edge; here it stands alone — Alena 12.12)
  const RIBBON = '<svg viewBox="0 0 16 24" aria-hidden="true"><path d="M2 1.5h12v21l-6-4.3-6 4.3z"/></svg>';
  // on a card it hangs from the line (13.12) — open at the top, the line is its top, as the Bibliothek bookmark
  const RIBBON_HANGING = '<svg viewBox="0 0 16 24" aria-hidden="true"><path d="M1.5 0v22.5l6.5-4.6 6.5 4.6V0"/></svg>';
  function refreshWords() { words = WM && M.loaded() ? WM.collect(marks, reading, M.entries()) : []; }
  // the words marked in books — read anew when the Wörterbuch opens (a book may have been read meanwhile)
  function loadReading() {
    const data = window.BibliothekReadingData;
    if (!WM || !data?.exportData) return;
    data.exportData().then(value => { reading = value; refreshWords(); render(); }, () => {});
  }

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value != null) element.textContent = value;
    return element;
  }

  // 21.11.2026 (Alena): while the words load — the three jumping dots of the Bibliothek popup, centred (the app needs
  // ~3.5 s the first time); VoiceOver still hears «Wörter werden geladen …»
  function loadingDots() {
    const dots = node("div", "dictionary-loading");
    dots.setAttribute("role", "status");
    dots.setAttribute("aria-label", M.TEXT.loading);
    for (let i = 0; i < 3; i++) dots.append(node("span"));
    return dots;
  }

  function loadDatabase() {
    if (M.loaded() || M.loading()) return;
    results.replaceChildren(loadingDots());
    M.load().then(cards => {
      if (cards) { refreshWords(); render(); }
      else results.replaceChildren(node("p", "dictionary-hint", M.TEXT.loadError));
    });
  }

  // a card's section → the classes it always had
  const SECTION_CLASS = {
    wordOrder: "dictionary-word-order",
    example: "",
    hints: "dictionary-entry-hints",
    pronounForms: "dictionary-pronoun-forms",
    declension: "dictionary-noun-declension",
    complements: "dictionary-verb-complements",
    government: "dictionary-verb-complements dictionary-preposition-government",
    reflexive: "dictionary-entry-reflexive-section",
    verbForms: "dictionary-verb-forms",
    imperative: "dictionary-verb-imperative",
    expressions: "dictionary-entry-expressions",
    seeAlso: "dictionary-entry-see-also"
  };
  const LINE_CLASS = {
    detail: "dictionary-entry-plural dictionary-entry-detail",
    example: "dictionary-entry-example",
    reflexiveExample: "dictionary-entry-example dictionary-entry-reflexive-example",
    exampleTranslation: "dictionary-entry-example-translation",
    note: "dictionary-entry-note",
    complementNote: "dictionary-entry-example-translation dictionary-verb-complement-note",
    governmentExample: "dictionary-entry-plural dictionary-entry-detail dictionary-government-example"
  };

  function makeTable(line) {
    const table = node("table", "dictionary-forms-table");
    const thead = node("thead");
    const header = node("tr");
    const corner = node("th", "dictionary-forms-person", line.corner);
    if (line.scroll) corner.scope = "col";
    header.append(corner);
    line.columns.forEach(label => {
      const cell = node("th", "", label);
      if (line.scroll) cell.scope = "col";
      header.append(cell);
    });
    thead.append(header);
    const tbody = node("tbody");
    line.rows.forEach(({ head, cells }) => {
      const row = node("tr");
      const heading = node("th", "dictionary-forms-person", head);
      if (line.scroll) heading.scope = "row";
      row.append(heading);
      cells.forEach(value => row.append(node("td", "", value)));
      tbody.append(row);
    });
    table.append(thead, tbody);
    if (!line.scroll) return table;
    // pronoun tables scroll sideways on a narrow screen
    const scroll = node("div", "dictionary-pronoun-table-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", line.label);
    scroll.append(table);
    return scroll;
  }

  // the area that scrolls the card (the results themselves; on another layout a box around them)
  function scroller() {
    for (let el = results; el && el !== document.body; el = el.parentElement) {
      const y = getComputedStyle(el).overflowY;
      if ((y === "auto" || y === "scroll") && el.scrollHeight > el.clientHeight) return el;
    }
    return document.scrollingElement;
  }
  function openCard(card) { // a link in the card: one step deeper
    if (selected) steps.push({ card: selected, scroll: scroller()?.scrollTop || 0 });
    selected = card;
    render();
    results.scrollIntoView?.({ block: "start" });
  }

  // a note; a part with a card (see_also) is a link that opens that card
  function makeNote(className, line) {
    if (!line.parts) return node("p", className, line.text);
    const note = node("p", className);
    line.parts.forEach(part => {
      if (!part.card) return note.append(document.createTextNode(part.text));
      const link = node("button", "dictionary-entry-link", part.text);
      link.type = "button";
      link.addEventListener("click", event => {
        event.preventDefault();
        openCard(part.card);
      });
      note.append(link);
    });
    return note;
  }

  // a row that opens a card: «Ausdrücke» and «Siehe auch»
  function makeCardRow(line) {
    const button = node("button", "dictionary-match dictionary-entry-expression");
    button.type = "button";
    button.append(node("span", "dictionary-match-word", line.word));
    button.append(node("span", "dictionary-match-translation", line.translation));
    button.addEventListener("click", event => {
      event.preventDefault();
      openCard(line.card);
    });
    return button;
  }

  function makeLine(line) {
    if (line.kind === "note") return makeNote(LINE_CLASS.note, line);
    if (LINE_CLASS[line.kind]) return node("p", LINE_CLASS[line.kind], line.text);
    if (line.kind === "pattern") {
      // „**Verb**“ in the pattern is shown in bold.
      const pattern = node("p", "dictionary-entry-plural dictionary-entry-detail dictionary-word-order-pattern");
      line.parts.forEach(part => pattern.append(part.bold ? node("strong", "", part.text) : document.createTextNode(part.text)));
      return pattern;
    }
    if (line.kind === "complement") {
      const p = node("p", "dictionary-entry-detail");
      p.append(node("strong", "", line.text));
      return p;
    }
    if (line.kind === "table") return makeTable(line);
    if (line.kind === "imperative") {
      const formsLine = node("p", "dictionary-entry-plural");
      line.parts.forEach(({ person, form }, index) => {
        if (index) formsLine.append(node("span", "dictionary-entry-imperative-separator", " · "));
        formsLine.append(node("span", "dictionary-entry-imperative-person", person + ": "));
        formsLine.append(node("span", "dictionary-entry-imperative-form", form));
      });
      return formsLine;
    }
    if (line.kind === "expression" || line.kind === "cardLink") return makeCardRow(line);
    return document.createTextNode("");
  }

  function makeEntry(item) {
    const data = M.entry(item);
    const entry = node("article", "dictionary-entry");
    // 06.11 (Alena, variant B): the part of speech is a label above the word, like BEISPIEL (was small on the right
    // of the „‹ Zurück zur Suche“ row; home.css hides that one when this label is there)
    if (data.pos) entry.append(node("p", "dictionary-entry-pos", data.pos));
    entry.append(node("h3", "dictionary-entry-headword", data.headword));
    if (WM) {
      entry.classList.add("has-mark");
      placeMark(makeMark(item));
      const line = markedLine(item);
      if (line) entry.append(line);
    }
    data.blocks.forEach((block, index) => {
      if (index === data.addToWortschatzAt && data.addToWortschatz) entry.append(makeAddToWortschatz(item));
      if (block.kind === "detail") entry.append(node("p", "dictionary-entry-plural dictionary-entry-detail", block.text));
      else if (block.kind === "note") entry.append(makeNote("dictionary-entry-note", block));
      else if (block.kind === "translation") entry.append(node("p", "dictionary-entry-translation", block.text));
      else if (block.kind === "reflexive") {
        const line = node("p", "dictionary-entry-translation dictionary-entry-reflexive");
        line.append(node("strong", "", block.sich), document.createTextNode(" — " + block.text));
        entry.append(line);
      } else if (block.kind === "section") {
        const extra = SECTION_CLASS[block.type];
        const section = node("section", "dictionary-entry-section" + (extra ? " " + extra : ""));
        section.append(node("h4", "dictionary-entry-label", block.label));
        block.lines.forEach(line => section.append(makeLine(line)));
        entry.append(section);
      }
    });
    if (data.addToWortschatz && data.addToWortschatzAt >= data.blocks.length) entry.append(makeAddToWortschatz(item));
    return entry;
  }

  // «＋ Zum Wortschatz» — the shared quiet wide button
  function makeAddToWortschatz(item) {
    const button = node("button", "dictionary-add-wortschatz ui-quiet", M.TEXT.addToWortschatz);
    button.type = "button";
    button.addEventListener("click", () => {
      if (typeof window.openWortschatzForDictionary === "function") window.openWortschatzForDictionary(item);
    });
    return button;
  }

  function showMatches(matches) {
    if (entryBackbar) entryBackbar.hidden = true;
    const data = M.list(matches);
    const list = node("div", "dictionary-matches");
    data.rows.forEach(row => {
      const button = node("button", "dictionary-match");
      button.type = "button";
      button.append(node("span", "dictionary-match-word", row.word));
      button.append(node("span", "dictionary-match-translation", row.translation));
      markRow(button, row.card);
      button.addEventListener("click", event => {
        event.preventDefault();
        input.blur();
        steps = [];
        selected = row.card;
        render();
      });
      list.append(button);
    });
    results.replaceChildren(list);
    if (data.more) results.append(node("p", "dictionary-hint", data.moreText));
  }

  // a marked word: a small mint ribbon at the right of its row (12.12)
  function markRow(button, card) {
    if (!WM || !WM.markOf(words, card.id).marked) return;
    button.classList.add("is-marked");
    const mark = node("span", "dictionary-match-mark");
    mark.innerHTML = RIBBON;
    button.append(mark);
  }

  // the ribbon of a card: the Wörterbuch mark on / off; the «Markiert:» line says where the word is marked
  function makeMark(item) {
    const state = WM.markOf(words, item.id);
    const button = node("button", "dictionary-entry-mark");
    button.type = "button";
    button.setAttribute("aria-label", WM.TEXT.mark);
    button.setAttribute("aria-pressed", String(state.marked));
    button.innerHTML = RIBBON_HANGING;
    button.addEventListener("click", () => {
      const next = WM.tap(marks, words, item.id, Date.now());
      const apply = () => {
        if (!storageSet(WM.KEY, WM.write(next.state))) return;
        marks = next.state;
        refreshWords();
        const area = scroller(), top = area?.scrollTop || 0;
        showEntry(item);
        if (area) { area.scrollTop = top; area.scrollLeft = 0; }
      };
      if (!next.ask) return apply();
      askRemove(next.ask, () => removeFromBooks(item.id, next.ask.books).then(() => { reading = null; apply(); loadReading(); }, () => {}));
    });
    return button;
  }
  // 13.12.2026 (Alena): the ribbon hangs from the line above the word (the line under «‹ Zurück»), as in a book it hangs
  // from the popup's edge — it lives in that row, so it is not cut by the scrolling card; nothing else moves
  function placeMark(button) {
    entryBackbar?.querySelector(".dictionary-entry-mark")?.remove();
    if (button) entryBackbar?.append(button);
  }
  // the word's marks in these books go too — through the Bibliothek's own storage (BibliothekVocabulary, its one owner;
  // tests chat 13.12): its words of the book with this dictionaryId, each cleared as the book clears a mark
  async function removeFromBooks(id, books) {
    const store = window.BibliothekVocabulary;
    if (!store?.list || !store?.clear) throw new Error("no Bibliothek storage");
    for (const bookId of books) {
      const records = await store.list(bookId);
      for (const record of records) if (String(record.dictionaryId) === String(id)) await store.clear(bookId, null, record.key);
    }
  }
  // Home's small window, as «Notiz löschen?»: the main button keeps the word (Abbrechen), the quiet one takes it out
  const askWin = document.getElementById("marksRemoveConfirm");
  let askDone = null;
  function askRemove(ask, yes) {
    if (!askWin || !window.DeutschWindow) return;
    document.getElementById("marksRemoveTitle").textContent = ask.title;
    document.getElementById("marksRemoveText").textContent = ask.text;
    document.getElementById("marksRemoveYes").textContent = ask.confirm;
    document.getElementById("marksRemoveNo").textContent = ask.cancel;
    askDone = yes;
    window.DeutschWindow.open(askWin);
    document.getElementById("marksRemoveNo")?.focus({ preventScroll: true });
  }
  function answerRemove(confirmed) {
    if (!askDone) return;
    const yes = askDone;
    askDone = null;
    window.DeutschWindow.close(askWin);
    if (confirmed) yes();
  }
  document.getElementById("marksRemoveNo")?.addEventListener("click", () => answerRemove(false));
  document.getElementById("marksRemoveYes")?.addEventListener("click", () => answerRemove(true));
  askWin?.addEventListener("windowclose", () => answerRemove(false));

  function markedLine(item) {
    const w = words.find(x => x.id === String(item.id));
    return w ? node("p", "dictionary-entry-marked", `${WM.TEXT.marked}: ${WM.sourcesText(w)}`) : null;
  }

  // a menu that looks like a line of text with ⌄ — the system's own list opens (on the iPhone its picker)
  function menu(className, options, value, onChange, label) {
    const wrap = node("label", "dictionary-marks-menu " + className);
    const select = node("select");
    select.setAttribute("aria-label", label);
    options.forEach(o => { const option = node("option", "", o.label); option.value = o.id; option.selected = o.id === value; select.append(option); });
    select.addEventListener("change", () => onChange(select.value));
    const shown = node("span", "dictionary-marks-menu-text", (options.find(o => o.id === value) || options[0]).short || (options.find(o => o.id === value) || options[0]).label);
    const chev = node("span", "ui-chev ui-chev-fold"); chev.setAttribute("aria-hidden", "true");
    wrap.append(shown, chev, select);
    return wrap;
  }

  // «Meine Wörter» where the search is empty: kind tabs (the Notizbuch tabs), a book menu in «Bücher», sort menu,
  // the rows of the search list
  function showMarks() {
    if (entryBackbar) entryBackbar.hidden = true;
    if (entryType) entryType.textContent = "";
    if (!M.loaded()) { // the dots; the list comes with the cards
      results.replaceChildren(loadingDots());
      return loadDatabase();
    }
    const f = WM.filters(words);
    if (marksKind !== "all" && !f.kinds.some(k => k.id === marksKind)) marksKind = "all";
    if (marksBook !== "all" && !f.books.some(b => b.id === marksBook)) marksBook = "all";
    const data = WM.list(words, { sort: marksSort, kind: marksKind, book: marksBook });
    const box = node("section", "dictionary-marks");
    // 13.12.2026 (Alena): the head (title, tabs, menus) stays on top while the words scroll; the field slides away
    // (searchAway) and comes back at a scroll up
    const head = node("div", "dictionary-marks-head");
    head.append(node("p", "dictionary-entry-pos dictionary-marks-title", WM.TEXT.title));
    head.append(node("p", "dictionary-marks-note", WM.TEXT.note));
    box.append(head);
    results.classList.add("is-marks");
    results.replaceChildren(box);
    if (!words.length) return box.append(node("p", "dictionary-hint dictionary-marks-none", WM.TEXT.none));
    if (f.kinds.length > 2) {
      const tabs = node("div", "dictionary-marks-tabs");
      tabs.setAttribute("role", "tablist");
      f.kinds.forEach(k => {
        const tab = node("button", "dictionary-marks-tab", k.label);
        tab.type = "button";
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(marksKind === k.id));
        tab.addEventListener("click", () => { marksKind = k.id; marksBook = "all"; showMarks(); });
        tabs.append(tab);
      });
      head.append(tabs);
    }
    const bar = node("div", "dictionary-marks-bar");
    if (marksKind === "books" && f.books.length > 1) {
      bar.append(menu("dictionary-marks-book", [{ id: "all", label: WM.TEXT.allBooks }, ...f.books.map(b => ({ id: b.id, label: `${b.label} · ${b.count}`, short: b.label }))],
        marksBook, value => { marksBook = value; showMarks(); }, WM.TEXT.books));
    } else bar.append(node("span", "dictionary-marks-count", data.countText));
    bar.append(menu("dictionary-marks-sort", [{ id: "az", label: WM.TEXT.sortAz }, { id: "new", label: WM.TEXT.sortNew }], marksSort, value => {
      marksSort = value;
      storageSet(MARKS_VIEW_KEY, JSON.stringify({ sort: value }));
      showMarks();
    }, WM.TEXT.sort));
    head.append(bar);
    const list = node("div", "dictionary-matches");
    data.rows.forEach(r => {
      const button = node("button", "dictionary-match");
      button.type = "button";
      button.append(node("span", "dictionary-match-word", r.word));
      button.append(node("span", "dictionary-match-translation", r.translation));
      if (r.sources) button.append(node("span", "dictionary-match-source", r.sources));
      button.addEventListener("click", () => {
        input.blur();
        steps.push({ marks: true, scroll: scroller()?.scrollTop || 0 });
        selected = r.card;
        render();
        results.scrollIntoView?.({ block: "start" });
      });
      list.append(button);
    });
    box.append(list);
  }

  function showEntry(item) {
    selected = item;
    if (backButton?.lastChild) backButton.lastChild.textContent = M.backText(steps.length);
    if (entryBackbar) entryBackbar.hidden = false;
    if (entryType) entryType.textContent = M.typeLabel(item);
    results.replaceChildren(makeEntry(item));
  }

  // what M.decide / submit / back answered → the panel
  function show(result) {
    if (result.kind === "entry") return showEntry(result.card);
    if (entryBackbar) entryBackbar.hidden = true;
    if (entryType) entryType.textContent = "";
    selected = null;
    if (result.kind === "empty") results.replaceChildren();
    else if (result.kind === "loading") loadDatabase();
    else if (result.kind === "list") showMatches(result.matches);
    else results.replaceChildren(node("p", "dictionary-hint", M.TEXT.none));
  }

  function render() {
    const query = input.value;
    if (clear) clear.hidden = !query;
    marksToggle?.setAttribute("aria-pressed", String(marksOpen));
    content?.classList.toggle("is-marks", marksOpen); // home.js: an open list keeps the wide Wörterbuch open
    if (intro) {
      intro.hidden = Boolean(query.trim()) || marksOpen; // not over «Meine Wörter» (Alena 19.12)
      // centred, a new line after the colon (21.11.2026, Alena)
      intro.replaceChildren(...M.TEXT.introLines().flatMap((line, i) => (i ? [node("br"), line] : [line])));
    }
    results.classList.remove("is-marks");
    placeMark(null);
    if (marksOpen && !selected) return showMarks();
    searchAway(false);
    if (selected) return showEntry(selected);
    show(M.decide(query));
  }

  function setMarks(on) {
    marksOpen = Boolean(WM) && on;
    selected = null;
    steps = [];
    render();
    results.scrollTop = 0;
  }
  marksToggle?.addEventListener("click", () => {
    if (marksOpen) { // back to the search, with the keyboard (the tap itself focuses — iOS opens it only so)
      setMarks(false);
      input.focus({ preventScroll: true });
      return;
    }
    input.blur(); // the keyboard goes away
    loadReading();
    setMarks(true);
    document.dispatchEvent(new Event("deutsch:marksopen")); // the wide Home slides the Wörterbuch open
  });
  document.addEventListener("deutsch:dictionaryclose", () => { if (marksOpen) setMarks(false); });

  // 13.12.2026 (Alena): over «Meine Wörter» the field slides away while the words scroll down and comes back at a scroll
  // up — more room, the head with the tabs stays. Not on the wide Home: its column has the room.
  // 19.12.2026 (Alena: it jumped): hiding the field makes the list taller. Near its end, or when it is only a little
  // longer than the screen, the browser then pulls the list back — that read as a scroll up, the field came back, the
  // list grew short again… So: a direction counts after AWAY.travel px of one scroll; the field hides only when the
  // list stays longer than the screen without it; for AWAY.settle ms after a change (the slide) nothing is read; the
  // end of the list (and its bounce) is no scroll up.
  const AWAY = { travel: 24, settle: 320, room: 48 };
  let lastTop = 0, travel = 0, settleUntil = 0;
  const isWide = () => document.documentElement.classList.contains("home-wide-layout");
  function searchAway(on) {
    if (!content || content.classList.contains("search-away") === on) return;
    if (on && isWide()) return;
    if (on && document.activeElement === input) input.blur(); // the field leaves — so does its keyboard
    content.classList.toggle("search-away", on);
    travel = 0;
    settleUntil = performance.now() + AWAY.settle;
  }
  results.addEventListener("scroll", () => {
    const top = results.scrollTop, step = top - lastTop;
    lastTop = top;
    if (!results.classList.contains("is-marks")) return;
    if (top <= 0) return searchAway(false);
    const end = results.scrollHeight - results.clientHeight;
    if (performance.now() < settleUntil || top >= end - 1) return;
    travel = Math.sign(step) === Math.sign(travel) ? travel + step : step;
    if (travel < -AWAY.travel) searchAway(false);
    else if (travel > AWAY.travel && end > form.offsetHeight + AWAY.room) searchAway(true);
  }, { passive: true });

  input.addEventListener("input", () => {
    marksOpen = false; // typing searches the whole Wörterbuch
    selected = null;
    steps = [];
    render();
  });
  // Wide home (iPad landscape): tapping a non-focusable area around the inline
  // results may leave the native keyboard open. Any tap outside the search form
  // dismisses it. Phones keep their original behaviour.
  document.addEventListener("pointerdown", event => {
    if (!document.documentElement.classList.contains("home-wide-layout")) return;
    if (document.activeElement === input && !form.contains(event.target)) input.blur();
  }, true);
  backButton?.addEventListener("click", () => {
    const step = steps.pop();
    if (step?.marks) { // back to «Meine Wörter», at the same place
      selected = null;
      render();
      const area = scroller();
      if (area) area.scrollTop = step.scroll;
      return;
    }
    if (step) { // back to the card the link was in, at the same place
      selected = step.card;
      render();
      const area = scroller();
      if (area) area.scrollTop = step.scroll;
      return;
    }
    selected = null;
    const result = M.back(input.value);
    if (result.kind === "list") showMatches(result.matches);
    else render();
  });
  clear?.addEventListener("click", () => {
    input.value = "";
    marksOpen = false;
    selected = null;
    steps = [];
    render();
    input.focus({ preventScroll: true });
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const result = M.submit(input.value);
    marksOpen = false;
    steps = [];
    if (result.kind === "entry") { selected = result.card; input.blur(); } // the card in sight, as after a row (30.11)
    render();
  });
  document.addEventListener("deutsch:translationlang", render);
  open.addEventListener("click", () => { loadDatabase(); loadReading(); });
  // the wide Home opens the Wörterbuch from the field itself: the words of the books are read when it gets the focus
  input.addEventListener("focus", () => { loadDatabase(); loadReading(); }); // 13.12: and the cards — else the list waits for typing
  loadReading();
  render();
})();
