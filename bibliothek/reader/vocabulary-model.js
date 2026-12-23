/* Bibliothek · «Meine Wörter» of a book without a page (22.12.2026, design chat; the native chat's task, stage 6 part 6).
   The list (rows, counts, the selection line, the text to copy) and the mint marks in the text: what vocabulary-panel.js
   and vocabulary-highlights.js showed, now as data. They only draw it; the app runs this file as it is.
   Needs BibliothekVocabularyList (scoped), BibliothekVocabularyActions (display, availability, copyText) and
   BibliothekVocabulary.identity (resolver/vocabulary-storage.js). Nothing of the page.

   API (window.BibliothekVocabularyModel):
     packMeanings(records, resolver, code, entryOf, { bookId, lang, paragraph }) → Map key → { text, lang } or null (async) — the
       meanings in a pack language (code — the popup's language, pl / tr …; en, ru → null), as the popup shows them: the pack's text
       of the word's card; none — the popup itself is asked (24.12): the word's first place in the book (paragraph(occurrence) → its
       text, null — not at hand) is resolved as a tap there and drawn by reader-model.js («vom = von + dem», «am dicksten» → dick,
       a word read by its parts — its lines joined by « · », a name — no meaning); not at hand — the English one with the pack's
       «angielski: » (lang "en"). Reading them also reads the pack's phrases (the pronoun reference)
     rows(records, range, resolver, lang, meanings) → [{ key, word, info, meaning, meaningLang, record }] — the list of Meine Wörter
       records — the book's marks (BibliothekVocabulary.list), range — the chapter { chapterIndex, start, end, title } or
       null (the whole book), resolver — the dictionary, lang — ru / en.
       word: with its article, a noun with its capital letter; info: «Nomen · ohne Lernkarte»; meaning: the translation or
       «Bedeutung noch unbekannt» (in a pack language: the popup's line, empty when the popup shows none); meaningLang: the language of the meaning in a pack language (null otherwise); record: the mark
       itself (its first occurrence is the word in the book — second screen). meanings — packMeanings() or null
     scoped(records, range) → the marks of the chapter (or the book), each with its occurrences there
     count(records, range) → { chapter, book } — the numbers of the book's header and of «N Wörter markiert»
     words(n) → «1 Wort» / «4 Wörter»; marked(n) → «4 Wörter markiert · Ansehen » (the arrow is drawn after it)
     subtitle(book, range) → the line above «Meine Wörter»: the chapter's title, or the book's
     selection(entries, keys, resolver) → { n, eligible, line, add, all, some } — keys: the chosen marks' keys;
       eligible: how many of them have a learning card; line: «2 ausgewählt · 1 mit Lernkarte»; add: «+ 1 zum Wortschatz»
     copy(entries, keys, resolver, lang, book, subtitle, meanings) → the text of «Kopieren» (title «Buch · Kapitel», a word a line)
     detail(record, resolver, lang, meanings) → { item, form } (the dictionary card, the word as it stands in the book) or
       { word, pos, meaning, meaningLang } (a word without a card of ours)
     recoverable(record) / recovered(resolution) — a mark without a translation that one unambiguous fallback form fixes
     marks — the mint words in the text (one chapter):
       prepare(records, resolver, chapterIndex) → state (async: reads the separable verbs when a verb is marked)
       paragraph(state, { index, text, words: [{ word, offset }] }) → { marked: [offset], pending: [offset] }
         marked: mint at once; pending: not known yet — resolve the word (near the screen) and ask fallback()
       fallback(state, result) → true when the word's resolution is a marked word
       reflexive(state, paragraph, { selection, stale, mark }) — sich … verstellt: the reflexive groups of a paragraph
         that are marked (async; mark(offset) for each part; selection(location) — the chosen meaning at a place)
       hasReflexive(state, text) → whether a paragraph is worth that look
*/
(function (root) {
  "use strict";
  const list = () => root.BibliothekVocabularyList, actions = () => root.BibliothekVocabularyActions,
    identity = value => root.BibliothekVocabulary.identity(value);
  const norm = value => String(value || "").normalize("NFC").trim().toLowerCase();
  // 08.11 (Alena): no record numbers and no English in the list — a word without a learning card only says so.
  const NO_CARD = "ohne Lernkarte", UNKNOWN = "Bedeutung noch unbekannt";
  const PARTS = { adj: "Adjektiv", adv: "Adverb", noun: "Nomen", verb: "Verb", conj: "Konjunktion", pron: "Pronomen",
    prep: "Präposition", preposition: "Präposition", article: "Artikel", art: "Artikel", num: "Zahlwort", numeral: "Zahlwort",
    particle: "Partikel", expression: "Ausdruck", expr: "Ausdruck", interj: "Interjektion",
    // 23.12 (Alena): a word only Wiktionary knows — the popup's grammar line (resolver/meaning-display.js POS_DE, the popup's
    // «Name», «Adjektiv · Superlativ»), not the data's English key
    intj: "Interjektion", name: "Name", contraction: "Präposition + Artikel", "superlative-construction": "Adjektiv · Superlativ",
    character: "Zeichen", symbol: "Symbol", det: "Artikel", postp: "Postposition" };
  const partOfSpeech = pos => PARTS[pos] || PARTS[String(pos || "").toLowerCase()] || pos;
  const meaningOf = (record, lang) => lang === "ru" ? record.translation.ru || record.translation.en : record.translation.en || record.translation.ru;
  const available = (record, resolver) => actions().availability(record, resolver).available;
  // 23.12 (native chat via the tests chat): in a pack language the meaning is the popup's — the mark taken as a candidate (its card,
  // or its lemma for the pack dictionary) and given the pack's texts by resolver/pack-translations.js, as a tapped word is
  async function packMeanings(records, resolver, code, entryOf, { bookId = null, lang = "en", paragraph = null } = {}) {
    const pack = root.BibliothekPackTranslations;
    if (!code || code === "en" || code === "ru" || typeof pack?.enrich !== "function") return null;
    const candidates = records.map(record => {
      const item = record.dictionaryId != null ? resolver?.entry?.(record.dictionaryId) : null;
      return { lemma: record.lemma || record.occurrences[0]?.form, pos: record.pos, translation: { ...record.translation },
        source: item ? "main" : record.source, ...(item ? { item, dictionaryId: record.dictionaryId } : {}),
        ...(record.article ? { nounArticle: record.article } : {}) };
    });
    try { await pack.enrich({ candidates, selected: candidates[0] || null }, code, entryOf); } catch (_) { /* English, as a tap without the pack */ }
    const mark = root.BibliothekMeaningDisplay?.englishMark?.(code) || "";
    const meanings = new Map();
    for (const [i, record] of records.entries()) {
      const own = String(candidates[i].translation?.[code] || "").trim(), english = record.translation.en;
      meanings.set(record.key, own ? { text: own, lang: code }
        : await popupMeaning(record, { resolver, code, entryOf, bookId, lang, paragraph }) || (english ? { text: `${mark}${english}`, lang: "en" } : null));
    }
    return meanings;
  }
  // (24.12, native chat) the popup's line of a mark: its first place resolved as a tap there, the mark's own reading chosen
  // (none among the resolver's — null: the caller keeps its English line); a word the resolver does not know keeps it too
  async function popupMeaning(record, { resolver, code, entryOf, bookId, lang, paragraph }) {
    const M = root.BibliothekReaderModel, L = root.BibliothekLemmaResolver, occurrence = record.occurrences[0];
    if (!paragraph || !M || !L || !occurrence || record.source === "unresolved" || typeof resolver?.resolve !== "function") return null;
    try {
      const text = await paragraph(occurrence);
      if (typeof text !== "string" || !text) return null;
      const word = occurrence.form, { sentence, tokenOffset } = M.tapContext(L, text, occurrence.tokenOffset, word);
      const resolution = await resolver.resolve(word, { bookId, sentence, tokenOffset,
        location: { chapterIndex: occurrence.chapterIndex, paragraphIndex: occurrence.paragraphIndex, tokenOffset: occurrence.tokenOffset } });
      const candidate = resolution?.candidates?.find(c => identity(c) === record.key);
      if (!candidate) return null;
      resolution.selected = candidate;
      await root.BibliothekPackTranslations.enrich(resolution, code, entryOf);
      const T = (en, ru) => lang === "ru" ? ru : en;
      const shown = M.view(M.open(resolution, { word, match: w => resolver.match(w), restored: candidate }), { lang, cardLang: code, T, findEntry: entryOf }).model;
      if (shown.lines?.length) return { text: shown.lines.map(line => line.text).join(" · "), lang: shown.lines[0].language || code };
      return { text: String(shown.text || ""), lang: shown.textLanguage || code };
    } catch (_) { return null; }
  }

  const scoped = (records, range) => list().scoped(records, range);
  function rows(records, range, resolver, lang, meanings = null) {
    return scoped(records, range).map(record => {
      const withCard = record.source === "main" && available(record, resolver), packed = meanings?.get(record.key);
      return { key: record.key, word: actions().display(record, resolver),
        info: [partOfSpeech(record.pos), withCard ? "" : NO_CARD].filter(Boolean).join(" · "),
        meaning: packed ? packed.text : meanings ? UNKNOWN : meaningOf(record, lang) || UNKNOWN, meaningLang: packed?.lang || null, record };
    });
  }
  const count = (records, range) => ({ chapter: scoped(records, range).length, book: scoped(records, null).length });
  const words = n => `${n} ${n === 1 ? "Wort" : "Wörter"}`;
  const marked = n => `${words(n)} markiert · Ansehen `;
  const subtitle = (book, range) => range?.title || book.title;
  function selection(entries, keys, resolver) {
    const n = keys.size, eligible = entries.filter(e => keys.has(e.key) && available(e, resolver)).length;
    return { n, eligible, line: n ? `${n} ausgewählt · ${eligible} mit Lernkarte` : "", add: `+ ${eligible} zum Wortschatz`,
      all: entries.length > 0 && n === entries.length, some: n > 0 && n < entries.length };
  }
  function copy(entries, keys, resolver, lang, book, shown, meanings = null) {
    const chosen = keys.size ? entries.filter(e => keys.has(e.key)) : entries;
    return actions().copyText(chosen, resolver, lang, shown === book.title ? shown : `${book.title} · ${shown}`, meanings);
  }
  function detail(record, resolver, lang, meanings = null) {
    const item = record.dictionaryId != null ? resolver?.entry?.(record.dictionaryId) : null;
    if (item) return { item, form: record.occurrences[0].form };
    const packed = meanings?.get(record.key);
    return { word: actions().display(record, resolver), pos: record.pos ? partOfSpeech(record.pos) : "",
      meaning: packed ? packed.text : meanings ? UNKNOWN : meaningOf(record, lang) || UNKNOWN, meaningLang: packed?.lang || null };
  }
  // Repair only missing translations with an unambiguous fallback form link; resolved / manual choices stay untouched.
  const recoverable = record => record.source === "unresolved" && !record.translation.en && !record.translation.ru;
  function recovered(resolution) {
    const candidate = resolution.selected;
    return candidate?.source === "fallback" && resolution.candidates.length === 1 && resolution.formNotes.some(note => note.lemmas?.length) &&
      (candidate.translation?.en || candidate.translation?.ru) ? candidate : null;
  }

  // ── the mint words: main forms match at once; fallback forms and reflexive groups are looked at near the screen ──
  const REFLEXIVE = /^(?:mich|mir|dich|dir|sich|uns|euch)$/u, REFLEXIVE_IN = /\b(?:mich|mir|dich|dir|sich|uns|euch)\b/iu;
  async function prepare(records, resolver, chapterIndex) {
    const verb = records.some(r => (r.dictionaryId != null && resolver.entry(r.dictionaryId)?.type === "Verb") || r.source === "fallback" && /^(verb|Verb)$/u.test(r.pos));
    if (verb && resolver.prepareSeparable) try { await resolver.prepareSeparable(); } catch (_) { /* Own dictionary groups remain usable. */ }
    const here = o => o.chapterIndex === chapterIndex;
    const groups = new Set();
    // Stored occurrence spans paint immediately, without grammatical downloads.
    for (const record of records) for (const occurrence of record.occurrences) {
      const group = occurrence.construction;
      if (!here(occurrence) || !["reflexive-verb", "am-superlative"].includes(group?.id)) continue;
      for (const span of group.spans) groups.add(`${occurrence.paragraphIndex}:${group.sentenceOffset + span.start}`);
    }
    return { records, resolver, chapterIndex, verb, groups,
      keys: new Set(records.map(record => record.key)),
      unresolved: new Set(records.filter(r => r.source === "unresolved").flatMap(r => r.occurrences.map(o => norm(o.form)))),
      places: new Set(records.flatMap(r => r.occurrences.filter(here).map(o => `${o.paragraphIndex}:${o.tokenOffset}`))),
      resolved: records.some(r => r.source !== "unresolved") };
  }
  function paragraph(state, { index, text, words }) {
    const { resolver, keys } = state, groups = new Set();
    // the same cached grammatical groups as lookup, including fallback verbs
    if (resolver.matchSeparable && state.verb) for (const { word, offset } of words) {
      const found = resolver.matchSeparable(word, { sentence: text, tokenOffset: offset });
      if (found.length !== 1 || !keys.has(identity(found[0]))) continue;
      for (const part of found[0].construction.spans) groups.add(part.start);
    }
    const marked = [], pending = [];
    for (const { word, offset } of words) {
      const place = `${index}:${offset}`, matches = resolver.match(word).filter(c => !c.reflexiveUnconfirmed);
      const mint = state.places.has(place) || state.groups.has(place) || groups.has(offset) || state.unresolved.has(norm(word)) ||
        (matches.length === 1 && keys.has(identity(matches[0])));
      if (mint) marked.push(offset);
      else if (!matches.length && state.resolved) pending.push(offset);
    }
    return { marked, pending };
  }
  const fallback = (state, result) => result.status === "resolved" && state.keys.has(identity(result.selected));
  const hasReflexive = (state, text) => !!(state.resolver.matchReflexive && state.verb && REFLEXIVE_IN.test(text));
  async function reflexive(state, { index, text, words }, { selection, stale, mark }) {
    const seen = new Set();
    for (const { word, offset } of words) {
      if (!REFLEXIVE.test(norm(word))) continue;
      if (stale()) return;
      const groups = await state.resolver.matchReflexive(word, { sentence: text, tokenOffset: offset });
      if (stale()) return;
      for (const group of groups) {
        const key = identity(group);
        if (!state.keys.has(key)) continue;
        const anchor = group.construction.spans[0].start, unique = key + ":" + anchor;
        if (seen.has(unique)) continue;
        seen.add(unique);
        const chosen = await selection({ chapterIndex: state.chapterIndex, paragraphIndex: Number(index), tokenOffset: anchor });
        if (stale()) return;
        if (chosen && chosen !== key) continue;
        for (const span of group.construction.spans) mark(span.start);
      }
    }
  }

  root.BibliothekVocabularyModel = Object.freeze({ packMeanings, rows, scoped, count, words, marked, subtitle, selection, copy, detail,
    recoverable, recovered, partOfSpeech, NO_CARD, UNKNOWN,
    marks: Object.freeze({ prepare, paragraph, fallback, reflexive, hasReflexive }) });
})(typeof window !== "undefined" ? window : globalThis);
