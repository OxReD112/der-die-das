/* Translation enrichment only: never creates or ranks lemma candidates. */
(() => {
  "use strict";
  // 07.11.2026: versioned data files go through the reader's data cache (resolver/data-cache.js); without it — plain fetch
  const dataFetch = (input, options) => (typeof window !== "undefined" && window.BibliothekDataCache ? window.BibliothekDataCache.fetch(input, options) : fetch(input, options));
  let diagnosticPending = null;
  function observePending(pending) {
    if (typeof window.BibliothekAnalysisDiagnostics !== 'function') return;
    diagnosticPending ||= new WeakSet();
    diagnosticPending.add(pending);
    pending.then(() => diagnosticPending.delete(pending), () => diagnosticPending.delete(pending));
  }
  const cacheState = (cache, key) => !cache.has(key) ? 'miss'
    : diagnosticPending?.has(cache.get(key)) ? 'pending' : 'hit';
  function observe(type, detail = {}) {
    const sink = window.BibliothekAnalysisDiagnostics;
    if (typeof sink !== 'function') return;
    try { sink({component:'russian',type,
      time:typeof performance !== 'undefined' ? performance.now() : Date.now(),...detail}); } catch (_) {}
  }

  const base = new URL("../../open%20data/dictionary-de-ru-json/", document.currentScript.src);
  // Whole words of the Russian dictionary that the English one has no record of (speed chat 10.11.2026, advisor + user;
  // claude/RU_DICT_IN_PARSING_COST_2026-11-10_RU.md): a Bloom filter, dev/bibliothek/scripts/build-ru-whole-words.cjs.
  // hasWhole(word, language) -> Promise<boolean>: «maybe» — the Russian record may then be asked (lookup); false — surely
  // not. Only the Russian interface: for another language false, and nothing is downloaded. The file (~73 KB gzip) is read
  // once, at the first question. No reader code asks it yet (the second resolver chat decides where).
  const wholeWordsUrl = new URL("data/ru-whole-words.json?v=20261221-ru-gloss-cleanup-1", document.currentScript.src);
  let wholeWords = null;
  // Version in the data addresses (26.10.2026): the reader's data cache (bibliothek/dictionary-cache-sw.js) keeps a
  // versioned file for good — a changed part or manifest needs a new version here (dev/bibliothek/tools/data-versions.json).
  const version = "1024-5";
  // D19 (16.10.2026): bounded like the parts in fallback-dictionary.js; an
  // evicted part is requested again when needed (same file, same result).
  const partLimit = 60;
  function keepPart(key, value) {
    cache.delete(key); cache.set(key, value);
    while (cache.size > partLimit) cache.delete(cache.keys().next().value);
    return value;
  }
  const cache = new Map();
  const posAliases = {Verb:"verb",Nomen:"noun",Adjektiv:"adj",Adverb:"adv",Pronomen:"pron",Konjunktion:"conj",
    adjective:"adj",adverb:"adv",pronoun:"pron",conjunction:"conj"};
  const posOf = value => posAliases[value] || value;
  const partition = word => {
    let hash = 2166136261;
    for (const byte of new TextEncoder().encode(word)) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return hash & 1023;
  };
  async function records(word) {
    const index = partition(word);
    observe('partition-cache', {cache:'russian',key:index,word,state:cacheState(cache,index),size:cache.size});
    if (!cache.has(index)) {
      const request = dataFetch(new URL(`parts/${String(index).padStart(4,"0")}.json?v=${version}`,base))
        .then(response => {
          if (!response.ok) throw new Error("Russian translations unavailable");
          return response.json();
        }).then(data => {
          if (data.format_version !== 1 || data.partition !== index || !data.records || typeof data.records !== "object")
            throw new Error("Invalid Russian translation partition");
          return data.records;
        }).catch(error => { if (cache.get(index) === request) cache.delete(index); throw error; });
      observePending(request);
      keepPart(index,request);
    } else keepPart(index,cache.get(index));
    const data = await cache.get(index);
    return Object.prototype.hasOwnProperty.call(data,word) ? data[word] : [];
  }
  // G45 (22.10.2026, user): parts of a Russian translation never shown (Dirne «проститутка» — Grimm's Dirne is «девушка»);
  // the same data file as the external hidden senses. Without the list every translation is shown as before.
  const hiddenUrl = new URL("data/fallback-hidden-senses.json?v=20261212-bille-1", document.currentScript.src);
  let hiddenPromise = null;
  function hiddenParts() {
    if (!hiddenPromise) hiddenPromise = dataFetch(hiddenUrl).then(r => { if (!r.ok) throw new Error("Hidden sense list unavailable"); return r.json(); })
      .then(d => new Map((Array.isArray(d?.ru_entries) ? d.ru_entries : [])
        .filter(r => Array.isArray(r) && r.slice(0,3).every(v => typeof v === "string"))
        .map(([w,pos,part]) => [`${w}\u0000${pos}\u0000${part.trim()}`,true])))
      .catch(() => { hiddenPromise = null; return new Map(); });
    return hiddenPromise;
  }
  const withoutHiddenParts = (gloss, word, pos, hidden) => !hidden.size ? gloss :
    gloss.split(";").filter(part => !hidden.has(`${word}\u0000${pos}\u0000${part.trim()}`)).join(";").trim();
  // Review 22.10: the source cut stops at the first word it does not know (исч. и неисч. пепел, перен., разг., часто ирон. ангел,
  // поэт., тж. пренебр. музыкант). The rest of a leading run of label abbreviations (manifest labels.codes) with the
  // connectors и / или / тж. / часто / особ. is cut here too; its known labels join the sense's codes.
  let abbreviationsPromise = null;
  function abbreviations() {
    if (!abbreviationsPromise) abbreviationsPromise = dataFetch(new URL(`manifest.json?v=${version}`, base)).then(r => { if (!r.ok) throw new Error("manifest"); return r.json(); })
      .then(m => { const codes = m?.labels?.codes || {}, all = new Map(Object.values(codes).flatMap(group => Object.entries(group)));
        // the first abbreviation of each domain code — the card shows domains the resolver has no table for (сексол., карт.)
        all.domains = {}; for (const [abbr,code] of Object.entries(codes.domain || {})) if (!(code in all.domains)) all.domains[code] = abbr;
        return all; })
      .catch(() => { abbreviationsPromise = null; return new Map(); });
    return abbreviationsPromise;
  }
  const CONNECTORS = new Set(["и","или","тж.","также","часто","особ.","в","обычно"]);
  function cutLeadingLabels(text, known) {
    let rest = text, codes = [];
    for (;;) {
      const m = /^([^\s,]+(?:\s(?:ч\.|ед\. ч\.|мн\. ч\.))?)[,\s]+/u.exec(rest);
      if (!m) break;
      const word = m[1], code = known.get(word);
      if (code) { codes.push(code); rest = rest.slice(m[0].length); continue; }
      // a connector counts only when a known abbreviation follows it (в особ. южн. stays: «южн.» is unknown)
      const linking = w => CONNECTORS.has(w) || /^\([^()]*\)$/u.test(w);
      if (linking(word)) {
        // a run of connectors / bracketed notes counts only when a known abbreviation ends it (в особ. южн. stays)
        let ahead = rest.slice(m[0].length), next;
        while ((next = /^([^\s,]+)[,\s]+/u.exec(ahead)) && linking(next[1])) ahead = ahead.slice(next[0].length);
        if (next && known.has(next[1])) { rest = ahead; continue; }
      }
      break;
    }
    return rest.trim() && rest !== text ? {text:rest.trim(), codes} : {text, codes:[]};
  }
  // Our own Russian words (06.12.2026, Alena + advisor; as lang/<code>/own-words of the packs): data/own-words-ru.json
  // {format_version: 1, words: [{word, pos, text} | {word, pos, skip}]} — our translation of a word of the external dictionary
  // (the word with that part of speech is in Kaikki: dev/lang/check-own-words-ru.cjs) the Russian Wiktionary does not know or
  // translates badly. Asked before the Russian dictionary (lookup) — also for a part of a compound (parsing), so it also
  // replaces a Wiktionary text. No source link. Read once; missing or broken — no own words (as before), asked again a minute later.
  const ownWordsUrl = new URL("data/own-words-ru.json?v=202612220748-ru-own-supp1b", document.currentScript.src);
  let ownWordsFile = null, ownWordsFailedAt = -Infinity;
  function ownWords() {
    if (!ownWordsFile && Date.now() - ownWordsFailedAt < 60000) return Promise.resolve(new Map());
    if (!ownWordsFile) ownWordsFile = dataFetch(ownWordsUrl).then(r => { if (!r.ok) throw new Error("Own words unavailable"); return r.json(); })
      .then(data => {
        if (data?.format_version !== 1 || !Array.isArray(data.words)) throw new Error("Invalid own words");
        // word + pos -> {plain: the row without a gender, byGender: {m|f|n: the row of that gender}}
        const map = new Map();
        for (const row of data.words) if (row && typeof row.word === "string" && typeof row.pos === "string" && typeof row.text === "string" && row.text.trim()) {
          const key = `${row.word.normalize("NFC").toLowerCase()}\u0000${posOf(row.pos)}`, own = {word:row.word, text:row.text.trim()};
          const slot = map.get(key) || {plain:null, byGender:{}};
          if (Array.isArray(row.gender) && row.gender.length) for (const g of row.gender) slot.byGender[g] = own; else slot.plain = own;
          map.set(key, slot);
        }
        return map;
      })
      .catch(() => { ownWordsFile = null; ownWordsFailedAt = Date.now(); return new Map(); });
    return ownWordsFile;
  }
  // The own word as a lookup result: its meanings (split at «;» outside brackets); those naming «sich» are the «sich X» ones
  // (reflexive marks «opt», kept without sich too) — the popup shows them for ich klinke mich aus, as for a dictionary verb
  // A word may have a row per gender (der Golf «залив», das Golf «гольф») and one without a gender: the row of the gender the
  // resolver chose by the determiner (genderChoice), else the row without a gender (also for a word with no choice: a plural, a
  // part of a compound), else none — the dictionary's records
  async function ownWord(word, pos, gender = null) {
    const slot = (await ownWords()).get(`${word.normalize("NFC").toLowerCase()}\u0000${pos}`);
    const row = slot && (gender && slot.byGender[gender] || slot.plain);
    if (!row) return null;
    const meanings = [];
    let depth = 0, current = "";
    for (const ch of row.text) {
      if (ch === "(") depth++;
      if (ch === ")") depth = Math.max(0, depth - 1);
      if (ch === ";" && !depth) { if (current.trim()) meanings.push(current.trim()); current = ""; } else current += ch;
    }
    if (current.trim()) meanings.push(current.trim());
    const reflexive = Object.fromEntries(meanings.filter(m => /(^|[\s(])sich\s/u.test(m)).map(m => [m, "opt"]));
    return {language:"ru", source:"", own:true, entries:[{word:row.word, pos, senses:[{glosses:meanings}], shown:meanings}], meanings,
      ...(Object.keys(reflexive).length ? {reflexive} : {})};
  }
  // (advisor 16.12, variant (c)) {parsing:true}: a question of the resolver that decides by the answer (the choice of a compound split, a
  // reflexive reading) — the records of the German Wiktionary supplement (source de.wiktionary) are not read; the cards are chosen by
  // our dictionary and the English one only (principle 4). Every other question (the text of a card, a whole word) reads them.
  async function lookup(lemma, partOfSpeech, {parsing = false} = {}) {
    const word = String(lemma || "").normalize("NFC").trim(), pos = posOf(partOfSpeech);
    if (!word || !pos) return null;
    const own = await ownWord(word, pos);
    if (own) return own;
    // English noun keys are often lowercase. Only nouns may use an initial
    // capital alias; never casefold the entire Russian dictionary or merge POS.
    const spellings = [...new Set(pos === "noun"
      // (19.11, the list «нет русского перевода»: U-boot of the English dictionary is U-Boot of the Russian one — each part of a hyphened
      // noun with its capital, after the plain spellings)
      ? [word.charAt(0).toUpperCase() + word.slice(1),word,...(word.includes("-") ? [word.split("-").map(p => p.charAt(0).toUpperCase() + p.slice(1)).join("-")] : [])]
      : [word,word.toLowerCase()])];
    for (const spelling of spellings) {
      const matched = (await records(spelling)).filter(row => row.word === spelling && row.pos === pos && !(parsing && row.source === "de.wiktionary"));
      const hidden = matched.length ? await hiddenParts() : new Map();
      const known = matched.some(row => row.senses.some(s => Array.isArray(s.labels) && s.labels.length)) ? await abbreviations() : new Map();
      // G45 (2), reference 2.A (user 22.10): a label at the start of a gloss (G17, a706d75: [gloss index, cut, codes]) is shown
      // apart from the text. The stored translation keeps the source gloss (derived lines, der/die pairs, Wortschatz keep
      // their inline label, review 22.10); `shown` is the gloss without its labels for the card, `labels` its codes.
      const labels = {}, shown = [], reflexive = {}, names = new Set();
      // (advisor 22.11, 5ec06d799) the gender of the record (`gender`: ["f"], ["m","n"] — nouns only) and the texts it shows: the resolver's
      // choice by gender (candidate.genderChoice) keeps the records of that gender
      const entries = matched.map(row => { const rowShown = []; const entry = {recordId:row.record_id,word:row.word,pos:row.pos,sourceUrl:row.source_url,
        ...(Array.isArray(row.gender) && row.gender.length ? {gender:row.gender.filter(g => /^[mfn]$/u.test(g))} : {}),
        senses:row.senses.filter(s => s.display_status === "translation" && Array.isArray(s.data?.glosses))
          .map(s => ({senseIndex:s.sense_index,sourceId:s.data.id,glosses:s.data.glosses.map((g,i) => {
              if (typeof g !== "string" || !g.trim()) return "";
              const source = withoutHiddenParts(g,row.word,row.pos,hidden);
              if (!source) return "";
              // 27.10.2026 (reflexive marks, 2f3859a): [gloss index, acc / dat / opt, pattern] — the meaning used with sich
              const rm = (Array.isArray(s.reflexive) ? s.reflexive : []).find(r => Array.isArray(r) && r[0] === i && ["acc","dat","opt"].includes(r[1]));
              if (rm && !(source in reflexive)) reflexive[source] = rm[1];
              const mark = (Array.isArray(s.labels) ? s.labels : []).find(l => Array.isArray(l) && l[0] === i && Number.isInteger(l[1]) && Array.isArray(l[2]));
              const cut = mark && mark[1] > 0 && mark[1] < g.length ? cutLeadingLabels(g.slice(mark[1]).trim(), known) : {text:g, codes:[]};
              const text = withoutHiddenParts(cut.text,row.word,row.pos,hidden);
              if (text) {
                shown.push(text); rowShown.push(text);
                // (advisor 06.11) a sense the source marks as a name (name_like: Runkel «Рункель», a town; Braun «Браун (фамилия)»)
                if (Array.isArray(s.name_like) && s.name_like.length) names.add(text);
                // The first gloss with this text decides (Zunge: «анат. язык» before «кулин. язык» — one key «язык»).
                if (!(text in labels)) labels[text] = mark ? [...new Set([...mark[2],...cut.codes])] : [];
              }
              return source;
            }).filter(Boolean)}))
          .filter(s => s.glosses.length)}; return {...entry,shown:rowShown}; }).filter(row => row.senses.length);
      if (entries.length) {
        const labelled = Object.values(labels).some(codes => codes.length);
        return {language:"ru",source:"Russian Wiktionary / Kaikki.org",entries,
          meanings:[...new Set(entries.flatMap(row => row.senses.flatMap(s => s.glosses)))],
          ...(Object.keys(reflexive).length ? {reflexive} : {}),
          ...(names.size ? {names:[...names]} : {}),
          ...(labelled ? {labels, shown:[...new Set(shown)], domains:known.domains || {}} : {})};
      }
    }
    return null;
  }
  // (advisor 22.11, one choice by gender) the resolver chose the gender of an external noun by its determiner (candidate.genderChoice: m / f /
  // n — die Heide, das Erbe): only the records of that gender, when the records have genders and some of them have it; otherwise all
  function byGender(result, gender, homonyms) {
    if (!result || !/^[mfn]$/u.test(String(gender || "")) || !result.entries.every(e => Array.isArray(e.gender))) return result;
    const kept = result.entries.filter(e => e.gender.includes(gender));
    // (no record of that gender — an der Alster, am Bache: no Russian text; the card shows the English meanings of that gender or
    // «перевод не найден», advisor 22.11 — not the records of the other gender. A record of a gender that has no meanings of its own in
    // the English dictionary is the same word in another gender — den Kehricht, Russian «das Kehricht»: its text stays)
    if (!kept.length) return Array.isArray(homonyms) && !result.entries.some(e => e.gender.some(g => homonyms.includes(g))) ? result : null;
    if (kept.length === result.entries.length) return result;
    const texts = new Set(kept.flatMap(e => e.shown || []));
    return {...result,entries:kept,meanings:[...new Set(kept.flatMap(row => row.senses.flatMap(s => s.glosses)))],genderChoice:gender,
      ...(result.shown ? {shown:result.shown.filter(t => texts.has(t))} : {}),
      ...(result.labels ? {labels:Object.fromEntries(Object.entries(result.labels).filter(([t]) => texts.has(t)))} : {})};
  }
  async function enrich(resolution, language) {
    observe('enrich-start', {language,candidates:resolution.candidates.length});
    if (language !== "ru") {observe('enrich-end', {language});return resolution;}
    const pending = new Map();
    // (advisor 08.11) an abbreviation written in capitals (USA, DDR, UFO, BMW): the Russian dictionary keeps it in capitals
    // (USA «США», DDR «ГДР», UFO «НЛО») as a noun or an abbreviation; the outside record is lowercase (usa, a name or a noun).
    // The Russian line is shown; a name without one stays as before (rule 19.10).
    const form = String(resolution.form || "").normalize("NFC");
    // (not inside a run of words in capitals — KOMMT UND SEHT EUCH DIESE SCHLANGE AN!: the resolver marks it capsRun)
    if (/^[A-ZÄÖÜ]{2,}$/u.test(form) && !resolution.capsRun) await Promise.all(resolution.candidates.filter(c => c.source === "fallback" && !c.translation?.ru &&
        ["noun","name"].includes(String(c.pos || "")) && String(c.lemma || "").toLowerCase() === form.toLowerCase()).map(async candidate => {
      try {
        const result = await lookup(form,"noun") || await lookup(form,"abbrev");
        if (result) {
          candidate.translation = {...candidate.translation,ru:result.meanings.join("; ")};
          candidate.russianTranslation = result;
          candidate.abbreviationRu = true;
          if (result.labels) {
            candidate.meaningLabels = {...(candidate.meaningLabels || {}),ru:result.labels};
            candidate.labelledText = {...(candidate.labelledText || {}),ru:result.shown.join("; ")};
            candidate.labelDomains = result.domains;
          }
        }
      } catch (_) { /* optional */ }
    }));
    // (Alena 20.12, «Перевод у имён») a name of the external dictionary: the Russian dictionary keeps names as nouns with a capital (Russland
    // «Россия») — their glosses go to the name card (nameGlosses; meaning-display.js nameTranslation keeps the glosses of a proper name);
    // its translation.ru stays as it was
    await Promise.all(resolution.candidates.filter(c => c.source === "fallback" && c.pos === "name" && !c.abbreviationRu && !c.nameGlosses?.ru).map(async candidate => {
      const lemma = String(candidate.lemma || "").normalize("NFC").trim();
      try {
        const result = await lookup(lemma.charAt(0).toUpperCase() + lemma.slice(1),"noun");
        if (result) candidate.nameGlosses = {...(candidate.nameGlosses || {}),ru:result.entries.flatMap(e => e.senses.flatMap(s => s.glosses)).map(text => ({text,name:false}))};
      } catch (_) { /* optional: the name stays without a translation */ }
    }));
    await Promise.all(resolution.candidates.filter(c => c.source === "fallback" && !c.translation?.ru).map(async candidate => {
      const key = JSON.stringify([candidate.lemma,posOf(candidate.pos)]);
      if (!pending.has(key)) pending.set(key,lookup(candidate.lemma,candidate.pos));
      try {
        const ownOfGender = /^[mfn]$/u.test(String(candidate.genderChoice || "")) ? await ownWord(String(candidate.lemma || "").normalize("NFC").trim(), posOf(candidate.pos), candidate.genderChoice) : null;
        const result = ownOfGender || byGender(await pending.get(key), candidate.genderChoice, candidate.genderHomonyms);
        if (result) {
          candidate.translation = {...candidate.translation,ru:result.meanings.join("; ")};
          candidate.russianTranslation = result;
          if (result.reflexive) candidate.reflexiveMarks = {...(candidate.reflexiveMarks || {}),ru:result.reflexive};
          if (result.labels) {
            candidate.meaningLabels = {...(candidate.meaningLabels || {}),ru:result.labels};
            candidate.labelledText = {...(candidate.labelledText || {}),ru:result.shown.join("; ")};
            candidate.labelDomains = result.domains;
          }
        }
      } catch (_) {
        // An optional translation failure cannot turn a resolved English word
        // into a lookup failure or alter a saved choice.
        candidate.russianTranslationError = "unavailable";
      }
    }));
    // #20 (advisor 05.11): a nominalized adjective (der / die Alte, etwas Gutes, ein Fremder) shows the Russian record of its
    // -e headword when there is one (Alte «старик; старуха», Gute «добро», Fremde «незнакомец») — the first sense of each
    // record, so neither gender hides the other; without one the card stays «Nomen · aus Adjektiv …».
    await Promise.all(resolution.candidates.filter(c => c.usage?.role === "nominalized" && c.usage.kind === "adjective" && c.usage.general === true && !c.usage.ownHeadword).map(async candidate => {
      const key = JSON.stringify([candidate.lemma,"noun"]);
      if (!pending.has(key)) pending.set(key,lookup(candidate.lemma,"noun"));
      try {
        // A noun of its own with this headword (die Weiche «стрелка; мягкость», die Schwere «тяжесть», der Junge «мальчик»:
        // the English record gives it a fixed article) is another word — etwas Weichem is «something soft», not «мягкость».
        const outside = window.DeutschFallbackDictionary?.lookup ? await window.DeutschFallbackDictionary.lookup(candidate.lemma).catch(() => []) : [];
        if ((outside || []).some(g => !g.kind && /^noun$/iu.test(String(g.pos || "")) && String(g.word || "").toLowerCase() === String(candidate.lemma).toLowerCase() && g.noun?.article)) return;
        const result = await pending.get(key);
        // (advisor 15.12, «Астронавт» D16) a neuter nominalization — the strong -es (Altes, etwas Altes) or the gender the determiner names
        // (das Alte) — takes only the neuter records (das Gute «добро»): a record of a person (der / die Alte «старик; старуха») is another
        // word; without a neuter record the card stays «Nomen · aus Adjektiv alt» — «От alt — старый». A record with no gender stays (Böse
        // «зло», as on main): only a record that names another gender is left out (die Weiße «белизна»).
        const neuter = candidate.usage.gender === "neuter" || /es$/u.test(String(candidate.usage.form || "").normalize("NFC").toLowerCase());
        const entries = result ? result.entries.filter(e => !neuter || !Array.isArray(e.gender) || !e.gender.length || e.gender.includes("n")) : [];
        const ru = [...new Set(entries.map(e => e.senses?.[0]?.glosses?.[0]).filter(Boolean))].join("; ");
        if (ru) candidate.usage = {...candidate.usage,noun:{...(candidate.usage.noun || {lemma:candidate.lemma}),
          translation:{...(candidate.usage.noun?.translation || {}),ru}}};
      } catch (_) { /* optional */ }
    }));
    // 27.10.2026 (reflexive marks): our own verb card without the field `reflexive`, its sich linked but the meaning not proven —
    // the marks of the Russian record of the same verb (the card's own Russian text stays).
    await Promise.all(resolution.candidates.filter(c => c.source !== "fallback" && c.construction?.id === "reflexive-verb" &&
      !c.construction.lexicalSenseConfirmed && !c.item?.reflexive && !c.reflexiveMarks?.ru && /^verb$/iu.test(String(c.pos || ""))).map(async candidate => {
      const base = String(candidate.lemma || "").replace(/^sich\s+/u,""), key = JSON.stringify([base,"verb"]);
      if (!pending.has(key)) pending.set(key,lookup(base,"verb"));
      try { const result = await pending.get(key); if (result?.reflexive) candidate.reflexiveMarks = {...(candidate.reflexiveMarks || {}),ru:result.reflexive}; }
      catch (_) { /* optional */ }
    }));
    // 21.10.2026 (to-do «aus Verb»): a general nominalized infinitive / adjective (das Rieseln, ein Splittern) built
    // from an external base word carries only «субстантивированный инфинитив от «rieseln»» — the base word's Russian
    // meaning is added after the colon, as for a base with a Russian value (meaning-display reads the part after «: »).
    await Promise.all(resolution.candidates.filter(c => c.source === "fallback" && c.usage?.role === "nominalized" && c.usage.general === true &&
      !c.usage.baseDictionaryId && c.usage.base && !/:\s*\S/u.test(String(c.translation?.ru || ""))).map(async candidate => {
      const basePos = candidate.usage.kind === "infinitive" ? "verb" : "adj";
      // The noun's own Russian record first (das Kratzen «скрип»), then the base word.
      const nounKey = JSON.stringify([candidate.lemma,"noun"]), key = JSON.stringify([candidate.usage.base,basePos]);
      if (!pending.has(nounKey)) pending.set(nounKey,lookup(candidate.lemma,"noun"));
      if (!pending.has(key)) pending.set(key,lookup(candidate.usage.base,basePos));
      try {
        const result = await pending.get(nounKey).catch(() => null) || await pending.get(key);
        if (result) {
          const label = String(candidate.translation?.ru || "").replace(/:\s*$/u,"") ||
            (candidate.usage.kind === "infinitive" ? `субстантивированный инфинитив от «${candidate.usage.base}»` : `субстантивированное прилагательное от «${candidate.usage.base}»`);
          candidate.translation = {...candidate.translation,ru:`${label}: ${result.meanings.join("; ")}`};
          candidate.russianTranslation = result;
        }
      } catch (_) { candidate.russianTranslationError = "unavailable"; }
    }));
    // (advisor + user 10.11) a whole Russian record of a word the English dictionary and our cards do not know — instead of a split
    // or «не нашёл», in the Russian interface only. A split keeps its gender and number (the Russian dictionary has neither) and
    // shows the record of its base form (Holzhackers — Holzhacker) of the same part of speech; a name split («Name / Nomen …») too
    // (advisor 9.12: Wolfswurz «аконит», not «Wolf + Wurz»). A word without any reading: the record of the part of speech its spelling allows (a capital — a noun
    // first; lowercase — not a noun). A record whose meanings are all names (Mölln «Мёльн») is not taken.
    const plainMeanings = r => r && r.meanings.filter(m => !(r.names || []).includes(m)).length ? r : null;
    // The whole Russian record of a compound card: the record of its dictionary form — a plural split by its singular, the first parts as
    // written and the last part's lemma (Großkunden — Großkunde, Fließwässer — Fließwasser), not the form in the text; null without one.
    const wholeOf = async candidate => {
      const f = candidate.formation, last = f.parts?.at(-1), pos = posOf(f.pos);
      const plain = String(f.lemma || ""), surface = String(last?.surface || "");
      const word = f.number === "plural" && last?.lemma && surface && plain.toLowerCase().endsWith(surface.toLowerCase())
        ? plain.slice(0, plain.length - surface.length) + String(last.lemma).toLowerCase() : plain;
      // (a last part declined like an adjective: the record of the base in -e or of its strong form in -er — Tabellenletzter)
      for (const spelling of f.adjectivalHead && word ? [word, word + "r"] : [word]) {
        try {
          if (!spelling || !["noun","adj","verb"].includes(pos) || !(await hasWhole(spelling,"ru"))) continue;
          const result = plainMeanings(await lookup(spelling,pos));
          if (result) return {word:spelling,pos:f.pos,meanings:result.meanings,result};
        } catch (_) { /* the next spelling */ }
      }
      return null;
    };
    // the window of a word's splits (Volksfest + Platz / Volk(s) + Festplatz; evidence word-formation-ways): the choice of the splits is the
    // same in every language — the Russian interface only shows the whole Russian record of the word, when there is one (Festspielhaus
    // «театр…»), instead of the window (reader-model); its cards keep their parts
    const splitWindow = resolution.evidence === "word-formation-ways" && !resolution.selected;
    // (only one whole word for every split: Herbstzeitlose from Herbst + Zeitlosen and Herbstzeit + Lose alike; else the window stays)
    if (splitWindow && !resolution.wholeRu && resolution.candidates.every(c => c.formation)) {
      const wholes = await Promise.all(resolution.candidates.map(wholeOf));
      if (wholes[0] && wholes.every(x => x && x.word.toLowerCase() === wholes[0].word.toLowerCase())) resolution.wholeRu = wholes[0];
    }
    await Promise.all(resolution.candidates.filter(c => c.formation?.kind === "compound" && !c.wholeRu && !splitWindow).map(async candidate => {
      const whole = await wholeOf(candidate);
      if (whole) candidate.wholeRu = whole;
    }));
    if (!resolution.candidates.length && resolution.status === "unresolved" && !resolution.error && !(resolution.unresolvedMeanings || []).length && !resolution.wholeRu && !resolution.nameSign) {
      // (not a short word: »Ahm – Petunia …« is an interjection, not «ам» the old measure)
      const word = form.trim(), capital = /^\p{Lu}/u.test(word), lower = word.charAt(0).toLowerCase() + word.slice(1);
      const tries = capital ? [[word,"noun"],[lower,"adj"],[lower,"verb"],[lower,"adv"]] : [[word,"adj"],[word,"verb"],[word,"adv"]];
      try {
        for (const [spelling, pos] of word.length >= 4 ? tries : []) {
          if (!spelling || !(await hasWhole(spelling,"ru"))) continue;
          const result = plainMeanings(await lookup(spelling,pos));
          // (a place: every meaning a geographic one — Rotterdam «геогр. Роттердам (город в Нидерландах)» — is «Name», not «Nomen»)
          const place = pos === "noun" && result && result.meanings.every(m => /^геогр\./u.test(m));
          if (result) { resolution.wholeRu = {word:spelling,pos:place ? "Name" : {noun:"Nomen",adj:"Adjektiv",verb:"Verb",adv:"Adverb"}[pos],meanings:result.meanings,result}; break; }
        }
      } catch (_) { /* optional */ }
    }
    observe('enrich-end', {language});
    return resolution;
  }
  function hasWhole(word, language) {
    if (language !== "ru" || typeof word !== "string" || !word.trim()) return Promise.resolve(false);
    word = word.trim();
    if (!wholeWords) wholeWords = dataFetch(wholeWordsUrl).then(response => {
      if (!response.ok) throw new Error("Russian whole words unavailable");
      return response.json();
    }).then(data => {
      const m = data && data.format_version === 1 && data.membership;
      if (!m || m.format !== "bloom-fnv1a-v2-case" || !Number.isInteger(m.bits) || m.bits < 8 || (m.bits & (m.bits - 1)) !== 0 ||
          !Number.isInteger(m.hashes) || m.hashes < 1 || m.hashes > 32 || typeof m.bitmap !== "string" || m.bitmap.length !== m.bits / 4 || !/^[0-9a-f]+$/.test(m.bitmap))
        throw new Error("Invalid Russian whole words");
      const v = c => c < 58 ? c - 48 : c - 87, bits = new Uint8Array(m.bitmap.length >> 1);
      for (let i = 0; i < bits.length; i++) bits[i] = v(m.bitmap.charCodeAt(2 * i)) << 4 | v(m.bitmap.charCodeAt(2 * i + 1));
      return {size: m.bits, hashes: m.hashes, bits};
    }).catch(error => { wholeWords = null; throw error; });
    return wholeWords.then(f => {
      let h = 2166136261;
      for (const byte of new TextEncoder().encode(word.normalize("NFC"))) h = Math.imul(h ^ byte, 16777619) >>> 0;
      const step = ((Math.imul(h ^ 0x9e3779b9, 2246822519) >>> 0) >>> 13) | 1;   // (the high bits: build-ru-whole-words.cjs)
      for (let k = 0; k < f.hashes; k++) { const bit = (h + k * step) & (f.size - 1); if (!(f.bits[bit >>> 3] & (1 << (bit & 7)))) return false; }
      return true;
    }, () => true);   // (the filter missing: «maybe» — the caller asks the record itself, as without the filter)
  }
  // (speed 14.12: our own Russian words, read once — fetched when a book opens in Russian, not on the first tap that needs them; a failure
  // of this early fetch starts no one-minute pause — the first tap asks again, as before)
  const warm = () => {
    if (ownWordsFile || ownWordsFailedAt !== -Infinity) return;
    ownWords().then(() => { if (!ownWordsFile) ownWordsFailedAt = -Infinity; });
  };
  window.BibliothekRussianTranslations = Object.freeze({lookup,enrich,hasWhole,warm});
})();
