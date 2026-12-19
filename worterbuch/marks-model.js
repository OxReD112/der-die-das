/* Wörterbuch · «Meine Wörter»: marked words, without a page (12.12.2026, design chat; Alena).
   The same file runs in the app (JavaScriptCore); the page only draws what it answers.

   Two sources make one list:
     - words marked in the Wörterbuch itself (the ribbon at the top right of a card) — stored here, in localStorage
       KEY = "deutschWoerterbuchMarksV1": { version: 1, marks: [{ id, at }] } (id = the card's id, at = ms);
     - words marked while reading in the Bibliothek — read only, as the Bibliothek stores them (deutschReadingDataV1:
       states = the books, vocabulary = the words, each with its dictionaryId = the same card id).
   Where it stands (Alena 19.12): the ribbon to the right of the Wörterbuch's field opens the list in place of the
   results (the keyboard goes away), a second tap closes it; typing searches the whole Wörterbuch. Nothing marked yet →
   TEXT.none.
   Only words that have a Wörterbuch card are listed (Alena 12.12: a word only Wiktionary knows stays in its book).
   One list for the person (Alena 13.12, variant B): a mint ribbon = the word is in «Meine Wörter»; tapping it takes the
   word out everywhere. A word marked in a book too is asked first (ask(), the Home's small window) — then its marks in
   those books go as well (the page deletes their records in deutschReadingDataV1). Tapping an empty ribbon marks the
   word in the Wörterbuch.

   WorterbuchMarks API (all data in → data out):
     KEY, TEXT
     read(text) → state · write(state) → text
     tap(state, words, id, now) → { state, marked } | { ask: { title, text, confirm, cancel, books: [bookId] },
                                                            state }   the ribbon of a card: mark / take out; a word
                                                            marked in a book → ask, then remove books[] there too
     toggle(state, id, now) → { state, marked }          only the Wörterbuch mark
     collect(state, reading, cards) → words              reading = BibliothekReadingData.exportData() (or null);
                                                          cards = WorterbuchModel.entries()
       words: [{ id, card, inWorterbuch, books: [{ id, title, at }], at }]   at = the newest mark
     markOf(words, id) → { marked, inWorterbuch, books } the ribbon and the «Markiert:» line of a card
     sourcesText(word) → "Wörterbuch · Grimms Märchen"
     filters(words) → { kinds: [{ id: "all" | "wb" | "books", label, count }], books: [{ id, label, count }] }
     list(words, { sort: "az" | "new", kind, book: "all" | bookId }) → { rows: [{ id, card, word, translation, sources }],
                                                                       countText }
   row word / translation come from WorterbuchModel.list (the same text as the search list). */
