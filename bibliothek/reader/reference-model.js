/* Bibliothek · «Словарная справка» without a page (22.12.2026, design chat; the native chat's task, stage 6 part 5, Alena 22.12).
   In:  the card with its details, the pack texts of the card, the word as it stands in the book, the chosen variant, the language.
   Out: the reference as data — the word, the part of speech, blocks (translation, lines, tables, examples), the pieces lit with the
   tapped form (parts with mark), the language of each text, whether «＋ Zum Wortschatz» is there; a card of several pronoun kinds
   (mir — personal and reflexive) as one; the pager of a word of parts. bibliothek.js draws it; the app runs this file as it is.
   The pronoun reference itself is BibliothekPronounReference.reference (pronoun-reference.js) — the same blocks.
   Needs BibliothekMeaningDisplay (englishMark, participleName) and BibliothekPronounReference. Nothing of the page.

   API (window.BibliothekReferenceModel):
     card(item, options) → { headword, pos, lang, blocks, add, pronounReference }
       options = { word — the tapped form (or the book's form on Meine Wörter), candidate — the chosen variant (null on
       Meine Wörter), locale — ru / en, chosen — a pack language shown (or null), pack — the card's pack texts (or null),
       langShown — the reference's language for lang (ru, a pack language, or null), list — Meine Wörter (no «＋»), T }
       lang: the reference's lang (null — none); pronounReference: the kind of a pronoun reference, else null
     pronouns(cards) → [{ card, group, more, … }] — cards [{ card, group, … }], one per kind (the first of each); more: a further kind under the first (its word and part of
       speech gone, the first's part of speech names all kinds)
     pager(parts, index, translate, T) → { place, prev, next } — «Bauch · 1 / 2», which arrows work

   A text: { text, lang } (lang — set only when it is not the reference's own). Parts: [string | { text, mark } | { text, bold }
   | { text, lang }]. Blocks:
     { kind: "translation", text, lang }       { kind: "detail", text, lang } | { kind: "detail", parts, perfect }
     { kind: "pattern", parts }                { kind: "label", text }          «Beispiel · …»
     { kind: "table", type: "forms" | "verbForms" | "pronoun", title, label, columns, rows: [{ head: parts, cells: [parts] }] }
     { kind: "example", text, lang, translation: { text, lang } }
     { kind: "title", text, lang }              the pronoun reference's title
*/
(function (root) {
  "use strict";

  const display = () => root.BibliothekMeaningDisplay;
  const formKey = value => String(value || "").normalize("NFC").trim().toLowerCase();
  const POS = { article: "Artikel", preposition: "Präposition", numeral: "Zahlwort", particle: "Partikel" };
  const PERSONS = ["ich", "du", "er/sie/es", "wir", "ihr", "sie"];

  // the line of a resolver card (das Herumschleichen, ein Spielender) above its translation
  function usageNote(candidate, T) {
    const usage = candidate?.usage;
    if (usage?.role === "nominalized") return `${usage.kind === "person"
      ? T("Nominalization · person", "Субстантивация · обозначение человека")
      : usage.kind === "adjective" ? T("Nominalized adjective", "Субстантивированное прилагательное")
      : T("Nominalized infinitive", "Субстантивированный инфинитив")} · ${usage.base}${usage.number === "plural" ? ` · ${T("plural", "множественное число")}` : ""}`;
    if (usage?.role === "attributive")
      return `${usage.form} · ${display().participleName(usage) || T("adjective", "прилагательное")} (${usage.base}) · ${T("modifier of", "определение к")} ${usage.head}`;
    return "";
  }

  function card(item, { word = "", candidate = null, locale, chosen = null, pack = null, langShown = null, list = false, T }) {
    const code = pack ? chosen : null;
    const lang = code || langShown || null;
    // a pronoun of the reference (personal, reflexive, der/die/das, es): its own reference
    if (item.type === "Pronomen" && root.BibliothekPronounReference.excluded(item)) {
      const ref = root.BibliothekPronounReference.reference(item, code || chosen || locale, word, pack);
      return { ...ref, lang, add: false };
    }
    // (Ч6б, 18.11.2026, advisor) a pack language: the card's texts from its pack card (pack), a text the pack has not → the English
    // one with the mark «angielski: »; no pack texts → the English reference as a whole, each English text marked
    const mark = chosen ? display()?.englishMark?.(chosen) || "" : "", shownLang = code || chosen;
    const say = (english, own) => !chosen ? [english, null] : String(own || "").trim() ? [String(own), shownLang] : english ? [mark + english, "en"] : ["", null];
    const text = ([value, language]) => ({ text: value, lang: language && language !== shownLang ? language : null });
    const blocks = [];
    const detail = (value, language = null) => { if (value) blocks.push({ kind: "detail", text: value, lang: language }); };
    const said = (kind, pair) => { const t = text(pair); if (t.text) blocks.push({ kind, ...t }); };

    // the tapped form lit in the forms (a reflexive or separable group — its whole form in a table cell)
    const clickedForm = formKey(word);
    const reflexiveGroup = candidate?.construction?.id === "reflexive-verb" ? candidate.construction : null;
    const compoundTense = reflexiveGroup && ["Perfekt", "Plusquamperfekt"].includes(reflexiveGroup.tense);
    const construction = reflexiveGroup
      ? compoundTense ? "" : reflexiveGroup.verb && reflexiveGroup.pronoun
        ? [reflexiveGroup.verb, reflexiveGroup.pronoun, ...(reflexiveGroup.prefix ? [reflexiveGroup.prefix] : [])].map(span => formKey(span.text)).join(" ")
        : reflexiveGroup.spans.slice(0, 2).map(span => formKey(span.text)).join(" ")
      : candidate?.construction?.id === "separable-verb" ? candidate.construction.spans.map(span => formKey(span.text)).join(" ") : "";
    const marked = (value, whole = false) => {
      const key = formKey(value), split = key.split(/\s+/u);
      const joined = item.separable_prefix && split.length === 2 ? split[1] + split[0] : "";
      if (whole && clickedForm && (construction ? key === construction : key === clickedForm || joined === clickedForm)) return [{ text: value, mark: true }];
      if (!clickedForm || whole && construction) return [String(value)];
      return String(value).split(/([\p{L}\p{M}]+)/gu).filter(part => part !== "").map(part => formKey(part) === clickedForm ? { text: part, mark: true } : part);
    };

    const usageLine = candidate?.dictionaryId === item.id ? usageNote(candidate, T) : "";
    detail(usageLine);
    const forThis = candidate?.dictionaryId === item.id;
    const translation = locale === "ru" ? item.translation_ru || item.translation_en : item.translation_en || "";
    said("translation", say(forThis ? (locale === "ru" ? candidate.translation.ru || candidate.translation.en : candidate.translation.en || "") : translation,
      // (19.11.2026) a card the resolver made (das Herumschleichen): its text in the pack language (pack-translations.js templates)
      !code ? forThis && chosen && item.id == null ? candidate.translation?.[chosen] : "" : (forThis ? candidate.translation?.[code] ||
        (String(candidate.translation?.en || "").trim() === String(item.translation_en || "").trim() ? pack[`translation_${code}`] : "") : pack[`translation_${code}`])));
    // G70 step 2: the `reflexive` field of a verb card — «sich X — …» under the translation, as in the Wörterbuch.
    if (item.reflexive) {
      const [value, language] = say(locale === "ru" ? item.reflexive.translation_ru || item.reflexive.translation_en : item.reflexive.translation_en || item.reflexive.translation_ru, code && pack.reflexive?.[`translation_${code}`]);
      blocks.push({ kind: "translation", text: `sich ${item.infinitive || item.word} — ${value}`, lang: language && language !== shownLang ? language : null });
    }
    if (item.plural) detail(`Plural: ${item.plural}`);
    said("detail", say(locale === "ru" ? item.plural_note_ru : item.plural_note_en, code && pack[`plural_note_${code}`]));
    if (item.declension_forms) detail(`Deklination: ${item.declension_forms}`);
    said("detail", say(locale === "ru" ? item.declension_note_ru : item.declension_note_en, code && pack[`declension_note_${code}`]));
    if (item.perfect_form) blocks.push({ kind: "detail", perfect: true, parts: item.type === "Verb" ? marked(`Perfekt: ${item.perfect_form}`) : [`Perfekt: ${item.perfect_form}`] });
    if (item.comparative || item.superlative) detail(`Steigerung: ${[item.comparative, item.superlative].filter(Boolean).join(" · ")}`);
    // A list of notes (conjunction cards) is one line per note.
    const ownNotes = code ? [].concat((item.usage_note_en ? pack[`usage_note_${code}`] : pack[`notes_${code}`]) || []) : [];
    // (19.11.2026, review B) a pack language, a card the resolver made (no id): its English usage note only repeats the line above
    if (!(chosen && !code && usageLine && item.id == null))
      [].concat((locale === "ru" ? item.usage_note_ru || item.notes_ru : item.usage_note_en || item.notes_en) || []).forEach((note, i) => said("detail", say(note, ownNotes[i])));
    if (item.word_order_rule) detail(`Wortstellung: ${item.word_order_rule}`);
    // One line per pattern line („\n“); „**Verb**“ is shown in bold, as in the Wörterbuch.
    String(item.word_order_pattern || "").split("\n").filter(Boolean).forEach((line, index) => blocks.push({ kind: "pattern",
      parts: (index ? line : `Muster: ${line}`).split(/\*\*(.+?)\*\*/).map((part, i) => part && (i % 2 ? { text: part, bold: true } : part)).filter(Boolean) }));
    if (Array.isArray(item.complements) && item.complements.length && !chosen) {
      const parts = item.complements.map(value => `${value.pattern}${(locale === "ru" ? value.note_ru : value.note_en) ? ` — ${locale === "ru" ? value.note_ru : value.note_en}` : ""}`);
      detail(`Ergänzungen: ${parts.join(" · ")}`);
    } else if (Array.isArray(item.complements) && item.complements.length) {
      // (Ч6б) a pack language: each note in its language (its own lang when it is the English one)
      const parts = ["Ergänzungen: "];
      item.complements.forEach((value, i) => {
        if (i) parts.push(" · ");
        parts.push(value.pattern);
        const [note, language] = say(value.note_en, pack?.complements?.[i]?.[`note_${code}`]);
        if (!note) return;
        parts.push(" — ", language && language !== shownLang ? { text: note, lang: language } : note);
      });
      blocks.push({ kind: "detail", parts });
    }
    if (item.type === "Pronomen" || item.type === "article" && Array.isArray(item.forms)) {
      // The clicked form is marked in every cell where it occurs; no single case is claimed.
      (item.forms || []).forEach(group => blocks.push({ kind: "table", type: "forms", title: group.label, label: group.label,
        columns: ["Kasus", ...group.columns],
        rows: Object.entries(group.rows).map(([head, values]) => ({ head: [head], cells: values.map(value =>
          clickedForm && String(value).split(/\s*\/\s*/u).some(part => formKey(part) === clickedForm) ? [{ text: value, mark: true }] : [String(value)]) })) }));
      said("detail", say(locale === "ru" ? item.forms_note_ru : item.forms_note_en, code && pack[`forms_note_${code}`]));
    } else if (item.type === "Verb" && (item.forms || item.lookup_forms)) {
      const verbForms = { ...(item.lookup_forms || {}), ...(item.forms || {}) };
      const columns = Object.entries(verbForms).filter(([tense, forms]) => tense !== "Imperativ" && forms && Object.values(forms).some(Boolean));
      if (columns.length) blocks.push({ kind: "table", type: "verbForms", title: "Formen", label: "Verbformen",
        columns: ["", ...columns.map(([tense]) => tense)],
        rows: PERSONS.map(person => ({ head: [person === "sie" ? "sie/Sie" : person], cells: columns.map(([, forms]) => marked(forms[person] || "", true)) })) });
      const imperative = Object.entries(verbForms.Imperativ || {}).map(([person, form]) => `${person}: ${form}`).join(" · ");
      if (imperative) blocks.push({ kind: "detail", parts: marked(`Imperativ: ${imperative}`) });
    }
    [item, ...(item.additional_examples || [])].forEach((example, i) => {
      if (!example.example_de) return;
      if (example.example_usage) blocks.push({ kind: "label", text: "Beispiel · " + example.example_usage });
      const [value, language] = say(locale === "ru" ? example.example_ru || example.example_en || "" : example.example_en || example.example_ru || "",
        code && (i ? pack.additional_examples?.[i - 1] : pack)?.[`example_${code}`]);
      blocks.push({ kind: "example", text: example.example_de, lang: langShown ? "de" : null,
        translation: { text: value, lang: langShown ? language || shownLang || langShown : null } });
    });
    return {
      headword: { text: `${item.article ? item.article + " " : ""}${item.word}`, lang: langShown ? "de" : null },
      // (19.11.2026) a pack language: the German headword and part of speech in German (lang), not in the reference's language
      pos: { text: item.parts_of_speech?.join(" / ") || POS[item.type] || item.type, lang: langShown ? "de" : null },
      lang, blocks, pronounReference: null,
      // Expressions are not added to Wortschatz (user 22.10), nor from Meine Wörter (the list adds words).
      add: item.type !== "Ausdruck" && !list
    };
  }

  // 10.11 (Alena): one card for a form of two kinds (mir — personal and reflexive): the word once, its kinds on one line,
  // then a part per kind under its own title — not two cards one under the other.
  function pronouns(cards) {
    const seen = new Set(), shown = [];
    for (const entry of cards) { if (seen.has(entry.group)) continue; seen.add(entry.group); shown.push({ ...entry, more: false }); }
    if (shown.length > 1) {
      const kinds = [...new Set(shown.map(s => s.card.pos?.text).filter(Boolean))];
      if (shown[0].card.pos) shown[0].card = { ...shown[0].card, pos: { ...shown[0].card.pos, text: kinds.join(" · ") } };
      for (const s of shown.slice(1)) { s.more = true; s.card = { ...s.card, headword: null, pos: null }; }
    }
    return shown;
  }

  // G57 step 2: the pager of a word of parts — «Bauch · 1 / 2»; two cards of one word (treten «ступать» / «пинать»): the
  // first meaning tells them apart.
  function pager(parts, index, translate) {
    const item = parts[index];
    const twin = parts.some((other, i) => i !== index && other.word === item.word);
    const meaning = twin ? String(translate(item) || "").split(";")[0].trim() : "";
    return { place: `${item.word}${meaning ? ` (${meaning})` : ""} · ${index + 1} / ${parts.length}`, prev: index > 0, next: index < parts.length - 1 };
  }

  root.BibliothekReferenceModel = Object.freeze({ card, pronouns, pager, usageNote });
})(typeof window !== "undefined" ? window : globalThis);
