/* Bibliothek · the reader between a tap and the popup, without a page (22.12.2026, design chat; the native chat's task, advisor 22.12).
   In:  the paragraph and the tapped place, the resolver's answer, the reader's own choices (a variant, «ещё N значений»).
   Out: what the popup shows, as data — word, grammar, meanings, the variants, the source, whether there is a reference, the words lit.
   bibliothek.js draws it; dev/bibliothek/tools/reference/reader-port.cjs (and the app, JavaScriptCore) run this file as it is.
   Nothing of the page: no document, no storage. Needs window.BibliothekLemmaResolver (L), BibliothekMeaningDisplay (display) and
   BibliothekPronounReference (reference). The resolver, meaning-display.js and the look of the site are not changed by it.

   API (window.BibliothekReaderModel):
     isReadingWord(token)                     a segment of readerSegments() that is a word to tap (wrapParagraph)
     readingWords(L, paragraph)               [{ t, off }] — the reading words of a paragraph and their offsets in it
     tapContext(L, paragraph, offset, word)   { sentence, tokenOffset } — the sentence the resolver gets for a tap (chooseWord)
     linkedReflexive(resolution)              the candidate of the reflexive verb the tapped pronoun belongs to, or undefined
     open(resolution, { word, match, restored })
                                              the popup's state after the resolver: the pronoun summary or a card, the variant
                                              chosen (restored — one the reader chose earlier at this place). Sets resolution.selected
                                              as the reader did (the restored one, or the first pronoun card of a summary).
     choose(state, candidate)                 the reader chose a variant
     view(state, options)                     what to show: options = { lang (interface: ru / en), cardLang (the popup's language,
                                              a pack language included), T, findEntry, expanded: { main, lines: Set, parts: Set },
                                              notesShown, packSource — the name of a pack language's dictionary, manifest) }
     activeSpans(candidate, override)         the spans lit with the tapped word (override from view().spans)
     isActive(spans, offset, text)            is a reading word (offset in the resolver's sentence) one of them
     moreLabel(T, n)                          «ещё N значений» / «N more meanings»
*/
(function (root) {
  "use strict";

  // («Астронавт», 17.11) ʼ (U+02BC) is a letter by Unicode, but here it is the apostrophe — a segment that starts with it is no word
  const isReadingWord = token => /^(?!ʼ)[\p{L}\p{M}]/u.test(token);

  function readingWords(L, paragraph) {
    const words = [];
    let off = 0;
    for (const t of L.readerSegments(paragraph)) {
      if (isReadingWord(t)) words.push({ t, off });
      off += t.length;
    }
    return words;
  }

  // The sentence around the tap and the offset inside it. L40 / P8 (26.10.2026): a cut after an abbreviation (von Dr. | med.,
  // z. | B.) is no sentence end — the next segment is joined. A calendar ordinal may split "zum 1. Januar" at its dot: only this
  // tapped contraction and a confirmed local date are extended.
  function tapContext(L, paragraph, offset, word) {
    let sentence = paragraph, tokenOffset = offset;
    if (typeof Intl.Segmenter !== "function") return { sentence, tokenOffset };
    const segments = [];
    for (const part of new Intl.Segmenter("de", { granularity: "sentence" }).segment(sentence)) {
      const last = segments[segments.length - 1];
      if (last && L.abbreviationEnd(last.segment, part.segment)) last.segment += part.segment;
      else segments.push({ index: part.index, segment: part.segment });
    }
    for (const [index, part] of segments.entries()) {
      if (part.index <= offset && offset < part.index + part.segment.length) {
        let text = part.segment;
        const dateLength = L.calendarDateLength(word, sentence.slice(offset + word.length));
        const dateEnd = offset + word.length + dateLength;
        if (dateLength) for (let next = index + 1; next < segments.length && part.index + text.length < dateEnd; next++) text += segments[next].segment;
        sentence = text.trim();
        tokenOffset = offset - part.index - (text.length - text.trimStart().length);
        break;
      }
    }
    return { sentence, tokenOffset };
  }

  const display = () => root.BibliothekMeaningDisplay;
  const reference = () => root.BibliothekPronounReference;
  const linkedReflexive = resolution => resolution.candidates.find(c => c.construction?.id === "reflexive-verb");

  function open(resolution, { word, match, restored = null }) {
    const isPronoun = reference().isPronoun;
    if (restored) resolution.selected = restored;
    // B58 (advisor 7.12): a place the resolver found no card for by its form — formNotFound: er glued to digits, der 6er — takes no
    // pronoun record of the bare word either: «не найдено», not «er — он»
    const pronounCandidates = [...resolution.candidates, ...(resolution.formNotFound ? [] : match(word))].filter(isPronoun)
      .filter((candidate, index, all) => all.findIndex(other => other.dictionaryId === candidate.dictionaryId) === index);
    // G65 (24.10.2026): a pronoun record whose recorded construction was found (was für ein) shows that construction (or the choice
    // between it and the word's own reading, split_choice), not the summary. (L15 step 4, reference F12-B5j: uns of lass uns — the
    // card of wir «нас» in the lassen group, not the summary)
    const showPronounSummary = pronounCandidates.length > 0 &&
      !resolution.candidates.some(c => ["recorded-construction", "lassen-infinitive"].includes(c.construction?.id)) &&
      (isPronoun(resolution.selected) || !resolution.selected && !resolution.candidates.some(c => c.pos === "article"));
    // G34 (21.10.2026): what the resolver itself chose — pronounCandidates[0] below is only a heading fallback.
    const resolverChosePronoun = isPronoun(resolution.selected);
    if (showPronounSummary && !isPronoun(resolution.selected)) resolution.selected = pronounCandidates[0];
    return {
      resolution, word, pronounCandidates, resolverChosePronoun, showPronounSummary,
      linkedReflexive: linkedReflexive(resolution),
      selected: resolution.selected,
      // A reading the reader chose (now or earlier) is shown as established, tentative or not.
      userConfirmed: !!restored,
      // G57 (user 24.10.2026): no bookmark while no variant is chosen (it would save a word without a meaning); a summary is chosen
      ambiguous: resolution.status === "ambiguous" && !resolution.selected && !showPronounSummary,
      // the «Другие значения» list starts open while nothing is chosen
      alternativesOpen: !resolution.selected
    };
  }

  function choose(state, candidate) {
    state.showPronounSummary = reference().isPronoun(candidate) && candidate?.construction?.id !== "recorded-construction";
    state.ambiguous = false;
    state.selected = candidate;
    state.userConfirmed = true;
    state.alternativesOpen = false;
    return state;
  }

  const moreLabel = (T, n) => T("{0} more {0|meaning|meanings}", "ещё {0} {0|значение|значения|значений}", n);

  // The card of a pronoun summary (reference 4.3): heading, grammar, the meanings of the pronoun's cards in the popup's language.
  function pronounModel(state, { lang, cardLang, pronounLink }) {
    const { resolution, word, pronounCandidates, resolverChosePronoun, userConfirmed, selected: candidate } = state;
    const D = display(), isPronoun = reference().isPronoun;
    // A possessive established before its noun (mein Buch) is that card alone (reference 4.3, A4).
    // G34 (21.10.2026): ihr before a noun is «её / их / Ваш» unless the resolver chose one card (Ihre mid-sentence → Ваш);
    // the fallback heading card is not a choice (it narrowed every ihre Sprüche to «её»).
    const possessiveRow = resolution.evidence === "possessive-before-noun";
    const possessives = pronounCandidates.filter(c => D.partOfSpeech(c) === "Possessivpronomen");
    // G50 step 2 (28.10.2026, reference F12-G13a / b, U-H22): der / die / das whose role the resolver established (B15, G50 —
    // the demonstrative «тот», das «это» via its form translation, or the relative «который») is that card alone, not the summary.
    // F12-G37b (14.11.2026): ihr the resolver read as the address «вы» (ihr lieben Kinder, ihr Herren — rule ihr-address) is that card alone too.
    const ihrAddress = resolverChosePronoun && resolution.decision?.rule === "ihr-address" && resolution.selected?.dictionaryId === "pronoun-007";
    const roleChosen = resolverChosePronoun && resolution.decision?.rule === "der-pronoun-role" && ["pronoun-037", "pronoun-038"].includes(resolution.selected?.dictionaryId) || ihrAddress;
    const shown = (userConfirmed || roleChosen || possessiveRow && resolverChosePronoun && resolution.selected === candidate) && isPronoun(candidate) ? [candidate] :
      possessiveRow && possessives.length ? possessives : pronounCandidates;
    const types = [...new Set(shown.map(c => D.partOfSpeech(c)))];
    const use = pronounLink ? "Reflexiv" : "";
    // Grimm rest (3) (advisor 14.11): a pronoun contracted with es (mir’s, dir’s, sich’s) — the meanings of the pronoun form itself
    // (mir «мне / себе», as on mir alone) and « + это». Not ihr’s (вы / ей — as before).
    const esStem = candidate?.contraction?.kind === "es" && /^(?:mir|dir|mich|dich|sich|uns|euch)$/iu.test(candidate.contraction.parts?.[0] || "") && candidate.contraction.parts[0] || "";
    // (Ч4) the summary in the popup's language: a pack language reads its texts (pack card texts, reader.json) — a value with its
    // language, so the line is marked with the language it is in
    const pick = value => value?.[cardLang] ? [value[cardLang], cardLang] : [value?.[lang] || "", lang];
    // Grimm rest (4) (advisor 14.11): a pronoun line the resolver set for this place («здесь: (тот,) кто» — the free relative wer)
    // is that card alone with its line and label.
    const pronounLine = resolverChosePronoun && resolution.selected === candidate && ["modal-particle", "pronoun-line"].includes(candidate?.construction?.id) && pick(candidate.translation)[0] ? candidate : null;
    // the address card's own translation without its note: «вы (к нескольким людям на «ты»)» → «вы»
    const packOwn = cardLang !== lang && candidate?.packItem?.[cardLang]?.[`translation_${cardLang}`];
    const ownText = packOwn ? [packOwn, cardLang] : [candidate?.item?.[`translation_${lang}`], lang];
    const roleText = roleChosen && pick(candidate.formTranslation);
    const summary = () => {
      const line = reference().summary(roleChosen ? [candidate] : possessiveRow ? shown : pronounCandidates, roleChosen ? word : esStem || word, cardLang, !roleChosen && !!esStem);
      return [line.text, line.language];
    };
    const [values, valuesLanguage] = pronounLine ? pick(pronounLine.translation) : ihrAddress ? [String(ownText[0] || "").replace(/\s*\(.*$/u, ""), ownText[1]] :
      roleText?.[0] ? roleText : summary();
    // (the line and its note in one language — review C Ч4: the note follows the line; «no translation» — the language it came in)
    const noText = values ? "" : D.text(D.NO_TRANSLATION, cardLang);
    const lineLanguage = values ? valuesLanguage : noText && noText !== D.NO_TRANSLATION[lang] ? cardLang : lang;
    // (advisor 17.11) an English line in a pack language — with the pack's mark «English: », as a card
    const shownText = values && valuesLanguage === "en" && cardLang !== lang ? `${D.englishMark?.(cardLang) || ""}${values}` : values;
    return {
      heading: candidate?.contraction ? D.contractionHeading(candidate.contraction) : word,
      grammar: [pronounLine?.posLabel || (pronounLink ? "Pronomen" : types.length === 1 ? types[0] : "Pronomen"), use].filter(Boolean).join(" · "),
      text: shownText || noText, textLanguage: lineLanguage,
      spans: pronounLink ? [pronounLink.verb, pronounLink.pronoun, ...(pronounLink.prefix ? [pronounLink.prefix] : [])] : null,
      helpEntry: candidate?.item || null,
      // A5: «здесь: друг друга» / «себя или друг друга» under the meaning.
      note: pronounLink?.interpretation ? D.text(pronounLink.note, lineLanguage) || "" : ""
    };
  }

  // No card: the choice window (the list of cards alone, without a «choose» line — G57), the dictionary error, the English meanings
  // of an unresolved word, «not found». (19.11.2026) a pack language: «not found» in the pack (its line of reader.json; none —
  // English), the English meanings after the pack's mark.
  function emptyModel(state, { lang, cardLang, T }) {
    const { resolution, word } = state, D = display();
    const packShown = cardLang !== lang ? cardLang : "";
    const notFound = packShown ? D.text(D.NO_TRANSLATION, packShown) : D.NO_TRANSLATION[lang];
    const unresolved = !resolution.candidates.length && !resolution.error && resolution.unresolvedMeanings.length > 0;
    return {
      heading: word, grammar: "", spans: null, helpEntry: null,
      textLanguage: !packShown || resolution.candidates.length || resolution.error ? lang : unresolved ? "en" : notFound !== D.NO_TRANSLATION[lang] ? packShown : lang,
      text: resolution.candidates.length ? "" :
        resolution.error ? T("The dictionary could not be loaded. Please try again.", "Не удалось загрузить словарь. Попробуй ещё раз.") :
        resolution.unresolvedMeanings.length ? `${lang === "ru" ? "английский: " : packShown ? D.englishMark?.(packShown) || "" : ""}${resolution.unresolvedMeanings.join("; ")}` : notFound
    };
  }

  function view(state, { lang, cardLang, T, findEntry, expanded = {}, notesShown = false, packSource = "" }) {
    const { resolution, word, showPronounSummary, linkedReflexive: reflexive, userConfirmed, selected: candidate } = state;
    const D = display(), isPronoun = reference().isPronoun;
    const expandedMain = !!expanded.main, lines = expanded.lines || new Set(), parts = expanded.parts || new Set();
    const referencePronoun = showPronounSummary;
    // Reflexive link of the tapped pronoun: shown only when the resolver confirmed it.
    const pronounLink = referencePronoun && reflexive?.construction && reflexive.construction.confidence !== "tentative" && !reflexive.reflexiveUnconfirmed &&
      reflexive.construction.verb && reflexive.construction.pronoun ? reflexive.construction : null;
    // the window of a word's splits with a whole record of the word in this language (Festspielhaus «театр…» in Russian): the record is shown,
    // as for a word nothing splits, and no window — the resolver's choice stays as it is for the other languages
    const wholeOfSplits = !candidate && resolution.evidence === "word-formation-ways" && !!D.wholeCard?.(resolution, word, lang);
    let model;
    if (referencePronoun) model = pronounModel(state, { lang, cardLang, pronounLink });
    else if (candidate) model = D.card(resolution, candidate, { word, language: cardLang, lookup: findEntry, confirmed: userConfirmed });
    // (advisor + user 10.11) a whole Russian record of a word nothing else knows (Russian interface only); so too a word the resolver reads
    // only as the window of its splits (wholeOfSplits)
    else if ((!resolution.candidates.length || wholeOfSplits) && D.wholeCard?.(resolution, word, lang)) model = D.wholeCard(resolution, word, lang);
    else model = emptyModel(state, { lang, cardLang, T });
    // G57 (user 24.10.2026): «ещё N значений» opens the hidden meanings here, in the popup (the card, one line of a card of parts,
    // one part of «состав»); the full card is asked only while something is open
    const full = (expandedMain || lines.size || parts.size) && candidate && !referencePronoun
      ? D.card(resolution, candidate, { word, language: cardLang, lookup: findEntry, confirmed: userConfirmed, all: true }) : null;
    const shown = expandedMain && full && !model.lines ? full : model;
    // G48 (23.10.2026): a word explained by its parts — every part on a line of its own, each with its own «ещё N значений»
    const partLines = model.lines ? model.lines.map((line, index) => {
      const open = !!(lines.has(index) && full?.lines?.[index]);
      const now = open ? full.lines[index] : line;
      return { text: now.text, language: now.language, more: line.more, open };
    }) : null;
    // (advisor 06.11) «состав»: an external word known only in English — its parts, one small line, a part with more meanings opens in it
    const composition = model.composition ? {
      prefix: model.composition.prefix,
      lines: model.composition.lines.map((line, index) => {
        const open = !!(parts.has(index) && full?.composition?.lines?.[index]);
        return { text: open ? full.composition.lines[index].text : line.text, more: line.more, open };
      })
    } : null;
    const helpEntry = model.helpEntry || null;
    const partEntries = model.lines ? model.lines.map(l => l.helpEntry).filter((e, i, all) => e && all.findIndex(o => o?.id === e.id) === i) : [];
    // the variants («Другие значения»): each a small card, as it would read once chosen (reference, section 2)
    const displayed = wholeOfSplits ? [] : D.alternatives(resolution, candidate, cardLang).filter(row => !showPronounSummary || !isPronoun(row.candidate));
    const choices = displayed.map(({ candidate: c, text, language, segments }) => {
      const card = D.card(resolution, c, { word, language: cardLang, lookup: findEntry, confirmed: true, row: true });
      // (Ч4, advisor 17.11) an English row: «английский: » (ru), the pack's mark «English: » (a pack language) — as the card
      const englishRow = language === "en" ? lang === "ru" ? "английский: " : cardLang !== lang ? D.englishMark?.(cardLang) || "" : "" : "";
      // G57: more meanings are only named here («ещё N значений», not a button) — the number the chosen card shows
      const hidden = card.lines ? card.lines.reduce((sum, l) => sum + (l.more || 0), 0) : card.more || 0;
      return {
        candidate: c, heading: card.heading, grammar: card.grammar,
        text: card.derived ? card.text : `${englishRow}${text}`, textLanguage: card.derived ? card.textLanguage : language,
        segments: segments && !card.derived ? segments : null, segmentPrefix: englishRow,
        more: hidden, moreText: hidden > 0 ? moreLabel(T, hidden) : ""
      };
    });
    // the external dictionary's mark: by the main card, or under the variants when only they use it
    const mainUsesExternal = candidate?.source === "fallback" ||
      !candidate && !resolution.candidates.length && !!resolution.unresolvedMeanings.length || notesShown;
    const alternativesUseExternal = displayed.some(row => row.candidate.source === "fallback");
    // the articles of the dictionaries the shown texts come from: the Russian Wiktionary (ru) and a pack language's own dictionary
    // (Ч6б, by the source of the record: candidate.packTranslation; the name from the pack manifest, packSource)
    const shownCandidates = [candidate, ...displayed.map(row => row.candidate)];
    return {
      model, shown, heading: model.heading, grammar: model.grammar, textLanguage: model.textLanguage,
      segments: shown.segments || null, segmentPrefix: shown.segmentPrefix, text: shown.text,
      lines: partLines, composition, note: model.note || "",
      more: !model.lines && model.more > 0 ? { count: model.more, open: expandedMain } : null,
      pronounSummary: referencePronoun, pronouns: referencePronoun ? state.pronounCandidates : [],
      linkedVerb: referencePronoun && reflexive ? { candidate: reflexive, text: `${T("Linked verb", "Связанный глагол")}: ${reflexive.lemma}` } : null,
      helpEntry, partEntries,
      help: { shown: !!(helpEntry || partEntries.length), text: referencePronoun ? T("Pronoun reference", "Справка о местоимениях") : T("Dictionary details", "Словарная справка") },
      // the words lit with the tapped one (links chat, advisor 15.11: a window keeps the chain of its verb — resolver windowChain)
      spans: referencePronoun || candidate?.construction || candidate?.prepositionLink || candidate?.compound ? model.spans : !candidate && resolution.chain ? resolution.chain.spans : undefined,
      bookmark: !state.ambiguous || wholeOfSplits,
      alternatives: { rows: choices, choosing: state.ambiguous, closed: referencePronoun },
      source: { shown: mainUsesExternal || alternativesUseExternal, byCard: mainUsesExternal },
      articles: {
        russian: lang === "ru" ? uniqueBy(shownCandidates.flatMap(c => c?.russianTranslation?.entries || []), e => e.sourceUrl)
          .map(e => ({ href: e.sourceUrl, text: `${e.word} · Русский Викисловарь ↗` })) : [],
        pack: (packName => !packName ? [] : uniqueBy(shownCandidates.flatMap(c => c?.translation?.[cardLang] ? c.packTranslation?.entries || [] : [])
          .filter(e => typeof e.sourceUrl === "string" && /^https:\/\//u.test(e.sourceUrl)), e => e.sourceUrl)
          .map(e => ({ href: e.sourceUrl, text: `${e.word} · ${packName} ↗`, lang: cardLang })))(cardLang !== "en" && cardLang !== "ru" ? packSource : "")
      }
    };
  }
  const uniqueBy = (list, key) => { const seen = new Set(); return list.filter(x => !seen.has(key(x)) && seen.add(key(x))); };

  // spans: undefined = the candidate's own links; null = only the tapped word.
  const activeSpans = (candidate, override) => override !== undefined ? override :
    candidate?.construction?.spans || candidate?.nounPhrase?.[0]?.spans || candidate?.nounArticleLink?.spans;
  // (chat of the reference 20.11: a span of a hyphenated word — S-Bahn, Ampel-Regierung — covers all its reading words)
  const isActive = (spans, offset, text) => !!spans && spans.some(part => part.start === offset && part.text === text ||
    /^[^\s]*[-‐‑][^\s]*$/u.test(part.text) && part.start <= offset && offset + text.length <= part.end);

  root.BibliothekReaderModel = Object.freeze({ isReadingWord, readingWords, tapContext, linkedReflexive, open, choose, view, activeSpans, isActive, moreLabel });
})(typeof window !== "undefined" ? window : globalThis);