(function (root) {
  "use strict";
  const KEY = "deutschWoerterbuchMarksV1";
  const TEXT = Object.freeze({
    title: "Meine Wörter",
    note: "Markiert im Wörterbuch und beim Lesen",
    open: "Meine Wörter",
    mark: "Merken",
    sortAz: "A–Z",
    sortNew: "Neueste",
    sort: "Sortieren",
    all: "Alle",
    worterbuch: "Wörterbuch",
    books: "Bücher",
    allBooks: "Alle Bücher",
    marked: "Markiert",
    none: "Noch keine Wörter markiert. Markiere Wörter hier im Wörterbuch oder beim Lesen.",
    count: n => n === 1 ? "1 Wort" : `${n} Wörter`,
    removeTitle: "Aus Meine Wörter entfernen?",
    removeText: titles => titles.length === 1
      ? `Das Wort ist auch in „${titles[0]}“ markiert. Dort wird die Markierung auch entfernt.`
      : `Das Wort ist auch in ${titles.length} Büchern markiert. Dort wird die Markierung auch entfernt.`,
    remove: "Entfernen",
    cancel: "Abbrechen"
  });
  const empty = () => ({ version: 1, marks: [] });

  function read(text) {
    try {
      const raw = JSON.parse(text || "null");
      if (!raw || raw.version !== 1 || !Array.isArray(raw.marks)) return empty();
      const seen = new Set(), marks = [];
      for (const m of raw.marks) {
        if (!m || typeof m.id !== "string" || !m.id || seen.has(m.id)) continue;
        seen.add(m.id); marks.push({ id: m.id, at: Number.isFinite(m.at) ? m.at : 0 });
      }
      return { version: 1, marks };
    } catch (_) { return empty(); }
  }
  const write = state => JSON.stringify({ version: 1, marks: state.marks.map(m => ({ id: m.id, at: m.at })) });

  function toggle(state, id, now) {
    id = String(id);
    const has = state.marks.some(m => m.id === id);
    const marks = has ? state.marks.filter(m => m.id !== id) : [{ id, at: now }, ...state.marks];
    return { state: { version: 1, marks }, marked: !has };
  }

  function tap(state, words, id, now) {
    id = String(id);
    const w = words.find(x => x.id === id);
    if (!w) return toggle(state, id, now);                                   // empty ribbon → mark
    const without = { version: 1, marks: state.marks.filter(m => m.id !== id) };
    if (!w.books.length) return { state: without, marked: false };          // only here → out at once
    return { state: without, ask: { title: TEXT.removeTitle, text: TEXT.removeText(w.books.map(b => b.title)),
      confirm: TEXT.remove, cancel: TEXT.cancel, books: w.books.map(b => b.id) } };
  }

  function collect(state, reading, cards) {
    const byId = new Map((cards || []).map(card => [String(card.id), card]));
    const words = new Map();
    const word = id => {
      if (!words.has(id)) words.set(id, { id, card: byId.get(id), inWorterbuch: false, books: [], at: 0 });
      return words.get(id);
    };
    for (const m of state.marks) {
      if (!byId.has(m.id)) continue;
      const w = word(m.id); w.inWorterbuch = true; w.at = Math.max(w.at, m.at);
    }
    const titles = new Map((reading?.states || []).map(s => [s.id, String(s.title || s.name || "").trim()]));
    for (const v of reading?.vocabulary || []) {
      const id = v?.dictionaryId == null ? "" : String(v.dictionaryId);
      if (!id || !byId.has(id) || !titles.has(v.bookId)) continue;
      const w = word(id);
      const at = Number(v.updatedAt || v.createdAt) || 0;
      const book = w.books.find(b => b.id === v.bookId);
      if (book) book.at = Math.max(book.at, at); else w.books.push({ id: v.bookId, title: titles.get(v.bookId), at });
      w.at = Math.max(w.at, at);
    }
    return [...words.values()];
  }

  function markOf(words, id) {
    const w = words.find(x => x.id === String(id));
    return w ? { marked: true, inWorterbuch: w.inWorterbuch, books: w.books } : { marked: false, inWorterbuch: false, books: [] };
  }
  const sourcesText = w => [...(w.inWorterbuch ? [TEXT.worterbuch] : []), ...w.books.map(b => b.title)].join(" · ");

  // kinds: Alle · Wörterbuch · Bücher (a kind with no words is left out); books: those with marked words, the latest first
  function filters(words) {
    const books = new Map();
    for (const w of words) for (const b of w.books) {
      const was = books.get(b.id);
      books.set(b.id, { id: b.id, label: b.title, count: (was?.count || 0) + 1, at: Math.max(was?.at || 0, b.at || 0) });
    }
    const inWb = words.filter(w => w.inWorterbuch).length, inBooks = words.filter(w => w.books.length).length;
    return {
      kinds: [{ id: "all", label: TEXT.all, count: words.length },
        ...(inWb ? [{ id: "wb", label: TEXT.worterbuch, count: inWb }] : []),
        ...(inBooks ? [{ id: "books", label: TEXT.books, count: inBooks }] : [])],
      books: [...books.values()].sort((a, b) => b.at - a.at || a.label.localeCompare(b.label, "de")).map(({ at, ...book }) => book)
    };
  }

  function list(words, { sort = "az", kind = "all", book = "all" } = {}) {
    const shown = words.filter(w => kind === "wb" ? w.inWorterbuch
      : kind === "books" ? (book === "all" ? w.books.length > 0 : w.books.some(b => b.id === book)) : true);
    const az = (a, b) => a.card.word.localeCompare(b.card.word, "de") || a.id.localeCompare(b.id);
    shown.sort(sort === "new" ? (a, b) => b.at - a.at || az(a, b) : az);
    const M = root.WorterbuchModel;
    const rows = shown.map(w => {
      const r = M.list([w.card]).rows[0];
      // where from — in «Alle», and in «Bücher» while all books are shown
      const sources = kind === "all" ? sourcesText(w) : kind === "books" && book === "all" ? w.books.map(b => b.title).join(" · ") : "";
      return { id: w.id, card: w.card, word: r.word, translation: r.translation, sources };
    });
    return { rows, countText: TEXT.count(rows.length) };
  }

  root.WorterbuchMarks = Object.freeze({ KEY, TEXT, empty, read, write, toggle, tap, collect, markOf, sourcesText, filters, list });
})(typeof window !== "undefined" ? window : globalThis);
