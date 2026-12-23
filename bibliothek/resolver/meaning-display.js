/* Presentation groups only: dictionary identities remain available for corrections. */
(() => {
  // Lower case, NFC, trimmed.
  const norm = value => String(value || '').normalize('NFC').toLowerCase().trim();
  // The German label of a candidate's part-of-speech code (verb → Verb …),
  // shared by every place that names a part of speech (never changed at run time).
  const POS_LABELS = {verb:'Verb',noun:'Nomen',pron:'Pronomen',adj:'Adjektiv',adv:'Adverb'};
  // The German part-of-speech label of a candidate.
  const pos = c => POS_LABELS[c.pos] || c.posLabel || c.pos;
  // The group key of a candidate: lemma, part of speech and (own cards) dictionary id; a word read by its parts — its split too (Schalloch:
  // Schal + Loch and Schall + Loch are two cards of the window, advisor 20.12).
  const key = c => `${norm(c.lemma)}:${pos(c)}${c.source === 'main' && c.dictionaryId ? ':' + c.dictionaryId : ''}` +
    (c.formation?.kind === 'compound' && Array.isArray(c.formation.parts) ? ':' + c.formation.parts.map(p => norm(p.lemma)).join('+') : '');
  // Candidates grouped by key, each group with its rows and its first candidate.
  function groups(candidates) {
    const result = new Map();
    for (const c of candidates) {
      if (!result.has(key(c))) result.set(key(c), []);
      result.get(key(c)).push(c);
    }
    return [...result.values()].map(rows => ({candidate:rows.find(c => c.source === 'main') || rows[0], rows}));
  }
  // «ещё N значений ↓» opens the hidden meanings in the popup itself. While ALL is set (card(…, {all:true}),
  // withAll), every cut of a meaning list below gives all meanings: compact() and the label segments of the external dictionary,
  // fit() of an own card, the lines of the parts of a word. The short card is unchanged by it.
  let ALL = false;
  // Run f with ALL set (every meaning shown).
  const withAll = f => { const prev = ALL; ALL = true; try { return f(); } finally { ALL = prev; } };
  // How many meanings a cut shows: all of n with ALL, otherwise two.
  const shownCount = n => ALL ? n : 2;
  // a remark in brackets dropped from a meaning leaves no space before the punctuation after it: «равняться (чему-л.), быть
  // равным» → «равняться, быть равным», not «равняться , быть равным». One helper for every place that drops the brackets of the display.
  const dropBrackets = (value, inner = /\([^()]*\)/g) => String(value || '').replace(inner, '').replace(/\s+(?=[,.;:!?])/gu, '');
  // The short text of a translation: its first meanings without bracketed remarks.
  function compact(text) {
    // Parenthesised remarks may contain ";" themselves: drop them before splitting.
    // (aufrappeln: «(sich mühsam erheben, aufstehen): to pick oneself up») a bracket at the start of a meaning dropped as a
    // remark takes the colon right after it along
    const parts = dropBrackets(String(text || '').replace(/(^|;)\s*\([^()]*\)\s*:\s*/gu, '$1')).split(';').map(value => {
      if (/^to call on.*divine being/i.test(value.trim()) || /^to call upon$/i.test(value.trim())) return 'to invoke';
      return dropBrackets(value, /\([^)]*\)/g).replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
    return [...new Set(parts)].slice(0, shownCount(Infinity)).join('; ');
  }
  // An own card shows all its meanings with
  // their brackets while the translation fits about three popup lines; the rest is
  // counted for the «ещё N значений» link to the dictionary details.
  const FIT_LIMIT = 80;
  // lassen + infinitive: the meaning of the card marked «(с инфинитивом)» / «(with an infinitive)»;
  // the infinitives with which lassen keeps «оставлять» first; fallen / sein / warten lassen keep the card as it is
  const LASSEN_INFINITIVE_SENSE = /^\((?:с инфинитивом|with an infinitive)\)/u;
  const LASSEN_LET_SENSE = /^(?:позволять|to let)(?![\p{L}])/u;
  const LASSEN_LEAVE_INFINITIVES = new Set(['liegen','stehen','sitzen','hängen','stecken']);
  const LASSEN_OWN_INFINITIVES = new Set(['fallen','sein','warten']);
  // The meanings of a text split at «;» outside brackets.
  function meaningParts(text) {
    const parts = [];
    let depth = 0, current = '';
    for (const ch of String(text || '')) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth) depth--;
      if (ch === ';' && !depth) { parts.push(current); current = ''; } else current += ch;
    }
    parts.push(current);
    return [...new Set(parts.map(value => value.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  }
  // a meaning the resolver proved by a pair tied to it (candidate.senseMark: the field, the rows' numbers,
  // the mode — lemma-resolver markedSenses) is found in a language by that language's own marks: meaning_<code> of the same rows
  // (a pack's rows have the card's numbers) in translation_<code>. null — a row without the mark: that language has no place for it.
  const markedSenses = (text, rows, mode, language) => {
    const key = `meaning_${language}`, marks = (rows || []).map(x => String(x?.[key] || '').trim());
    if (!marks.length || marks.some(m => !m)) return null;
    const parts = meaningParts(text), marked = parts.map(m => marks.includes(m));
    if (mode === 'all') { const at = parts.map((m, i) => marked[i] ? i : -1).filter(i => i >= 0);
      return !at.length || at.every((i, n) => i === n) ? {} : at.length === 1 ? {first:at[0]} : {several:at}; }
    const k = mode === 'free' ? marked.findIndex(x => !x) : marked.findIndex(x => x);
    return k > 0 && (mode !== 'free' || marked.slice(0, k).every(Boolean)) ? {first:k} : {};
  };
  // the pack's text of an own card in the order its own marks give; '' — no place in the pack (the English card, with the mark)
  const packByMarks = (candidate, language) => {
    const m = candidate.senseMark, pack = candidate.packItem?.[language];
    // (field item — complements; sense — sense_marks, a meaning a rule shows first by the sentence)
    // (28.11.2026: field light — the pairs of a light record, its complements; the record's pack text is read — lightWithPack)
    if (!m || !pack || !(['item','sense'].includes(m.field) && ownCard(candidate) || m.field === 'light' && lightWithPack(candidate, language))) return '';
    const text = String(pack[`translation_${language}`] || '').trim(), mine = String(candidate.translation?.[language] || '').trim();
    if (!text || text !== mine) return '';
    const at = markedSenses(text, (m.rows || []).map(i => ((m.field === 'sense' ? pack.sense_marks : pack.complements) || [])[i]), m.mode, language);
    if (!at) return '';
    const parts = meaningParts(text), order = at.several || (Number.isInteger(at.first) ? [at.first] : []);
    return [...order.map(i => parts[i]), ...parts.filter((_, i) => !order.includes(i))].join('; ');
  };
  // An own card's text that fits FIT_LIMIT (never fewer than two meanings) and the number of meanings left out: {text, rest}.
  function fit(text) {
    const parts = meaningParts(text), shown = [];
    let length = 0;
    for (const part of parts) {
      const add = (shown.length ? 2 : 0) + part.length;
      // Never fewer than two meanings.
      if (!ALL && shown.length >= 2 && length + add > FIT_LIMIT) break;
      shown.push(part); length += add;
    }
    return {text:shown.join('; '), rest:parts.length - shown.length};
  }
  // Is the candidate an own card with its dictionary item?
  const ownCard = candidate => candidate?.source === 'main' && !!candidate.item;
  // compact() of a text in a pack language keeps its brackets: they belong to the meaning there (Polish
  // «chwytać (się)», «trzymać (się)» lose «się» and their sense without them); the English and Russian texts lose them.
  const compactIn = (text, language) => isPack(language) ? meaningParts(text).slice(0, shownCount(Infinity)).join('; ') : compact(text);
  // Languages of the card text: ru and en; a pack language
  // (lang/<code>/, resolver/pack-translations.js) — its code. No branch for a particular language: a pack language reads its
  // texts under its code (translation[code], meaningLabels[code], item.translation_<code> …); where the card has none, the
  // card is the English one («нет текста на языке показа — как EN»; a pack not downloaded — the English card).
  // Phrases of the popup: lang/<code>/reader.json (L below); labels: the pack manifest's table (packLabels).
  const textLanguage = value => value === 'ru' ? 'ru' : typeof value === 'string' && /^[a-z]{2,3}$/u.test(value) && value !== 'en' ? value : 'en';
  // The text language of a popup language: ru, a pack code, otherwise en.
  const isPack = language => language !== 'ru' && language !== 'en';
  // a phrase of a {ru, en} table: a pack language takes its own line if the table has one, otherwise the English one
  const say = (table, language) => isPack(language) ? table?.[language] || (table ? packPhrase(language, table.en, table.ru) : '') || table?.en : table?.[language];
  // A meaning the resolver proved from the sentence picks a place in the Russian / English text (senseFirst …): a pack text has no
  // such place, so the card stays English (the choice is the same in every language).
  const provenSense = c => Number.isInteger(c?.senseFirst) || Number.isInteger(c?.senseFirstEn) ||
    Array.isArray(c?.sensesFirst) && c.sensesFirst.length > 0 || Array.isArray(c?.sensesFirstEn) && c.sensesFirstEn.length > 0 ||
    Array.isArray(c?.sensesLastEn) && c.sensesLastEn.length > 0;
  // (by the number of the meaning) an own card whose pack text has as many meanings as its English (and Russian)
  // one: the meaning the resolver proved has the same number in the pack — the pack's card is built, its meanings in that order
  // (28.11.2026) … and an external reading under a light record with the record's own pack text (candidate.light, candidate.packItem —
  // pack-translations.js): its meanings are counted the same way
  const lightWithPack = (c, language) => c?.source === 'fallback' && typeof c.light === 'string' && !!c.packItem?.[language];
  const byNumber = (c, language) => { if (!isPack(language) || !c || !ownCard(c) && !lightWithPack(c, language)) return false;
    const mine = String(c.translation?.[language] || '').trim();
    if (!mine || mine !== String(c.packItem?.[language]?.[`translation_${language}`] || '').trim()) return false;
    const n = meaningParts(c.translation?.en || '').length, ru = String(c.translation?.ru || '').trim();
    return n > 1 && meaningParts(mine).length === n && (!ru || meaningParts(ru).length === n); };
  // Does the candidate have a text of its own in the pack language (with the proved meaning placeable there)?
  const packText = (c, language) => !!c && (!provenSense(c) || (c.senseMark && c.senseMark.field !== 'reflexive' ? !!packByMarks(c, language) : byNumber(c, language))) && !!(String(c.translation?.[language] || '').trim() ||
    c.reflexiveMarks?.[language] || String(c.packItem?.[language]?.reflexive?.[`translation_${language}`] || '').trim() || String(c.formTranslation?.[language] || '').trim());
  // the language a card is built in: a pack language only when this candidate has a text in it
  // a word read by its parts (not a name) is built in the pack language: its lines say, part by part, which is in the
  // pack and which is English (formationMeaning, particleVerbLines)
  const byParts = candidate => !!candidate?.formation && typeof candidate.formation === 'object' && candidate.formation.kind !== 'name';
  // (ENGLISH_BY_PARTS) an external particle verb whose English text the resolver built from its parts
  // (candidate.englishByParts — the resolver's formation; hinwenden «hin — … · wenden — …»): in a pack language without a text of its own
  // it is shown as a particle verb's lines (each part in the pack, a part without one — English with the mark on its line); none of
  // the parts in the pack — null: the English text with one mark
  const englishPartsLines = (candidate, language) => {
    const f = candidate?.englishByParts;
    if (!isPack(language) || !f || typeof f !== 'object' || f.kind !== 'particle-verb' || !f.particle || !(f.verb || f.verbs?.length)) return null;
    // (the mark stands before the English it is about — «angielski: ab- · säbeln — to saw away at» would read as if the
    // particle were English) when none of the parts is in the pack either: the lines, each English meaning with its mark
    // (the pack not here — no mark to give: the English card as is)
    const lines = particleVerbLines(f, language);
    return lines.some(l => l.language === language) || englishPrefix(language) ? lines : null;
  };
  // (hereintreten «… treten — to step; to approach · treten — to kick; to tread on» cut into meanings as
  // one line by «;» would hide «to tread on» of the second treten behind «1 more meaning») English and Russian too: the lines of the
  // parts, each cut on its own as in a pack language; Russian only when the verb has no Russian text of its own
  const ownPartsLines = (candidate, language) => {
    const f = candidate?.englishByParts;
    if (isPack(language) || !f || typeof f !== 'object' || f.kind !== 'particle-verb' || !f.particle || !(f.verb || f.verbs?.length)) return null;
    return language === 'en' || !brief(candidate, language) ? particleVerbLines(f, language) : null;
  };
  // an external verb shown by its parts (candidate.directionalSimple — the switch of wordCard below, decided by English)
  const simpleParts = candidate => !!candidate?.directionalSimple && byParts(candidate.directionalSimple) &&
    (!brief(candidate.directionalFull || candidate, 'en') || !!candidate.directionalPhrase?.en);
  // The language a card is built in: the pack language only when this candidate has a text, parts or lines in it, otherwise English.
  const cardLanguage = (candidate, value) => { const language = textLanguage(value);
    // (a name of the external dictionary is built in the pack language: its text is that dictionary's or none — nameTranslation)
    return isPack(language) && !packText(candidate, language) && !(candidate?.source === 'fallback' && candidate.pos === 'name') && !byParts(candidate) && !simpleParts(candidate) && !candidate?.formOf?.text?.[language] && !englishPartsLines(candidate, language) &&
      // a reflexive use of a verb without a pack text (sich bezeigen): the card in the pack — its own lines say «(bez sich)»
      // and carry the English meaning with the mark (cardBase below), never a whole English card without one
      candidate?.construction?.id !== 'reflexive-verb' ? 'en' : language; };
  // Phrases of the popup: L(language, ru, en, …args) — ru / en exactly as written in the code; a pack
  // language: its line for this pair in lang/<code>/reader.json (pack-translations.js `phrase`), otherwise the English one. The pair
  // (with its places {0}, {1} … — the template, not the filled text) is the key; dev/lang/scan-reader.cjs lists the pairs.
  const fill = (text, args) => args.length ? String(text).replace(/\{(\d+)\}/gu, (m, n) => +n < args.length ? String(args[+n]) : m) : text;
  // Fill the places {0}, {1} … of a template with args.
  const packPhrase = (language, en, ru, section) => { try { return window.BibliothekPackTranslations?.phrase?.(language, en, ru, section) || ''; } catch (_) { return ''; } };
  // the mark before an English text in a translated popup: «английский: » (ru), the pack's line for it, or nothing (en)
  // (a pack language — its line for the pair «английский: / English: », no line → «English: »; reader.json not loaded → nothing)
  const hasPhrases = language => { try { return !!window.BibliothekPackTranslations?.hasPhrases?.(language); } catch (_) { return false; } };
  // Has the pack's reader.json (its phrases) been loaded?
  const englishPrefix = language => language === 'ru' ? 'английский: ' : isPack(language) ? packPhrase(language, 'English: ', 'английский: ') || (hasPhrases(language) ? 'English: ' : '') : '';
  // a meaning text without that mark
  const bare = m => { const t = String(m.text || ''); return m.prefix && t.startsWith(m.prefix) ? t.slice(m.prefix.length) : t.replace(/^английский: /u, ''); };
  // L: a popup phrase in the popup language (see above).
  function L(language, ru, en, ...args) {
    if (language === 'ru') return fill(ru, args);
    if (isPack(language)) { const own = packPhrase(language, en, ru); if (own) return fill(own, args); }
    return fill(en, args);
  }
  // The heading of a card: article (nouns), the word with its capital, a contraction as «form = parts».
  function heading(candidate) {
    if (candidate.explanation?.kind === 'contraction') return `${candidate.lemma} = ${candidate.explanation.expansion}`;
    const gerund = pos(candidate) === 'Nomen' && /^gerund of /i.test(candidate.translation?.en || '');
    // a noun or a name is always capitalised, also from the external
    // dictionary, whose keys are lowercase (brunnen -> Brunnen); the article of external nouns is a later step.
    // (a word written with a capital after its first letter — our record kW «kilowatt» — keeps its own case, not «KW»; advisor 22.12)
    const capital = gerund || candidate.source === 'fallback' && ['noun','name'].includes(candidate.pos) && !/^.[^]*\p{Lu}/u.test(String(candidate.lemma || ''));
    // an external noun with one gender of its meanings takes its article (die Schnecke, der Brunnen).
    // only the first letter is raised; the rest as the dictionary writes it (EU-Kommission, DNA-Test, SUV)
    const written = capital && typeof candidate.written === 'string' && candidate.written.toLowerCase() === String(candidate.lemma).toLowerCase() ? candidate.written : candidate.lemma;
    return `${candidate.item?.article || (gerund ? 'das' : '') || (candidate.source === 'fallback' && candidate.pos === 'noun' && (candidate.headingArticle || candidate.nounArticle)) || ''} ${capital ? written.charAt(0).toUpperCase() + written.slice(1) : candidate.lemma}`.trim();
  }
  // Dictionary labels before their meaning, from both dictionaries
  // (codes: English senses[6], Russian `labels`). Style and region map to a short set; the domain
  // (Russian only) is shown on later meanings, on a first meaning only for a short list of special domains; grammar codes never.
  // (Alena 20.12, «Перевод у имён»; advisor 20.12) the translation of a name card: English — the card's own meanings (Kaikki); Russian and a
  // pack — the glosses of that dictionary's records of the name (nameGlosses {text, source, name}: russian-translations.js, pack-translations.js), never the
  // English text in another language. A gloss naming a proper name — after its leading labels (зоол., (город)) the first word, or the second
  // one after a lowercase word, begins with a capital (Россия; Ганс, Ханс (мужское имя); город Берлин) — is the translation; a sentence
  // (two words or more before a full stop: «Bir soyadı.») and a lowercase gloss in a record of a name («imię męskie», «a surname») are a
  // note, not the text; a lowercase gloss of a common noun of the same spelling (Wolf «зоол. волк», Axel «аксель») is left out.
  // (only the labels before the text are cut: «зоол. волк» → «волк», «(город) Бонн» → «Бонн»)
  const NAME_GLOSS_LABELS = /^(?:\([^()]*\)\s*|\p{Ll}+\.\s+)+/u;
  const nameGloss = text => {
    const t = String(text || '').trim().replace(NAME_GLOSS_LABELS, ''), words = t.split(/\s+/u), capital = w => /^\p{Lu}/u.test(w || '');
    if (/^\S+(?:\s+\S+)+?\.(?:\s|$)/u.test(t)) return false;
    return capital(words[0]) || !!words[1] && !words[1].startsWith('(') && capital(words[1]);
  };
  function nameTranslation(candidate, language) {
    const glosses = language === 'en'
      ? (Array.isArray(candidate.meanings) ? candidate.meanings : String(candidate.translation?.en || '').split(/;\s*/u)).map(text => ({text, name:true}))
      : candidate.nameGlosses?.[language] || [];
    const texts = [], notes = [];
    for (const {text, source, name} of glosses) {
      const t = String(text || '').trim();
      if (!t) continue;
      if (nameGloss(source || t)) { if (!texts.includes(t)) texts.push(t); }
      else if (name && !notes.includes(t)) notes.push(t);
    }
    return {texts, notes};
  }
  const LABEL_SET = [
    ['colloquial', 'разг.', 'разговорное', 'colloq.', 'colloquial', ['colloquial','familiar','vernacular','informal']],
    ['slang', 'жарг.', 'жаргонное', 'slang', 'slang', ['slang']],
    // (Alena 13.12) оскорб. / offensive — stronger than вульг. and неодобр.: a meaning labelled offensive shows it alone (shownLabels)
    ['offensive', 'оскорб.', 'оскорбительное', 'offensive', 'offensive', ['offensive','slur','ethnic']],
    ['vulgar', 'вульг.', 'вульгарное', 'vulgar', 'vulgar', ['vulgar','obscene']],
    ['derogatory', 'неодобр.', 'неодобрительное', 'derogatory', 'derogatory', ['derogatory','disapproving','impolite']],
    // (WN 262: dated — устаревающее, archaic / obsolete — устаревшее)
    ['dated', 'устарев.', 'устаревающее', 'dated', 'dated', ['dated']],
    ['archaic', 'устар.', 'устаревшее', 'archaic', 'archaic', ['archaic','obsolete']],
    ['rare', 'редк.', 'редкое', 'rare', 'rare', ['rare','uncommon']],
    // (WN 262: elevated — высокое; formal — книжное)
    ['elevated', 'высок.', 'высокое', 'elevated', 'elevated', ['elevated']],
    ['literary', 'книжн.', 'книжное', 'lit.', 'literary', ['literary']],
    ['formal', 'книжн.', 'книжное', 'formal', 'formal', ['formal']],
    ['poetic', 'поэт.', 'поэтическое', 'poet.', 'poetic', ['poetic']],
    ['figurative', 'перен.', 'переносное', 'fig.', 'figurative', ['figuratively']],
    ['humorous', 'шутл.', 'шутливое', 'hum.', 'humorous', ['humorous']],
    ['ironic', 'ирон.', 'ироничное', 'iron.', 'ironic', ['ironic','sarcastic']],
    ['endearing', 'ласк.', 'ласковое', 'affect.', 'affectionate', ['endearing','childish']],
    ['historical', 'ист.', 'историческое', 'hist.', 'historical', ['historical']],
    // (эвф. / euph., канц. / offic.)
    ['euphemistic', 'эвф.', 'эвфемизм', 'euph.', 'euphemism', ['euphemistic']],
    ['official', 'канц.', 'канцелярское', 'offic.', 'officialese', ['bureaucratese']],
    ['regional', 'регион.', 'региональное', 'reg.', 'regional', ['regional','dialectal','Low-German','Central-German','Hunsrück','Bavaria',
      'Southern-Germany','southern-Germany','Northern-Germany','Upper-German','Rhineland','Westphalia','Berlin','Ruhrgebiet']],
    ['austrian', 'австр.', 'австрийское', 'Austrian', 'Austrian', ['Austria','Austrian']],
    ['swiss', 'швейц.', 'швейцарское', 'Swiss', 'Swiss', ['Switzerland','Liechtenstein','Swiss']]];
  const LABEL_BY_CODE = new Map(LABEL_SET.flatMap(([id,ru,ruFull,en,enFull,codes], order) => codes.map(code => [code,{id,ru,ruFull,en,enFull,order}])));
  const RUDE_LABELS = new Set(['offensive','vulgar','derogatory','slang']);
  // (Alena 13.12) the labels an offensive one stands for: оскорб. alone, not «оскорб. вульг.» or «оскорб. неодобр.»
  const WEAKER_THAN_OFFENSIVE = new Set(['vulgar','derogatory']);
  const strongest = items => items.some(i => i.id === 'offensive') ? items.filter(i => !WEAKER_THAN_OFFENSIVE.has(i.id)) : items;
  // Russian domain abbreviations (manifest labels.codes.domain); natural-kind domains are not shown on a first meaning.
  const DOMAIN = {technology:'техн.',medicine:'мед.',chemistry:'хим.',military:'воен.',botany:'бот.',law:'юр.',history:'ист.',sports:'спорт.',
    physics:'физ.',linguistics:'лингв.',zoology:'зоол.',anatomy:'анат.',mathematics:'матем.',geology:'геол.',nautical:'морск.',music:'муз.',
    biology:'биол.',economics:'экон.',mining:'горн.',printing:'полигр.',religion:'религ.',grammar:'грам.',agriculture:'с.-х.',railways:'ж.-д.',
    politics:'полит.',astronomy:'астрон.',geography:'геогр.',philosophy:'филос.',textiles:'текст.',psychology:'психол.',
    'electrical-engineering':'эл.-техн.',mineralogy:'минер.',geometry:'геометр.',ornithology:'орнит.',architecture:'архит.',
    biochemistry:'биохим.',computing:'комп.',programming:'прогр.',Internet:'интернет.',finance:'фин.',mythology:'мифол.',physiology:'физиол.',
    cooking:'кулин.',theater:'театр.',philology:'филол.',hydrology:'гидрол.',arts:'искусств.',painting:'живоп.',chess:'шахм.',aviation:'авиац.',
    church:'церк.',Bible:'библ.',radio:'радио',entomology:'энтомол.',ichthyology:'ихтиол.',hunting:'охот.',meteorology:'метеорол.',
    accounting:'бухг.',construction:'строит.',metallurgy:'металл.',genetics:'генет.',pharmacy:'фарм.',space:'косм.',photography:'фото',
    archaeology:'археол.',automotive:'автомоб.',logic:'лог.',mycology:'микол.',optics:'опт.',mechanics:'мех.',veterinary:'вет.',
    sociology:'социол.',heraldry:'геральд.',forestry:'лес.',ethnography:'этногр.',fishing:'рыбол.',commerce:'торг.',diplomacy:'дипл.'};
  // On the first meaning only these special domains (Fock «морск. фок»);
  // any domain on the second and later meanings (Wolf «волк; мед. опрелость»).
  const FIRST_MEANING_DOMAINS = new Set(['nautical','technology','military','law','medicine','hunting','mining','printing','railways','aviation']);
  // The comparison key of a label text: without brackets, single spaces.
  const labelKey = value => dropBrackets(dropBrackets(value), /\([^)]*\)/g).replace(/\s+/g, ' ').trim();
  // Labels by shown text. Texts are compared without brackets, so two senses can meet in one key (saugen: «to suck» and
  // «to suck (to be inferior)», slang): then an unlabelled sense wins; otherwise the first one decides.
  function partCodes(map, glosses) {
    const byPart = new Map();
    for (const gloss of glosses || Object.keys(map || {})) {
      const codes = map?.[gloss] || [];
      for (const part of String(gloss).replace(/\([^()]*\)/g, '').split(';')) {
        const key = labelKey(part); if (!key) continue;
        if (!byPart.has(key)) byPart.set(key, [...codes]);
        else if (!codes.length) byPart.set(key, []);
      }
    }
    return byPart;
  }
  // Is the candidate an external dictionary entry (no own item)?
  const isExternal = candidate => candidate?.source === 'fallback' && !candidate.item;
  // The usage label in brackets at the start of a meaning — «(разг.) », «(elevated, dated) », every word of it a label term — and the rest.
  function leadLabel(part) {
    const m = /^\s*\(([^()]+)\)\s*/u.exec(part), label = m && m[1].split(/\s*,\s*/u).every(w => LABEL_TERMS.has(w) || w.split(/\s+/u).every(x => /\.$/u.test(x) && LABEL_TERMS.has(x))) ? `(${m[1]}) ` : '';
    return {label, rest:label ? part.slice(m[0].length) : part};
  }
  // The shown parts of an external translation with their codes; a rude first meaning gives way to an ordinary one.
  function labelledParts(candidate, language) {
    // The Russian card text without the labels (russian-translations.js `labelledText`); the stored translation keeps them.
    const text = candidate.labelledText?.[language] || candidate.translation?.[language] || '';
    // (a pack language keeps the brackets of its text — compactIn(); the codes are found by the text without them; a light record keeps
    // the label at the start of a meaning, as lightCompact(), and its own label stands for the codes of the external reading)
    const light = candidate.light != null;
    const parts = isPack(language) ? [...new Set(meaningParts(text))]
      : [...new Set(String(text).split(';').map(part => { const {label, rest} = light ? leadLabel(part) : {label:'', rest:part};
        const key = labelKey(rest.replace(/\([^()]*\)/g, '')); return key ? label + key : ''; }).filter(Boolean))];
    const codes = partCodes(candidate.meaningLabels?.[language], language === 'en' && Array.isArray(candidate.meanings) ? candidate.meanings : null);
    const rows = parts.map(part => ({text:part, codes:light && leadLabel(part).label ? [] : codes.get(labelKey(part)) || []}));
    // (a pack language: its manifest's label table may name more rude codes — `rude` of labels.display)
    const table = isPack(language) ? candidate.labelTables?.[language] : null;
    // Is a labelled part rude (one of RUDE_LABELS, also by the pack's table)?
    const rude = row => row.codes.some(code => RUDE_LABELS.has(LABEL_BY_CODE.get(code)?.id) || !!table && RUDE_LABELS.has(packEntry(table, code)?.rude));
    const first = rows.findIndex(row => !rude(row));
    if (first > 0) rows.unshift(...rows.splice(first, 1));
    // An object in the part of a separated external verb (objectInPart, the resolver): the first
    // meaning marked transitive («перех.») comes before the meanings marked intransitive («неперех.») in front of it
    if (candidate.objectInPart) {
      // Does a labelled part carry the code?
      const has = (row, code) => row.codes.includes(code);
      const at = rows.findIndex(row => has(row, 'transitive'));
      if (at > 0 && rows.slice(0, at).every(row => has(row, 'intransitive') && !has(row, 'transitive'))) rows.unshift(...rows.splice(at, 1));
    }
    return rows;
  }
  // Labels of a pack language: its dictionary manifest's table labels.display {code: {kind: style | region |
  // domain, rude: vulgar | derogatory | slang | null, label}} — read by codes only, the same for every pack language. A code the
  // table lacks is looked for under another code of the same label (obscene → vulgar, Austrian → Austria). Style and region
  // first, in the order of the label set; a domain as in Russian (later meanings; on the first only the special domains).
  // Without a table (an older manifest) the labels stay English.
  // (the fallback takes the codes of the label set's row in its order — Rhineland → regional «reg.», never another
  // region; own keys only)
  const ROW_CODES = new Map(LABEL_SET.map(([id, , , , , codes]) => [id, [id, ...codes]]));
  // The entry of a label code in a pack's table (also under another code of the same label set row), or null.
  function packEntry(table, code) {
    if (!table || typeof table !== 'object') return null;
    if (Object.hasOwn(table, code)) return table[code];
    const id = LABEL_BY_CODE.get(code)?.id;
    for (const key of ROW_CODES.get(id) || []) if (Object.hasOwn(table, key)) return table[key];
    return null;
  }
  // The labels of a pack language for codes: style and region in label-set order, a domain by the rule of the first meaning.
  function packLabels(codes, first, table) {
    const order = code => LABEL_BY_CODE.get(code)?.order ?? LABEL_SET.length;
    // (a code of the label set the table lacks keeps its English label — a rude one must never vanish)
    const entries = codes.map(code => { const entry = packEntry(table, code), known = LABEL_BY_CODE.get(code);
      return {code, entry:entry && String(entry.label || '').trim() ? entry : known ? {kind:'style', rude:RUDE_LABELS.has(known.id) ? known.id : null, label:known.en, full:known.enFull} : null}; })
      .filter(x => x.entry);
    const styled = entries.filter(x => x.entry.kind !== 'domain').sort((a, b) => order(a.code) - order(b.code));
    const domains = entries.filter(x => x.entry.kind === 'domain' && (!first || FIRST_MEANING_DOMAINS.has(x.code)));
    const items = [];
    for (const {code, entry} of [...styled, ...domains]) {
      const short = String(entry.label).trim();
      if (items.some(i => i.short === short)) continue;
      items.push({short, full:String(entry.full || short), id:RUDE_LABELS.has(entry.rude) ? entry.rude : LABEL_BY_CODE.get(code)?.id || `${entry.kind}:${code}`});
    }
    return strongest(items).slice(0, 2);
  }
  // The labels shown for codes in a popup language: {short, full} sorted by the label set; domains by FIRST_MEANING_DOMAINS.
  function shownLabels(codes, display, first, domains = {}, table = null) {
    if (isPack(display) && table) return packLabels(codes, first, table);
    const style = [...new Map(codes.map(code => LABEL_BY_CODE.get(code)).filter(Boolean).map(l => [l.id,l])).values()].sort((a,b) => a.order - b.order);
    const items = strongest(style).map(l => display === 'ru' ? {short:l.ru, full:l.ruFull, id:l.id} : {short:l.en, full:l.enFull, id:l.id});
    if (display === 'ru') for (const code of codes) {
      const abbr = DOMAIN[code] || domains[code];
      if (abbr && (!first || FIRST_MEANING_DOMAINS.has(code)) && !items.some(i => i.short === abbr)) items.push({short:abbr, full:abbr, id:`domain:${code}`});
    }
    return items.slice(0, 2);
  }
  /** Segments of an external meaning text: [{labels:[{short, full}], text}]; null without any label to show. */
  function labelSegments(candidate, language, display = language) {
    if (!isExternal(candidate) || !candidate.meaningLabels) return null;
    const rows = labelledParts(candidate, language).slice(0, shownCount(Infinity));
    // (the pack's labels on the pack's own text only — an English text keeps English labels)
    const table = isPack(display) && language === display ? candidate.labelTables?.[display] : null;
    // (Alena 13.12) a Russian text that says «бран.» itself takes no оскорб. over it
    const said = (labels, text) => labels.filter(l => !(l.id === 'offensive' && /(?:^|[\s(])бран\./u.test(text || '')));
    const segments = rows.map((row, i) => ({labels:said(shownLabels(row.codes, display, i === 0, language === 'ru' ? candidate.labelDomains : {}, table), row.text), text:row.text}));
    // One label shared by every shown meaning stands once at the start.
    // (id and label: two labels of one id — Polish pot. / posp. — are not one shared label)
    const ids = s => s.labels.map(l => `${l.id}\u0000${l.short}`).join('|');
    const shared = segments.length > 1 && segments[0].labels.length && segments.every(s => s.text && ids(s) === ids(segments[0]));
    if (shared) { const label = segments[0].labels; segments.forEach(s => { s.labels = []; }); segments.unshift({labels:label, text:''}); }
    // English marks the word rude and the Russian text does not (Bulle, huren): one label for the whole card.
    // (for the Russian and the pack languages, never for English itself)
    if (language !== 'en' && !segments.some(s => s.labels.some(l => RUDE_LABELS.has(l.id)))) {
      const en = labelledParts(candidate, 'en')[0];
      const rude = en ? shownLabels(en.codes, display, true, {}, table).filter(l => RUDE_LABELS.has(l.id)) : [];
      if (rude.length) {
        if (segments[0] && !segments[0].text) segments[0].labels = [...rude, ...segments[0].labels].slice(0, 2);
        else segments.unshift({labels:rude, text:''});
      }
    }
    return segments.some(s => s.labels.length) ? segments : null;
  }
  // The short meaning text of a candidate in a language, with the proved meaning first (senseFirst, sense marks) and the cut of the card.
  function brief(candidate, language, inline = false) {
    // inline: a text shown without label segments (der/die pair) keeps the source gloss with its inline label
    // (a pack language: the order the resolver proved is the English one's, applied to the pack's meanings with the same numbers — only
    // when they are counted alike, byNumber; otherwise the English card
    if (isPack(language) && (provenSense(candidate) || candidate.construction?.id === 'lassen-infinitive' && norm(candidate.lemma) === 'lassen' && pos(candidate) === 'Verb')) {
      // (a meaning proved by a pair — by the pack's own marks, no number from English)
      // (as many meanings as the English card shows — the cut the number path had)
      // (meanings sent down — sensesLastEn — by number only: the pack follows the English order)
      if (candidate.senseMark && candidate.senseMark.field !== 'reflexive' && !candidate.sensesLastEn?.length) { const text = packByMarks(candidate, language); if (!text) return '';
        return fit(meaningParts(text).slice(0, meaningParts(brief(candidate, 'en', inline)).length).join('; ')).text; }
      if (!byNumber(candidate, language)) return '';
      const order = meaningParts(brief(candidate, 'en', inline)).map(m => m.trim()), en = meaningParts(candidate.translation.en).map(m => m.trim());
      // (28.11.2026) The number of a shown meaning: the meaning of the card with the same text; the display may have cut it (an
      // external reading — a light record — is shown without its brackets, compact): then both sides are compared in the same
      // form, through the same function of the display. More than one meaning of the card answers a shown one after that (they
      // differ by a bracket only) — no guessing: no number, the English card with the mark.
      const shownAs = m => withAll(() => compact(m)), cut = en.map(shownAs);
      const numberOf = m => { const exact = en.indexOf(m); if (exact >= 0) return exact;
        const same = cut.reduce((found, value, i) => value === m ? [...found, i] : found, []); return same.length === 1 ? same[0] : -1; };
      const mine = meaningParts(candidate.translation[language]).map(m => m.trim()), at = order.map(numberOf);
      if (!order.length || at.some(i => i < 0)) return '';
      const text = at.map(i => mine[i]).join('; ');
      // (lassen + infinitive keeps every meaning visible, as its English card — no fit)
      return ownCard(candidate) && candidate.construction?.id !== 'lassen-infinitive' ? fit(text).text : text;
    }
    if (!inline && isExternal(candidate) && candidate.meaningLabels?.[language] && !Number.isInteger(candidate.senseFirst) && !(language === 'en' && Number.isInteger(candidate.senseFirstEn)) &&
        candidate.construction?.id !== 'lassen-infinitive' && !/^gerund of /i.test(String(candidate.translation?.[language] || '').trim()))
      return labelledParts(candidate, language).slice(0, shownCount(Infinity)).map(row => row.text).join('; ');
    let text = candidate.translation?.[language] || '';
    // a meaning the resolver proved from the sentence (bald darauf → «после этого, потом») comes first.
    // (the English line may cut its meanings otherwise than the Russian one — danach: senseFirstEn)
    const first = language === 'en' && Number.isInteger(candidate.senseFirstEn) ? candidate.senseFirstEn : candidate.senseFirst;
    // (sich stellen + dative: several proved meanings — sensesFirst / sensesFirstEn — come first in the card's order)
    const several = language === 'en' ? candidate.sensesFirstEn : candidate.sensesFirst;
    // (a meaning that never stands without its preposition, the preposition missing — sensesLast / sensesLastEn — goes behind
    // «ещё N значений»: after every other meaning, out of the short card)
    const last = (language === 'en' ? candidate.sensesLastEn : candidate.sensesLast) || [];
    const parts = meaningParts(text);
    let order = parts.map((_, i) => i);
    if (Array.isArray(several) && several.length > 1 && several.every(i => Number.isInteger(i) && i < parts.length)) order = [...several, ...order.filter(i => !several.includes(i))];
    else if (Number.isInteger(first) && first < parts.length) order = [first, ...order.filter(i => i !== first)];
    const down = last.filter(i => Number.isInteger(i) && i < parts.length);
    if (order.some((i, n) => i !== n) || down.length) text = [...order.filter(i => !down.includes(i)), ...down].map(i => parts[i].trim()).join('; ');
    if (language === 'en' && /^gerund of anrufen$/i.test(text.trim())) return 'the act of calling';
    if (language === 'en' && /^gerund of /i.test(text.trim())) return 'verbal noun';
    // A confirmed lassen bracket does not pick permission versus causation.
    // Keep every sense of its existing card visible instead of clipping to two.
    if (candidate.construction?.id === 'lassen-infinitive' && norm(candidate.lemma) === 'lassen' && pos(candidate) === 'Verb') {
      // (with an infinitive linked the meaning «(с инфинитивом) велеть, поручить, дать
      // (сделать)» comes first — not with liegen / stehen / sitzen / hängen / stecken («оставить»), not with fallen / sein / warten lassen
      // and not where the group proved its own sense: «давай(те)», «можно», «сам (упал)»)
      const k = candidate.construction, inner = String(k.lemma || '').split(' und ').map(norm);
      if (!k.sense && !inner.some(x => LASSEN_LEAVE_INFINITIVES.has(x) || LASSEN_OWN_INFINITIVES.has(x))) {
        // (then «позволять (сделать)» / «to let, to allow» — «велеть / дать, позволить» — before «оставлять»)
        const parts = meaningParts(text).map(p => p.trim()), at = parts.findIndex(p => LASSEN_INFINITIVE_SENSE.test(p));
        const let_ = parts.findIndex(p => LASSEN_LET_SENSE.test(p));
        if (at > 0) return [parts[at], ...(let_ >= 0 ? [parts[let_]] : []), ...parts.filter((_, i) => i !== at && i !== let_)].join('; ');
      }
      return text.trim();
    }
    if (!ALL && down.length && ownCard(candidate)) return fit(meaningParts(text).slice(0, parts.length - down.length).join('; ')).text;
    return ownCard(candidate) ? fit(text).text : candidate.light != null ? lightCompact(text, language) : compactIn(text, language);
  }
  // A light record's meaning keeps its usage label in brackets at its start, as an own card shows it — «(разг.) классный»,
  // «(диал.) она», «(dialect) she» (WN 257 wrote the labels in brackets); the other brackets go, as for every short text.
  const lightCompact = (text, language) => {
    const parts = meaningParts(text).map(part => { const {label, rest} = leadLabel(part); return label + compactIn(rest, language); }).filter(part => part.trim());
    return [...new Set(parts)].slice(0, shownCount(Infinity)).join('; ');
  };
  // old meanings of an own card (`extra_meanings` {ru, en, register}) are never in the
  // short text; card(…, {all:true}) adds them at the end, so «ещё N значений» counts them and opens them (the same cut as
  // every other hidden meaning). The register is a usage label of the label set (veraltet → «устар.» / «archaic», veraltend →
  // «устарев.» / «dated», gehoben → «высок.» / «elevated»; none — no label); an English popup takes only the English value and label.
  const EXTRA_REGISTER = {veraltet:{id:'archaic', ru:'устар.', ruFull:'устаревшее', en:'archaic', enFull:'archaic'},
    veraltend:{id:'dated', ru:'устарев.', ruFull:'устаревающее', en:'dated', enFull:'dated'},
    gehoben:{id:'elevated', ru:'высок.', ruFull:'высокое', en:'elevated', enFull:'elevated'}};
  // The old meanings of an own card (extra_meanings) for the full card: [{text, labels}]; none for the short card.
  function extraMeanings(candidate, language) {
    if (!ALL || !ownCard(candidate) || !Array.isArray(candidate.item.extra_meanings)) return [];
    // (a pack language: the old meanings' texts of the pack — candidate.packItem, pack-translations.js; the register stays the card's)
    const packed = isPack(language) ? candidate.packItem?.[language]?.extra_meanings : null;
    return candidate.item.extra_meanings.map((m, i) => {
      const text = String((isPack(language) ? packed?.[i]?.[language] : m?.[language]) || '').trim(), label = EXTRA_REGISTER[m?.register], ui = language === 'ru' ? 'ru' : 'en';
      return text ? {labels:label ? [{short:L(language, label.ru, label.en), full:L(language, label.ruFull, label.enFull), id:label.id}] : [], text} : null;
    }).filter(Boolean);
  }
  // The own text with the old meanings after it: {text, segments} (segments null without them).
  function withExtra(candidate, language, text, segments) {
    const extra = extraMeanings(candidate, language);
    if (!extra.length) return {text, segments};
    return {text:[text, ...extra.map(e => e.text)].join('; '), segments:[...(segments || [{labels:[], text}]), ...extra]};
  }
  // Meanings of an own card left out of the popup by fit() (0 for external entries).
  function hiddenMeanings(candidate, language) {
    if (!ownCard(candidate)) return 0;
    if (candidate.construction?.id === 'lassen-infinitive' && norm(candidate.lemma) === 'lassen' && pos(candidate) === 'Verb') return 0;
    // (meanings sent down — sensesLast — are hidden: all meanings but the shown ones)
    if ((language === 'en' ? candidate.sensesLastEn : candidate.sensesLast)?.length || isPack(language) && candidate.sensesLastEn?.length)
      return Math.max(0, meaningParts(candidate.translation?.[language] || '').length - meaningParts(brief(candidate, language)).length);
    return fit(candidate.translation?.[language] || '').rest;
  }
  // The meanings the other rows of a group add to the own row (no repeats).
  function extraText(rows, own, language) {
    const clean = value => norm(value).replace(/^to\s+/, '').replace(/[.!]+$/, '');
    const known = new Set(String(own?.translation?.[language] || '').split(';').map(clean));
    const parts = rows.filter(c => c !== own).flatMap(c => String(c.translation?.[language] || '').split(';'));
    return [...new Set(parts.map(p => p.trim()).filter(p => p && !known.has(clean(p)) &&
      // Explicit telephone glosses repeat our "to phone" sense.
      !(language === 'en' && known.has('phone') && /\b(?:telephone|phone)\b/i.test(p))))].join('; ');
  }
  // an external name shares the group key of its ordinary noun (Wolf / Wolf); as another
  // meaning it is a row of its own («Name»), not English notes added to the noun.
  const isName = c => c.source === 'fallback' && c.pos === 'name';
  // Meaning groups of the candidates: a name of an external entry is a row of its own, not merged with its noun.
  function meaningGroups(candidates) {
    return groups(candidates).flatMap(group => {
      const names = group.rows.filter(isName), others = group.rows.filter(c => !isName(c));
      if (!names.length || !others.length) return [group];
      return [{candidate:others.find(c => c.source === 'main') || others[0], rows:others}, {candidate:names[0], rows:names}];
    });
  }
  // «form of X» text of a candidate with candidate.formOf: «уменьш. от Maus — мышь» / «diminutive of Maus — mouse»; a
  // language without the base's text — English with the mark. → {text, language} or null. One function for the card and its alternatives.
  function formOfText(candidate, language) {
    const f = candidate?.formOf;
    if (!f || !f.text) return null;
    // a word made of a number — a phrase of the display; English keeps the record's own text, a pack without
    // the phrase too
    if (f.kind === 'number') {
      if (language === 'en' || !f.number) return null;
      const n = f.number.n, digits = n === 1.5 ? null : Number(n).toLocaleString('de-DE').replace(/\./gu, '\u00a0');
      // (Russian: 2–4, 22–24 … раза; otherwise раз)
      const raza = Number.isInteger(n) && [2,3,4].includes(n % 10) && ![12,13,14].includes(n % 100);
      if (f.number.kind === 'one5') { if (isPack(language) && !packPhrase(language, 'one and a half', 'полтора')) return null; return {text:L(language, 'полтора', 'one and a half'), language}; }
      const phrase = {half:['{0} с половиной','{0} and a half'], mal:[raza ? '{0} раза' : '{0} раз','{0} times'], fach:[raza ? 'в {0} раза' : 'в {0} раз','{0}-fold'],
        minütig:['{0}-минутный','{0}-minute'], stündig:['{0}-часовой','{0}-hour'], tägig:['{0}-дневный','{0}-day'], wöchig:['{0}-недельный','{0}-week'],
        monatig:['{0}-месячный','{0}-month'], jährig:['{0}-летний','{0}-year-old']}[f.number.kind];
      if (!phrase) return null;
      const one5 = n === 1.5 ? {mal:['полтора раза','one and a half times'], fach:['в полтора раза','one-and-a-half-fold']}[f.number.kind] : null;
      if (n === 1.5 && !one5) return null;
      if (isPack(language) && !packPhrase(language, one5 ? one5[1] : phrase[1], one5 ? one5[0] : phrase[0])) return null;
      return {text:one5 ? L(language, one5[0], one5[1]) : L(language, phrase[0], phrase[1], digits), language};
    }
    const own = language === 'en' ? f.text.en : f.text[language] || '', shownLanguage = own ? language : 'en', baseText = own || f.text.en || '';
    if (!baseText) return null;
    // the same word in another part of speech — its text as it is (unbarmherzig: «безжалостный»); a noun from the
    // infinitive — «От abwerfen — сбрасывать», as the infinitive nouns of the resolver (fromText); only in the language of that text
    if (f.kind === 'same') return own ? {text:fit(own).text, language} : null;
    if (f.kind === 'verb') return own ? {text:fromText(f.base, fit(own).text, language), language} : null;
    const label = {diminutive:['уменьш. от {0}','diminutive of {0}'], feminine:['жен. к {0}','feminine of {0}'], obsolete:['устар. форма от {0}','obsolete form of {0}'],
      colloquial:['разг. форма от {0}','colloquial form of {0}'], short:['краткая форма от {0}','short form of {0}'], form:['форма от {0}','form of {0}']}[f.kind] || ['форма от {0}','form of {0}'];
    const mark = shownLanguage === 'en' && language !== 'en' ? englishPrefix(language) : '';
    return {text:`${L(language, label[0], label[1], f.base)} — ${mark}${fit(baseText).text}`, language:shownLanguage === 'en' && language !== 'en' ? 'en' : language};
  }
  // The other readings for the popup's list: every meaning group but the selected one's, in the popup language.
  function alternatives(resolution, selected, language) {
    language = textLanguage(language);
    // Is the candidate the selected one (same key, same name kind)?
    const same = c => !!selected && key(c) === key(selected) && isName(c) === isName(selected);
    return meaningGroups(resolution.candidates).sort((a,b) => Number(same(a.candidate)) - Number(same(b.candidate))).flatMap(group => {
      const base = group.candidate;
      const isSelected = same(base);
      if (isSelected) {
        const translated = compactIn(extraText(group.rows, selected, language), language);
        const displayLanguage = translated ? language : 'en';
        const text = translated || compact(extraText(group.rows, selected, displayLanguage));
        return text ? [{candidate:group.rows.find(c => c !== selected && c.translation?.[displayLanguage]), text, language:displayLanguage}] : [];
      }
      // a name as another meaning is «Name» without the English note
      // (the same rule as a selected name).
      if (isName(base) && !base.explanation) return [{candidate:base, text:'', language}];
      // «form of X» — the same text as its card (formOfText), in place of an English-only record text
      const formOf = base.formOf && (language === 'en' || !brief(base, language)) ? formOfText(base, language) : null;
      if (formOf) return [{candidate:base, text:formOf.text, language:formOf.language}];
      const translated = brief(base, language);
      // (the mark goes on the English part, never before German: not «angielski: herum — around · …») a verb read by its parts in a pack language:
      // its lines, as its card shows them — each part in its language, an English meaning with its own mark
      const partLines = !translated && isPack(language) ? englishPartsLines(base, language) : ownPartsLines(base, language);
      if (partLines) return [{candidate:base, text:partLines.map(l => l.text).join(' · '), language}];
      const displayLanguage = translated ? language : 'en';
      const text = translated || brief(base, 'en');
      if (!text && !base.explanation) return [];
      if (!text) return [{candidate:base,text:base.explanation.kind === 'contraction' ? `${base.lemma} = ${base.explanation.expansion}` : base.lemma,language}];
      const segments = labelSegments(base, displayLanguage, language);
      return [{candidate:base, text, language:displayLanguage, ...(segments ? {segments} : {})}];
    });
  }
  // The grammatical-form line of the details («Грамматическая форма: …», a superlative form) when the form's notes name the candidate's lemma.
  function formComment(resolution, candidate, language) {
    if (!candidate || candidate.explanation || norm(resolution.form) === norm(candidate.lemma)) return '';
    // The German part-of-speech label of a form note or candidate.
    const grammarPos = value => POS_LABELS[value.pos] || value.pos;
    const notes = (resolution.formNotes || []).filter(note => grammarPos(note) === grammarPos(candidate) &&
      (note.inflections || []).some(row => norm(row.lemma) === norm(candidate.lemma)));
    if (!notes.length) return '';
    const superlative = notes.some(note => (note.inflections || []).some(row =>
      norm(row.lemma) === norm(candidate.lemma) && row.tags?.includes('superlative')));
    return `${superlative ? L(language, 'Форма превосходной степени', 'Superlative form') : L(language, 'Грамматическая форма', 'Grammatical form')}: ${resolution.form} → ${candidate.lemma}`;
  }
  // The noun-phrase line (case · number or gender, base form) of a candidate that is not a noun, or ''.
  function nounPhraseComment(candidate, language) {
    if (pos(candidate || {}) === 'Nomen') return '';
    const phrases = candidate?.nounPhrase;
    if (!phrases?.length) return '';
    const cases = [...new Set(phrases.flatMap(p => p.cases))];
    const names = {nominative:L(language, 'Ном.', 'Nom.'), accusative:L(language, 'Акк.', 'Acc.'), dative:L(language, 'Датив', 'Dative'), genitive:L(language, 'Ген.', 'Gen.')};
    const numbers = [...new Set(phrases.map(p => p.number))];
    const gender = ({masculine:L(language, 'мужской род', 'masculine'), feminine:L(language, 'женский род', 'feminine'), neuter:L(language, 'средний род', 'neuter')})[phrases[0].gender];
    const number = numbers.length > 1 ? L(language, 'единственное или множественное число', 'singular or plural') :
      numbers[0] === 'plural' ? L(language, 'множественное число', 'plural') : gender;
    const first = phrases[0];
    const grammar = `${cases.map(c => names[c]).join(L(language, ' или ', ' or '))} · ${number}.`;
    return `${grammar} ${L(language, 'Начальная форма', 'Base form')}: ${first.baseArticle} ${first.lemma}.`;
  }
  // ---- Small card: heading / German grammar line / meaning.
  // Presentation only: the resolver's choice, spans and roles are read, never changed.
  const MODALS = new Set(['dürfen','können','mögen','möchten','müssen','sollen','wollen']);
  const NO_TRANSLATION = {ru:'Перевода не нашёл. Даже под обложкой посмотрел.', en:'I couldn’t find a translation. I even checked under the cover.'};
  const ROLE_TEXT = {
    auxiliary:{ru:'Вспомогательный глагол · отдельно не переводится', en:'Auxiliary verb · not translated separately'},
    passive:{ru:'Вспомогательный глагол пассива', en:'Passive auxiliary · be'},
    futureOrPassive:{ru:'Вспомогательный глагол · будущее время или пассив', en:'Auxiliary verb · future or passive'},
    futureOrBecome:{ru:'Вспомогательный глагол · будущее время или «становиться»', en:'Auxiliary verb · future or «become»'},
    passiveOrBecome:{ru:'Вспомогательный глагол · пассив или «становиться»', en:'Auxiliary verb · passive or «become»'},
    // würde in narration is also «future in the past»;
    // the form does not tell them apart, so every würde + infinitive shows both.
    conditional:{ru:'Условная конструкция · бы / будущее в прошлом', en:'Conditional construction · would'},
    conditionalPassive:{ru:'Условная конструкция · бы / будущее в прошлом', en:'Conditional construction · would'},
    // hätte / wäre + participle.
    conditionalPast:{ru:'Вспомогательный глагол · бы (о прошлом)', en:'Auxiliary · would have'},
    futurePerfectWill:{ru:'Вспомогательный глагол Futur II', en:'Future perfect auxiliary · will'},
    futurePerfectHave:{ru:'Вспомогательный глагол Futur II', en:'Future perfect auxiliary · have'},
    perfectHave:{ru:'Вспомогательный глагол Perfekt', en:'Perfect auxiliary · have'},
    // sollen + perfect infinitive.
    hearsay:{ru:'здесь: говорят, будто', en:'here: is said to'},
    haveTo:{ru:'нужно / должен', en:'have to'},
    // haben + a word of indefinite quantity + zu-infinitive: Ich habe nichts zu verlieren, Er hat viel zu tun
    haveSomething:{ru:'здесь: есть что (сделать)', en:'here: to have something to do'},
    haveNothing:{ru:'здесь: нечего / мало что (сделать)', en:'here: to have nothing / little to do'},
    // a word of quantity right before a noun — viel Geld zu verlieren, keine Zeit zu verlieren: the form does not tell
    haveToOrSomething:{ru:'здесь: нужно / должен или есть что (сделать)', en:'here: to have to or to have something to do'},
    infinitiveParticle:{ru:'Отдельно не переводится', en:'Not translated separately'},
    // (sich of «sich … lassen» «можно» — the same text, its own type stays Reflexivpronomen)
    notTranslated:{ru:'Отдельно не переводится', en:'Not translated separately'},
    notTranslatedOrSelf:{ru:'Отдельно не переводится / себя', en:'Not translated separately / oneself'},
    // lassen with sich where the form proves the sense.
    lassen_canBeDone:{ru:'здесь: можно (сделать)', en:'here: can be done'},
    lassen_canOrAllow:{ru:'здесь: можно (сделать) / позволить (себя)', en:'here: can be done / let oneself be …'},
    lassen_self:{ru:'здесь: сам (упал, опустился); (перен.) расслабиться, отпустить себя', en:'here: let oneself (drop, sink); (fig.) to let go, to relax'},
    // lass / lasst / lassen Sie + uns + infinitive.
    lassen_letUs:{ru:'здесь: давай(те)', en:'here: let\u2019s'},
    // the verb that changes its meaning with zu.
    zu_scheinen:{ru:'здесь: кажется, по-видимому', en:'here: seems to'},
    zu_brauchen:{ru:'здесь: нужно', en:'here: need to'},
    zu_wissen:{ru:'здесь: уметь', en:'here: know how to'},
    zu_pflegen:{ru:'здесь: обычно, имеет обыкновение', en:'here: usually, tends to'},
    'zu_vermögen':{ru:'здесь: быть в состоянии', en:'here: be able to'}
  };
  const AUX_HINT_TEXT = {
    perfect:{ru:'Вспомогательный глагол (Perfekt)', en:'Auxiliary verb (perfect)'},
    passive:{ru:'Вспомогательный глагол (пассив / Futur)', en:'Auxiliary verb (passive / future)'}
  };
  // (advisor 23.12) The one table of German names of a part-of-speech key — of Wiktionary's data, of the resolver and of our
  // cards. The popup's grammar line (partOfSpeech) and «Meine Wörter» (reader/vocabulary-model.js, posName) both read it; no copy
  // elsewhere. A key not in it is shown nowhere (posName → null; the English key never) — dev/bibliothek/tests/regression/
  // pos-names-qa.cjs fails when Wiktionary's data or the resolver has a key without a name here.
  const POS_DE = Object.freeze({article:'Artikel', art:'Artikel', det:'Artikel', preposition:'Präposition', prep:'Präposition',
    numeral:'Zahlwort', num:'Zahlwort', particle:'Partikel', intj:'Interjektion', interj:'Interjektion', postp:'Postposition',
    contraction:'Präposition + Artikel', 'superlative-construction':'Adjektiv · Superlativ', character:'Zeichen', symbol:'Symbol',
    name:'Name', noun:'Nomen', verb:'Verb', adj:'Adjektiv', adv:'Adverb', pron:'Pronomen', conj:'Konjunktion',
    expression:'Ausdruck', expr:'Ausdruck', phrase:'Ausdruck', proverb:'Sprichwort', prep_phrase:'Präpositionale Wendung',
    suffix:'Suffix', prefix:'Präfix', infix:'Infix', circumfix:'Zirkumfix', interfix:'Fugenelement', circumpos:'Zirkumposition',
    punct:'Satzzeichen', letter:'Buchstabe', abbreviation:'Abkürzung', reduplication:'Reduplikation', fragment:'Wortteil'});
  // a data key («phrase», «prep_phrase», «superlative-construction») — never shown as it is; a label («Indefinitpronomen») is
  const isKey = value => /^[a-z][a-z_-]*$/u.test(String(value || ''));
  const posName = key => Object.hasOwn(POS_DE, key) ? POS_DE[key] : null;
  // Own Pronomen cards by number (german-pronouns.json); other sources keep "Pronomen".
  function pronounType(id) {
    const n = Number(String(id || '').split('-')[1]);
    if (n >= 1 && n <= 9) return 'Personalpronomen';
    if (n >= 11 && n <= 18) return 'Possessivpronomen';
    if (n === 19) return 'Reflexivpronomen';
    // jener 052, derjenige 053, dergleichen 055 — Demonstrativpronomen;
    // alledem 054 stays plain Pronomen; irgendwer 056, jeglicher 057, irgendetwas 058, etliche 059, allesamt 060, unsereiner 061 — Indefinitpronomen.
    if ([52,53,55].includes(n)) return 'Demonstrativpronomen';
    if ([56,57,58,59,60,61].includes(n)) return 'Indefinitpronomen';
    if (n >= 33 && n <= 37) return 'Demonstrativpronomen';
    if ([38,40,43].includes(n)) return 'Relativpronomen';
    if ([39,41,42,47].includes(n)) return 'Interrogativpronomen';
    if ((n >= 20 && n <= 32) || (n >= 44 && n <= 46) || (n >= 48 && n <= 51)) return 'Indefinitpronomen';
    return 'Pronomen';
  }
  // The verb without its sich, lower case.
  const verbBase = value => norm(value).replace(/^sich\s+/u, '');
  // The part-of-speech line of a card: pronoun type, Trennbares Verb, Modalverb, article kind, the resolver's «Name / …».
  function partOfSpeech(candidate, confirmed = false) {
    const label = candidate.posLabel || pos(candidate);
    // (a surname after a given name read as an adjective / verb: the resolver's slash «Name / Verb» as is)
    if (/^Name \/ /u.test(String(candidate.posLabel || ''))) return candidate.posLabel;
    if (label === 'Pronomen' || candidate.item?.type === 'Pronomen') return candidate.source === 'main' ? pronounType(candidate.dictionaryId) : 'Pronomen';
    if (label === 'Verb' || pos(candidate) === 'Verb') {
      // A modal verb with no infinitive in its clause is used as a full verb (Ich mag Kaffee).
      if (MODALS.has(verbBase(candidate.lemma))) return candidate.formFeatures?.fullVerb ? 'Verb' : 'Modalverb';
      // Separability is lexical (own card) or an established split; a tentative split stays a plain Verb.
      // A reflexive group with its detached particle (legte sich nieder) is separable too.
      const separable = !!candidate.item?.separable_prefix || !!candidate.formFeatures?.separable || candidate.construction?.id === 'separable-verb' && (confirmed || candidate.construction.confidence !== 'tentative') ||
        candidate.construction?.id === 'reflexive-verb' && !!candidate.construction.prefix;
      return separable ? 'Trennbares Verb' : 'Verb';
    }
    // Kind of article; other determiners keep "Artikel".
    if (label === 'article' || candidate.pos === 'article') {
      const lemma = norm(candidate.lemma), id = candidate.dictionaryId;
      if (id === 'article-001' || ['der','die','das'].includes(lemma)) return 'Bestimmter Artikel';
      if (id === 'article-002' || lemma === 'ein') return 'Unbestimmter Artikel';
      if (id === 'article-003' || lemma === 'kein') return 'Negationsartikel';
    }
    return posName(label) || posName(candidate.pos) || (isKey(label) ? '' : label || '');
  }
  // A construction is shown as established only when it is not tentative.
  function constructionMarks(candidate, confirmed = false, language = 'en') {
    const k = candidate.construction;
    if (!k || !confirmed && (k.confidence === 'tentative' || candidate.reflexiveUnconfirmed)) return {marks:[], role:null, spans:null};
    const own = verbBase(candidate.lemma), main = verbBase(k.lemma || ''), isMain = own === main;
    // (a split word — herbeiholen = herbei + holen — is resolved on its part; the coordinated name keeps the word as
    // written: «Modal mit laufen und herbeiholen», not … holen)
    const tail = verbBase(k.coordinated || ''), name = k.coordinatedLemma && tail && own !== tail && own.endsWith(tail) && String(k.coordinatedLemma).endsWith(' ' + k.coordinated)
      ? String(k.coordinatedLemma).slice(0, -String(k.coordinated).length) + own : k.coordinatedLemma || k.lemma || '';
    const spans = k.spans || null;
    switch (k.id) {
      case 'separable-verb': return {marks:[], role:null, spans};
      // sein + participle of a verb with haben and sein — Perfekt or state.
      // hätte / wäre + participle — the participle «Konjunktiv II», hätte / wäre «Konjunktiv II mit …»
      // with «бы (о прошлом)» instead of the dictionary meaning.
      // er habe … versucht, er sei … gestorben — the participle «Konjunktiv I», habe / sei «Konjunktiv I mit …».
      // (the state group in Konjunktiv II / I — wäre verwandelt, seien vernichtet — «Konjunktiv II · состояние mit …»,
      // not «бы (о прошлом)»)
      // (a bare infinitive + the participle in one group — hatte … liegen gelassen, doubleModal: the participle's verb): the infinitive and
      // the participle each name the other verb, as in the Ersatzinfinitiv — liegen «… mit lassen», gelassen «… mit liegen»; links 19.12)
      case 'perfect-group': if (k.doubleModal && !k.stateOnly && (isMain || own === verbBase(k.doubleModal)))
          return {marks:[`${k.label} mit ${isMain ? k.doubleModal : main}`], role:null, spans};
        if (k.stateOnly) return {marks:[`${k.label === 'Plusquamperfekt' ? 'Präteritum · ' : /^Konjunktiv I{1,2}$/u.test(k.label || '') ? `${k.label} · ` : ''}${L(language, 'состояние', 'state')} mit ${name}`], role:k.clickedRole && k.clickedRole !== 'conditionalPast' ? k.clickedRole : isMain ? null : 'auxiliary', spans};
        if (k.label === 'Konjunktiv I') return isMain && !k.clickedRole ? {marks:['Konjunktiv I'], role:null, spans}
          : {marks:[`Konjunktiv I mit ${name}`], role:k.clickedRole || 'auxiliary', spans};
        if (k.label === 'Konjunktiv II') return isMain && !k.clickedRole ? {marks:['Konjunktiv II'], role:null, spans}
          : {marks:[`Konjunktiv II mit ${name}`], role:'conditionalPast', spans};
        // (sein + participle of a haben-only verb — the state passive alone: «состояние mit reparieren», with war
        // «Präteritum · состояние mit …», as «Präteritum · Passiv mit …» of werden)
        return {marks:[`${k.label}${k.state ? ` / ${L(language, 'состояние', 'state')}` : ''} mit ${name}`], role:k.clickedRole || (isMain ? null : 'auxiliary'), spans};
      case 'werden-future': if (k.mood === 'Konjunktiv I') return {marks:[isMain ? 'Konjunktiv I' : `Konjunktiv I mit ${name}`], role:isMain ? null : 'auxiliary', spans};
        return {marks:[`Futur I mit ${name}`], role:isMain ? null : 'auxiliary', spans};
      // tense first, then Passiv (wurde … getroffen «Präteritum · Passiv mit treffen»); Präsens stays «Passiv mit …».
      case 'werden-passive': {
        const past = /Präteritum/u.test(k.note?.en || '');
        return {marks:[`${past ? 'Präteritum · ' : ''}Passiv mit ${name}`], role:isMain ? null : 'passive', spans};
      }
      // werden + a form that is both infinitive and participle, no evidence either way.
      // (werden + a participle that is also an adjective + a zu-infinitive — the passive or the copula: «Passiv / становиться mit zwingen»;
      // links 19.12)
      case 'werden-passive-or-become': return {marks:[`${k.past ? 'Präteritum · ' : k.mood ? k.mood + ' · ' : ''}Passiv / ${L(language, 'становиться', 'become')} mit ${name}`], role:isMain ? null : 'passiveOrBecome', spans};
      case 'werden-future-or-passive': return {marks:[`Futur I / Passiv mit ${name}`], role:isMain ? null : 'futureOrPassive', spans};
      // werden + a comma list closed by the infinitive (Er wird Brot, Milch und Käse kaufen) — Futur I or a part of its own, the becoming.
      case 'werden-future-or-become': if (k.mood === 'Konjunktiv I') return {marks:[isMain ? 'Konjunktiv I' : `Konjunktiv I / ${L(language, 'становиться', 'become')} mit ${name}`], role:isMain ? null : 'futureOrBecome', spans};
        return {marks:[`Futur I / ${L(language, 'становиться', 'become')} mit ${name}`], role:isMain ? null : 'futureOrBecome', spans};
      // gelesen «Passiv mit müssen», muss / werden «Passiv mit lesen».
      // (the modal names its mood / tense as in the active group — müsse gelesen werden «Konjunktiv I · Passiv mit lesen»,
      // musste … «Präteritum · Passiv mit …»; Präsens indicative stays «Passiv mit …»)
      case 'modal-passive': {
        const mood = MODALS.has(own) && !isMain ? candidate.formFeatures?.modalMood : null;
        return {marks:[isMain ? `Passiv mit ${k.modal}` : `${mood ? mood + ' · ' : ''}Passiv mit ${name}`],
          role:!isMain && own === 'werden' ? 'passive' : null, spans};
      }
      // (würde + the infinitive werden names it as Futur I does — Er würde krank werden «Konjunktiv II mit werden», as Er wird krank werden
      // «Futur I mit werden»; the expressions chat / advisor 12.12)
      case 'werden-conditional': return {marks:[isMain && main !== 'werden' ? 'Konjunktiv II' : `Konjunktiv II mit ${name}`], role:isMain ? null : 'conditional', spans};
      // wird's gewesen sein — the clicked sein is the auxiliary «Futur II mit sein», not the participle's lemma.
      // (würde + perfect infinitive — the past Konjunktiv II: würde … gesehen haben)
      case 'werden-conditional-perfect': return {marks:[isMain ? 'Konjunktiv II' : `Konjunktiv II mit ${name}`],
        role:isMain ? null : own === 'werden' ? 'conditionalPast' : 'perfectHave', spans};
      case 'werden-future-perfect': if (k.clickedRole) return {marks:[`Futur II mit ${name}`], role:k.clickedRole, spans};
        return {marks:[isMain ? 'Futur II' : `Futur II mit ${name}`],
        role:isMain ? null : own === 'werden' ? 'futurePerfectWill' : 'futurePerfectHave', spans};
      // könnte «Konjunktiv II mit gebrauchen», sollte «Präteritum / Konjunktiv II mit sagen».
      case 'modal-group': {
        const mood = MODALS.has(own) && !isMain ? candidate.formFeatures?.modalMood : null;
        return {marks:[isMain ? `Modal mit ${name}` : MODALS.has(own) ? `${mood ? mood + ' ' : ''}mit ${name}` : `Modal mit ${name}`], role:null, spans};
      }
      // hatte … warten wollen is Plusquamperfekt — the tense of the
      // auxiliary (k.label), not a fixed «Perfekt» (Ich habe arbeiten müssen stays Perfekt).
      case 'modal-perfect': {
        const modal = (k.spans || []).map(s => norm(s.text)).find(t => MODALS.has(t)) || '';
        const tense = ['Plusquamperfekt','Konjunktiv II'].includes(k.label) ? k.label : 'Perfekt';
        // hätte … wissen müssen — hätte «бы (о прошлом)».
        const auxRole = tense === 'Konjunktiv II' ? 'conditionalPast' : 'perfectHave';
        // hatten … geklärt werden können — hatten «… · Passiv mit klären können», können / werden
        // «… · Passiv mit klären» (werden the passive auxiliary), geklärt «… · Passiv mit können».
        if (k.passive) {
          if (isMain) return {marks:[`${tense} · Passiv mit ${modal}`], role:null, spans};
          if (MODALS.has(own)) return {marks:[`${tense} · Passiv mit ${name}`], role:null, spans};
          if (own === 'werden') return {marks:[`${tense} · Passiv mit ${name}`], role:'passive', spans};
          return {marks:[`${tense} · Passiv mit ${name} ${modal}`.trim()], role:tense === 'Konjunktiv II' ? 'conditionalPast' : 'auxiliary', spans};
        }
        if (isMain) return {marks:[`${tense} mit ${modal}`.trim()], role:null, spans};
        if (MODALS.has(own)) return {marks:[`${tense} mit ${name}`], role:null, spans};
        return {marks:[`${tense} mit ${name} ${modal}`.trim()], role:auxRole, spans};
      }
      // Futur I / Konjunktiv II with a modal infinitive, as modal-perfect:
      // werden «Futur I mit erklären können», erklären «Futur I · Modal mit erklären»,
      // können «Futur I mit erklären» (tense first).
      case 'modal-future': {
        const mood = k.label || 'Futur I', modal = k.modal || '';
        if (isMain) return {marks:[mood, `Modal mit ${name}`], role:null, spans};
        if (MODALS.has(own)) return {marks:[`${mood} mit ${name}`], role:null, spans};
        return {marks:[`${mood} mit ${name} ${modal}`.trim()], role:mood === 'Konjunktiv II' ? 'conditional' : 'auxiliary', spans};
      }
      // gesehen «Futur I · Passiv», wird / werden «Futur I · Passiv mit sehen»;
      // the finite werden is the Futur (or würde) auxiliary, the infinitive werden the passive auxiliary.
      case 'werden-future-passive': {
        const mood = k.label || 'Futur I';
        if (isMain) return {marks:[mood, 'Passiv'], role:null, spans};
        return {marks:[`${mood} · Passiv mit ${name}`], role:k.clickedRole || null, spans};
      }
      // muss «mit kosten · Perfekt», gekostet / haben «Modal mit kosten · Perfekt»;
      // the clicked auxiliary (also sein of gewesen sein) is «Вспомогательный глагол Perfekt».
      // soll … erwähnt worden sein — every word adds «Passiv»; worden is the passive auxiliary;
      // soll (Präsens) + perfect infinitive «здесь: говорят, будто».
      case 'modal-perfect-infinitive': {
        // (modal + participle of a haben-only verb + sein — the state: «Modal mit verwandeln · состояние»)
        const tail = k.stateOnly ? [L(language, 'состояние', 'state')] : k.passive ? ['Perfekt', 'Passiv'] : ['Perfekt'];
        if (k.clickedRole) return {marks:[`Modal mit ${name}`, ...tail], role:k.clickedRole, spans};
        // (the modal names its tense / mood as in the plain modal group — musste … gewesen sein «Präteritum mit sein · Perfekt»)
        if (MODALS.has(own) && !isMain) { const mood = candidate.formFeatures?.modalMood; return {marks:[`${mood ? mood + ' ' : ''}mit ${name}`, ...tail], role:k.hearsay && own === 'sollen' ? 'hearsay' : null, spans}; }
        return {marks:[`Modal mit ${name}`, ...tail], role:null, spans};
      }
      // geträumt / haben «Perfekt mit träumen» (haben — auxiliary text), sterben «Modal mit sterben»,
      // können «mit sterben»; zu is the Infinitivpartikel; um keeps its conjunction card.
      case 'zu-chain': {
        if (own === 'zu') return {marks:[], role:'infinitiveParticle', spans};
        if (k.conjunctionWord && own === k.conjunctionWord) return {marks:[], role:null, spans};
        if (k.chain === 'perfect') return {marks:[`Perfekt mit ${name}`], role:k.clickedRole || null, spans};
        // (verwandelt zu sein — «состояние mit verwandeln»)
        if (k.chain === 'state') return {marks:[`${L(language, 'состояние', 'state')} mit ${name}`], role:k.clickedRole || null, spans};
        // ignoriert zu werden: «Passiv mit ignorieren»; werden — the passive auxiliary text
        if (k.chain === 'passive') return {marks:[`Passiv mit ${name}`], role:k.clickedRole || null, spans};
        // geliebt worden zu sein: «Perfekt · Passiv mit lieben»; worden — the passive text, sein — the auxiliary
        if (k.chain === 'passive-perfect') return {marks:[`Perfekt · Passiv mit ${name}`], role:k.clickedRole || null, spans};
        if (MODALS.has(own) && !isMain) return {marks:[`mit ${name}`], role:null, spans};
        return {marks:[`Modal mit ${name}`], role:null, spans};
      }
      case 'reflexive-verb': {
        // Undecided "sich / einander" keeps both names so the variants stay distinguishable.
        // always Reflexiv; «себя / друг друга» is the note under the meaning.
        const marks = ['Reflexiv'];
        if (['Perfekt','Plusquamperfekt'].includes(k.tense)) marks.push(`${k.tense} mit ${/^sich\s/u.test(name) ? name : 'sich ' + name}`);
        // a modal controls the reflexive infinitive (muss mich beeilen).
        // (the infinitive of the part before und shares the modal — Modal mit melken und sich waschen)
        else if (k.modal) marks.push(`Modal mit ${(k.sharedInfinitives || []).map(x => x + ' und ').join('')}${/^sich\s/u.test(name) ? name : 'sich ' + name}`);
        // Futur I / Konjunktiv II with werden keep the tense, as Perfekt does (wird sich … abschwächen).
        else if (/^(?:Futur I|Konjunktiv II)/u.test(k.tense || '')) marks.push(`${k.tense} mit ${/^sich\s/u.test(name) ? name : 'sich ' + name}`);
        // (haben / sein + zu over the reflexive zu-infinitive — hat sich … zu beteiligen «Reflexiv · haben + zu»)
        else if (k.zuGroup) marks.push(`${k.zuGroup.tense ? k.zuGroup.tense + ' · ' : ''}${k.zuGroup.id === 'haben-zu' ? 'haben + zu' : 'sein + zu'}`);
        if (k.complement?.pattern) marks.push(k.complement.pattern);
        return {marks, role:null, spans};
      }
      // Independent werden ("wird müde"): no construction mark, only the clicked word.
      case 'werden-become': return {marks:[], role:null, spans:null};
      case 'am-superlative': return {marks:['Superlativ'], role:null, spans};
      case 'preposition-article': return {marks:[], role:null, spans};
      // lassen + infinitive follows the modal patterns: each verb names the others.
      case 'lassen-infinitive': {
        // Konjunktiv II of möchte belongs to the modal, not to the lassen group; only würde makes it the group's mood.
        const wuerde = (k.spans || []).some(span => /^würd/iu.test(span.text));
        // (hätte … X lassen — the Konjunktiv II of the perfect, hätte is «бы (о прошлом)»)
        const tense = k.tense && k.tense !== 'Präsens' && (k.tense !== 'Konjunktiv II' || wuerde || k.conditionalPerfect) ? k.tense : null;
        // (a simple tense only on the finite form — lassen under a modal is an infinitive: sollte … reparieren
        // lassen «mit reparieren»; ließe itself is Konjunktiv II, the würde rule is for the modal möchte only)
        const ownTense = k.outerModal ? null : k.tense && k.tense !== 'Präsens' ? k.tense : null;
        // (the same group with a verb of perception / helfen as its head — sah ihn kommen, lösen helfen)
        const headVerb = k.head || 'lassen';
        if (own === headVerb) return {marks:[ownTense ? `${ownTense} mit ${name}` : `mit ${name}`], role:k.sense ? `lassen_${k.sense}` : null, spans};
        // (sich of «можно» is not translated separately, as zu — Das lässt sich leicht machen)
        // (the reading of sich follows the verb's — the double «можно / позволить (себя)» gives the double one)
        if (k.sense === 'canBeDone' && own === 'sich') return {marks:[], role:'notTranslated', spans};
        if (k.sense === 'canOrAllow' && own === 'sich') return {marks:[], role:'notTranslatedOrSelf', spans};
        // (uns of lass uns keeps its own card «нас» with a line under it — see cardCore)
        if (k.sense === 'letUs' && candidate.item?.type === 'Pronomen') return {marks:[], role:null, spans};
        // (the infinitive under lassen shows «mit lassen» — a simple tense only on ließ / lässt,
        // as with modals; a compound tense stays: bestreichen «Plusquamperfekt mit lassen»; two infinitives joined by und, each the main verb)
        const infinitiveHere = isMain || String(name).split(' und ').map(verbBase).includes(own);
        const compound = tense && /^(?:Perfekt|Plusquamperfekt|Futur I|Konjunktiv II)$/u.test(tense) ? tense : null;
        if (infinitiveHere) return {marks:[compound ? `${compound} mit ${headVerb}` : `mit ${headVerb}`], role:null, spans};
        if (MODALS.has(own)) { const mood = candidate.formFeatures?.modalMood; return {marks:[`${mood ? mood + ' ' : ''}mit ${name} ${headVerb}`], role:null, spans}; }
        return {marks:[`${tense || 'Präsens'} mit ${name} ${headVerb}`],
          role:tense === 'Perfekt' ? 'perfectHave' : k.conditionalPerfect ? 'conditionalPast' : tense === 'Konjunktiv II' ? 'conditional' : 'auxiliary', spans};
      }
      // zu inside haben/sein + zu is the same Infinitivpartikel as in zu + infinitive.
      // (the tense first, as with the passive — «Präteritum · sein + zu mit sehen»; Präsens without a mark)
      case 'sein-zu': return own === 'zu' ? {marks:[], role:'infinitiveParticle', spans} : {marks:[`${k.tense ? k.tense + ' · ' : ''}${isMain ? 'sein + zu' : `sein + zu mit ${name}`}`], role:null, spans};
      // kommen + Partizip II of motion — kam angerannt «прибежал»: the tense on kommen as in a
      // simple group, «kommen + Partizip II» on the participle
      // (bleiben + Partizip II — blieb erhalten: the same line with bleiben; advisor 23.12)
      case 'kommen-participle': case 'bleiben-participle': {
        const head = k.id.split('-')[0];
        return {marks:[`${k.tense ? k.tense + ' · ' : ''}${isMain ? `${head} + Partizip II` : `${head} + Partizip II mit ${name}`}`], role:null, spans};
      }
      // a modal without an infinitive + a direction: wollte heim «Präteritum / Konjunktiv II ·
      // глагол движения опущен»
      case 'modal-direction': return {marks:[`${k.tense ? k.tense + ' · ' : ''}${L(language, 'глагол движения опущен', 'verb of motion left out')}`], role:null, spans};
      // zu + infinitive: zu is the Infinitivpartikel; the verb keeps a plain Verb line.
      case 'zu-infinitive': return {marks:[], role:own === 'zu' ? 'infinitiveParticle' : null, spans};
      // um / ohne / statt … zu: the opener keeps its conjunction card (heading, Konjunktion, meaning).
      // a construction recorded in the card's match block (weder … noch, um … willen) — the card names it.
      // an expression shows its tense when the resolver established one (Feste Wendung · Präteritum).
      case 'recorded-construction': return {marks:candidate.expressionTense ? [candidate.expressionTense] : [], role:null, spans};
      // Komparativ + als — als shows «здесь: чем».
      case 'comparative-als': return {marks:['Komparativ + als'], role:null, spans};
      // als + a noun group (als Lehrer) — als shows «здесь: в качестве».
      case 'role-als': return {marks:['als + Nomen'], role:null, spans};
      case 'duration-lang': return {marks:['Zeitraum + lang'], role:null, spans};
      // so + Adjektiv + als (so weiß als Schnee) — als shows «здесь: как».
      case 'so-als': return {marks:['so + Adjektiv + als'], role:null, spans};
      // Nomen + um + dasselbe Nomen (Tag um Tag) — um shows «здесь: за».
      case 'noun-um-noun': return {marks:['Nomen + um + Nomen'], role:null, spans};
      // Komparativ + denn (härter denn je) — denn shows «здесь: чем».
      case 'comparative-denn': return {marks:['Komparativ + denn'], role:null, spans};
      // als + a person form (als wäre) — als shows «здесь: как будто».
      // immer / viel + Komparativ (immer tiefer, viel zu schwach) — «здесь: всё …» / «здесь: намного».
      case 'immer-comparative': return {marks:['immer + Komparativ'], role:null, spans};
      case 'viel-comparative': return {marks:[spans.length > 2 ? 'viel zu + Adjektiv' : 'viel + Komparativ'], role:null, spans};
      case 'as-if-als': return {marks:['als + Verb = als ob'], role:null, spans};
      // a modal particle (ja, doch, mal …) or a pronoun / adverb line (was = etwas, wer, wo «когда», alle «каждые») — the line
      // «Partikel» / «Pronomen» comes from the card's posLabel, no marks of its own.
      case 'modal-particle':
      case 'pronoun-line': return {marks:[], role:null, spans};
      case 'zu-conjunction': return {marks:[], role:own === 'zu' ? 'infinitiveParticle' : null, spans};
      // schien «Präteritum · mit fürchten» + «здесь: кажется, по-видимому»; fürchten «mit scheinen»;
      // zu Infinitivpartikel. With a chain inside (schien … gekommen zu sein) the chain words keep the chain's
      // own marks (gekommen / sein «Perfekt mit kommen»); the whole group is highlighted.
      case 'modal-zu': {
        if (own === k.verb && !isMain) return {marks:[`${k.tense ? k.tense + ' · ' : ''}mit ${name}`], role:`zu_${k.verb}`, spans};
        if (own === 'zu') return {marks:[], role:'infinitiveParticle', spans};
        if (k.inner?.id === 'zu-chain') return {...constructionMarks({...candidate, construction:{...k.inner, spans}}, confirmed, language), spans};
        return {marks:[`mit ${k.verb}`], role:null, spans};
      }
      case 'haben-zu': return own === 'zu' ? {marks:[], role:'infinitiveParticle', spans} : {marks:[`${k.tense ? k.tense + ' · ' : ''}${isMain ? 'haben + zu' : `haben + zu mit ${name}`}`], role:isMain ? null : k.quantity === 'nothing' ? 'haveNothing' : k.quantity === 'something' ? 'haveSomething' : k.quantity === 'window' ? 'haveToOrSomething' : 'haveTo', spans};
      // the resolver gives Perfekt / Plusquamperfekt in the note (gesprochen worden war).
      // tense first, then Passiv. gestohlen «Perfekt · Passiv»,
      // ist «Perfekt · Passiv mit stehlen» (auxiliary text), worden the same with the passive text.
      case 'werden-passive-perfect': {
        const tense = String(k.note?.en || '').split(' · ')[1] || 'Perfekt';
        if (isMain) return {marks:[tense, 'Passiv'], role:null, spans};
        // (the finite wird of Futur II · Passiv makes the future — «Вспомогательный глагол Futur II»; worden stays the passive auxiliary)
        return {marks:[`${tense} · Passiv mit ${name}`], role:k.clickedRole || (own === 'werden' ? 'passive' : 'auxiliary'), spans};
      }
      default: return {marks:/^[A-ZÄÖÜ]/u.test(k.label || '') ? [k.label] : [], role:null, spans};
    }
  }
  // A word no dictionary knows, explained by its parts (resolver word formation).
  // Compound: «die Bauchhöhe = Bauch + Höhe» · «Nomen · Kompositum» · «Bauch — живот · Höhe — высота»; linking letters in
  // brackets (Eule(n)); a half-suffix gives a fixed explanation (-frei: без …). Derived word: «Nomen · aus Verb einbiegen» ·
  // «Возможно, от einbiegen — …» (the link is seen in the spelling only); -erei / -ig / -lich / -bar / un- with their
  // explanation in the order of the word (un- before the base, a suffix after it). A part without a Russian meaning keeps its English one, marked (only derived words).
  const HALF_SUFFIX = {frei:['-frei: без …','-frei: -free'],los:['-los: без …','-los: -less'],voll:['-voll: полный …','-voll: -ful'],
    reich:['-reich: богатый …','-reich: rich in …'],arm:['-arm: бедный …','-arm: low in …'],artig:['-artig: похожий на …','-artig: …-like'],
    fähig:['-fähig: способный к …','-fähig: capable of …'],
    // Offenburger, Schaffhauser: the inhabitant or the adjective of the place
    er:['-er: житель / прилагательное от названия места','-er: inhabitant / adjective of the place'],
    // drei + Geschoss + -ig
    ig:['-ig: с …','-ig: with …']};
  const FORMATION_TEXT = {
    erei:{Verb:['-erei: занятие (часто надоевшее)','-erei: activity (often tiresome)'],Nomen:['-erei: место для …','-erei: place for …']},
    ig:['-ig: с … / похожий на …','-ig: with … / like …'], lich:['-lich: с … / похожий на …','-lich: with … / like …'],
    bar:['-bar: можно …','-bar: can be …'], un:['un-: не-','un-: not …'],
    reduplication:['звуковой повтор (часть парного слова)','reduplication (part of a paired word)'],
    // a part of a compound read as a name (Schiller + Platz: «Schiller — имя»)
    name:['имя','name']};
  // a bound first part is named with its hyphen: «rück- — назад, обратно; задний»
  // (a part named by its form — the adjective of an old -mal spelling, «nächste»: p.shown)
  const formationName = p => p.shown ? p.shown : p.pos === 'Nomen' ? p.lemma.charAt(0).toUpperCase() + p.lemma.slice(1) : p.pos === 'Präfix' ? `${p.lemma}-` : p.lemma;
  // A part shows its first two meanings; the rest is counted for «ещё N значений» (the part's own card).
  // An external part loses its brackets (Latin names, usage notes: «елец (Leuciscus leuciscus L.)»), as compact() does for
  // external cards; an own part keeps them, as its card does.
  // A meaning of a part with a rude usage label (вульг., неодобр., жарг. — RUDE_LABELS, the labels the cards show):
  // an external meaning by its Russian label codes, an own meaning by its bracket at the start («(разг., неодобр.) рявкать»).
  const LABEL_WORDS = new Set([...LABEL_SET.flatMap(([, ru, , en]) => [ru, en]), ...Object.values(DOMAIN),
    'груб.', 'пренебр.', 'бран.', 'презр.', 'обсц.', 'прост.', 'фам.', 'южнонем.', 'офиц.', 'рег.', 'диал.']);
  // (and the words a light record writes a label with in a bracket: the English names — (colloquial), (dialect), the domains — (botany),
  // (electrical engineering), and a few abbreviations of its own — (мор.), (безл.))
  const LABEL_TERMS = new Set([...LABEL_WORDS, ...LABEL_SET.map(row => row[4]), ...Object.keys(DOMAIN).map(code => code.replace(/-/gu, ' ')),
    'dialect', 'dialectal', 'sport', 'technical', 'banking', 'weaving', 'impersonal', 'coarse',
    'мор.', 'электр.', 'банк.', 'спец.', 'безл.']);
  // (abbreviations only — «вульг.»: a domain word written out in full, «радио», is a meaning: Funk — радио)
  const onlyLabels = m => { const w = String(m).split(/[\s,]+/u).filter(Boolean); return w.length > 0 && w.every(x => /\.$/u.test(x) && LABEL_WORDS.has(x)); };
  const RUDE_OWN = /^\([^()]*(?:груб|вульг|бран|неодобр|пренебр|презр|жарг|обсц|непристойн|оскорб)[^()]*\)/u;
  // (advisor 12.12) an outside part whose every meaning is rude (rudeLabel, lemma-resolver) shows its label from the label table first:
  // «(неодобр.) поп, священник», «(derogatory) cleric, clergyman»; a pack language — the English label
  function formationMeaning(p, language) {
    const m = partMeaning(p, language), label = p.rudeLabel && LABEL_BY_CODE.get(p.rudeLabel);
    if (!label || !m.text) return m;
    const short = language === 'ru' ? label.ru : label.en;
    return m.text.includes(short) ? m : {...m, text:`(${short}) ${m.text}`};
  }
  // The meaning of a word-formation part in a language: its first meanings (no rude one first) and the rest count.
  function partMeaning(p, language) {
    // (an own text — our card, or a light record of the part, ownText — keeps its brackets and its order: the cards chat wrote its labels
    // into it, Kram «(разг., неодобр.) хлам …; (разг.) дела, мелочи», scheiß- «(фам., неодобр.) паршивый …»; advisor 13.12)
    const list = text => p.source === 'main' || p.ownText ? meaningParts(text) : meaningParts(dropBrackets(text));
    // A wiki template left in an external Russian meaning («:Шаблон:Дрозд») is no meaning.
    // (a «meaning» that is only a label — Arsch «вульг.» — is no meaning)
    const own = list(language === 'ru' ? p.ru : p.en).filter(m => !/Шаблон:|^:/u.test(m) && !onlyLabels(m)), en = list(p.en);
    // (a part of twin cards its form does not tell apart — Band: der «том», das «лента», die «группа» — names every card: genderCards)
    const n = Array.isArray(p.genderCards) ? Infinity : shownCount(Infinity);
    // (each part in the pack) a pack language: the part's text in the pack
    // (p.pack[code], filled by pack-translations.js — its own card or the pack's dictionary), else its English with the pack's mark
    // «English: » (none when the pack's phrases are not loaded — the plain English card). language: the line's language.
    if (isPack(language)) {
      // (the pack's text keeps its brackets — «troszczyć (się)»; the English one as the English card shows it)
      const mine = meaningParts(String(p.pack?.[language] || ''));
      if (mine.length) return {text:(n === Infinity ? mine : mine.slice(0, 2)).join('; '), rest:Math.max(0, mine.length - 2), language};
      return own.length ? {text:`${englishPrefix(language)}${(n === Infinity ? own : own.slice(0, 2)).join('; ')}`, rest:Math.max(0, own.length - 2), language:'en'} : {text:'', rest:0};
    }
    if (own.length) {
      // The two shown meanings are the first ones without a rude label; all meanings (ещё N значений) in their
      // order, a rude one with its label. A part whose every meaning is rude shows the first one with its label (never empty).
      const codes = language === 'ru' && p.source !== 'main' && p.ruLabels ? partCodes(p.ruLabels) : null;
      // The rude label codes of an external part meaning (Russian).
      const rudeCodes = m => (codes?.get(labelKey(m)) || []).filter(c => RUDE_LABELS.has(LABEL_BY_CODE.get(c)?.id));
      // Is a part meaning rude (own: by its leading bracket; external: by its Russian codes)?
      const rude = m => language === 'ru' && !p.ownText && (p.source === 'main' ? RUDE_OWN.test(m) : rudeCodes(m).length > 0);
      // An external part meaning with its rude label written before it.
      const marked = m => { const c = p.source === 'main' ? [] : rudeCodes(m);
        return c.length ? `${shownLabels(c, 'ru', false).map(l => l.short).join(' ')} ${m}` : m; };
      const plain = own.filter(m => !rude(m)), short = plain.length ? plain.slice(0, 2) : [own[0]];
      const shown = n === Infinity ? own : short;
      return {text:shown.map(m => plain.length && !rude(m) ? m : marked(m)).join('; '), rest:Math.max(0, own.length - short.length)};
    }
    return language === 'ru' && en.length ? {text:`английский: ${en.slice(0, n).join('; ')}`, rest:Math.max(0, en.length - 2)} : {text:'', rest:0};
  }
  // The lines of the card: every part on a line of its own — «Bauch — живот», «Höhe — высота; уровень»;
  // a half-suffix or a suffix explanation last, as in the word. A line of a part with an own card and more meanings carries the
  // part's entry id and the number of the meanings not shown.
  // a name read literally — one line «буквально: Weiß + Kopf — белый + голова», the first meaning of
  // each part (as for other names, no translation of the name itself).
  // (20.12, languages chat) in a pack language each part takes the pack's first meaning as the parts of other words do (p.pack: its
  // card's text, the pack's dictionary; none → the English with the pack's mark «angielski: »), «literally» from reader.json; the
  // line's language: the pack's when a part is in it (nameLiteralLanguage). RU / EN unchanged.
  function nameLiteral(f, language) {
    // The literal reading of a name made of parts: «буквально: Weiß + Kopf — белый + голова».
    const mark = isPack(language) ? englishPrefix(language) : 'английский: ';
    // (its first meaning up to its first comma; in a pack language «;» and «,» outside brackets only — «wał (z ziemi, kamieni itp.)»
    // stays whole; RU / EN as before)
    const firstPiece = t => isPack(language) ? beforeOutsideBrackets(beforeOutsideBrackets(t, ';'), ',')
      : t.split(/;\s*/u)[0].replace(/^([^,]*),.*$/u, '$1');
    const first = p => { const m = formationMeaning(p, language).text, k = mark && m.startsWith(mark) ? mark.length : 0;
      return m.slice(0, k) + firstPiece(m.slice(k)); };
    // The first meaning of a part (up to its first comma).
    const label = (p, k) => `${k === 0 || p.pos === 'Nomen' ? p.text.charAt(0).toUpperCase() + p.text.slice(1) : p.text}${p.link ? `(${p.link})` : ''}`;
    const last = f.parts.length - 1;
    const names = f.parts.map((p, k) => k === last ? formationName(p) : label(p, k)).join(' + ');
    return `${L(language, 'буквально', 'literally')}: ${names} — ${f.parts.map(first).join(' + ')}`;
  }
  // A text up to the first separator outside brackets, trimmed (the whole text when there is none).
  function beforeOutsideBrackets(text, separator) {
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === separator && depth === 0) return text.slice(0, i).trim();
    }
    return text;
  }
  // The language of a name's literal line: a pack's when a part is in it (else English, the parts' mark), as formation cards.
  function nameLiteralLanguage(f, language) {
    return !isPack(language) ? language : f.parts.some(p => formationMeaning(p, language).language === language) ? language : 'en';
  }
  // One line «name — meaning», signed with the word it belongs to: a part of a compound / the base of a diminutive and the
  // plain verb under a reflexive «sich X» without its own meaning — never shown as the meaning of the whole.
  function namedLine(name, text, more = 0, entryId = null) { return {text:`${name} — ${text}`, more, entryId}; }
  // One line «name — text» of a card of parts.
  function formationLines(f, language) {
    if (f.kind === 'particle-verb') return particleVerbLines(f, language);
    if (f.kind === 'name') return [{text:nameLiteral(f, language), more:0, entryId:null}];
    // (2в) a part of a paired word repeating its neighbour (Bi-Ba): the one fixed line
    if (f.kind === 'reduplication') { const t = FORMATION_TEXT.reduplication;
      return [isPack(language) ? {text:L(language, ...t), more:0, entryId:null, language:packPhrase(language, t[1], t[0]) ? language : 'en'} : {text:L(language, ...t), more:0, entryId:null}]; }
    // The line of one part: its name and meaning, signed «Возможно, от» for a derived base.
    const gloss = (p, prefix = '') => { if (p.pos === 'Name' && p.source === 'name') return nameLine(p);
      const m = formationMeaning(p, language);
      // «ещё N значений» for every part, own or external: the external meanings are in the split whole.
      const line = namedLine(`${prefix}${formationName(p)}`, m.text, m.rest, p.dictionaryId || null);
      return m.language ? {...line, language:m.language} : line; };
    // (a pack language: a fixed line is the pack's phrase or the English one — its language)
    const fixed = (text, ru = null, en = null) => isPack(language) && en != null ? {text, more:0, entryId:null, language:packPhrase(language, en, ru) ? language : 'en'} : {text, more:0, entryId:null};
    // a part read as a name: «Schiller — имя», the line of the table (a pack's phrase or the English one)
    const nameLine = p => fixed(`${formationName(p)} — ${L(language, ...FORMATION_TEXT.name)}`, ...FORMATION_TEXT.name);
    // A diminutive — the base's parts, the last one marked «(уменьш.)»: «Spatz — воробей (уменьш.)»,
    // «Rock — юбка · Tasche — карман (уменьш.)».
    // a feminine in -in: the masculine word's parts and meaning («Kommissar — комиссар»)
    if (f.kind === 'feminine') return f.parts.map(p => gloss(p));
    // (an old -mal spelling: a form with two own cards — einige, einig — both lines, as a compound part with two readings)
    // (a part with more readings — alt, its alt … — a line for each)
    const readings = p => p ? [p, ...readings(p.alt)] : [];
    if (f.kind === 'old-spelling') return f.parts.flatMap(p => readings(p).map(r => gloss(r)));
    if (f.kind === 'diminutive') return f.parts.map((p, k) => { const g = gloss(p);
      return k === f.parts.length - 1 && g.text ? {...g, text:`${g.text} ${L(language, '(уменьш.)', '(diminutive)')}`} : g; });
    if (f.kind === 'compound') {
      const parts = f.half ? f.parts.slice(0, -1) : f.parts;
      // the lines follow the parts of the word, as the heading (eulenfrei = Eule(n) + frei: Eule — …, then -frei)
      // (a part with two readings — a noun and a verb stem, Fließ- / fließen: both lines, the form does not choose)
      return [...parts.flatMap(p => readings(p).map(r => gloss(r))), ...(f.half ? [fixed(L(language, ...HALF_SUFFIX[f.half]), ...HALF_SUFFIX[f.half])] : [])];
    }
    const b = f.base;
    if (f.prefix === 'un') return [fixed(L(language, ...FORMATION_TEXT.un), ...FORMATION_TEXT.un), gloss(b)];
    if (f.suffix === 'erei') { const t = FORMATION_TEXT.erei[b.pos === 'Verb' ? 'Verb' : 'Nomen']; return [gloss(b), fixed(L(language, ...t), ...t)]; }
    if (FORMATION_TEXT[f.suffix]) return [gloss(b), fixed(L(language, ...FORMATION_TEXT[f.suffix]), ...FORMATION_TEXT[f.suffix])];
    // a noun from a present participle (der/die Mitarbeitende): «От mitarbeiten — …», as the card of a noun from a verb
    if (f.participle) { const g = gloss(b); return [{...g, text:fromText(formationName(b), formationMeaning(b, language).text, language)}]; }
    return [gloss(b, `${L(language, 'Возможно, от', 'Possibly from')} `)];
  }
  // A joined particle + verb that no dictionary has, explained by its parts as a compound is (formationCard)
  // «hinab — вниз (туда)» · «rutschen — буксовать; скользить» — the parts, not a guess of the meaning in
  // the sentence. The verb line shows two meanings; an own card with more gives «ещё N значений →».
  // Two own cards of the verb (ziehen «тянуть» / «переезжать») — a line each.
  function particleVerbLines(f, language) {
    // The lines of a particle verb read by its parts: the particle line, then one line per verb card.
    const line = v => {
      // (the reflexive card of the rest — sich hindurchschlängeln, sich hinabbeugen, advisor 15.12: the line is that card as the reader
      // shows it alone — «sich beugen — наклониться», «sich schlängeln — to move in a snakelike manner»)
      if (v.construction?.id === 'reflexive-verb') { const c = cardBase({candidates:[v]}, v, {language});
        if (c.text && !c.missing) return {text:/ — /u.test(c.text) ? c.text : `${c.heading} — ${c.text}`, more:c.more || 0, entryId:ownCard(v) ? v.dictionaryId || null : null, shown:c.textLanguage || language}; }
      let parts = meaningParts(brief(v, language)), shown = language, prefix = '';
      if (!parts.length && language !== 'en') { parts = meaningParts(brief(v, 'en')); shown = 'en'; prefix = englishPrefix(language); }
      const own = ownCard(v), rest = own ? Math.max(0, meaningParts(v.translation?.[shown] || '').length - 2) : 0;
      return {text:`${v.lemma} — ${prefix}${parts.slice(0, shownCount(Infinity)).join('; ')}`, more:rest, entryId:own ? v.dictionaryId || null : null, shown};
    };
    // (a particle without a meaning of its own in the table — ab-, aus-, nach- — is shown bare: «ab- · fressen — to eat»)
    const particleMeaning = f.particle[language] || f.particle.en;
    // (each part in the pack) a pack language: the particle's own text (f.particle[code], pack-translations.js),
    // else the English one with the pack's mark
    if (isPack(language)) {
      const own = packPhrase(language, f.particle.en, f.particle.ru) || f.particle[language], text = own || f.particle.en;
      return [{text:text ? `${f.particle.form} — ${own ? '' : englishPrefix(language)}${text}` : `${f.particle.form}-`, more:0, entryId:null, ...(text ? {language:own ? language : 'en'} : {})},
        ...(f.verbs || [f.verb]).map(v => { const l = line(v); return {...l, language:l.shown}; })];
    }
    return [{text:particleMeaning ? `${f.particle.form} — ${particleMeaning}` : `${f.particle.form}-`, more:0, entryId:null}, ...(f.verbs || [f.verb]).map(line)];
  }
  // The card: heading «hinabrutschen = hinab + rutschen», the grammar of the verb form (Präteritum, Perfekt mit … and its
  // highlight), one line per part.
  function particleVerbCard(resolution, candidate, options) {
    const f = candidate.formation, language = textLanguage(options.language), lookup = options.lookup || (() => null);
    // The verb is the card's verb (lemma herabrutschen): its construction names it (Konjunktiv II mit hinabrutschen, not the
    // auxiliary's label of another verb).
    const verb = {...f.verb, lemma:f.lemma, ...(candidate.construction ? {construction:candidate.construction} : {}),
      ...(candidate.formFeatures ? {formFeatures:candidate.formFeatures} : {})};
    const base = cardBase(resolution, verb, options);
    const lines = particleVerbLines(f, language).map(l => ({text:l.text, more:l.more, helpEntry:l.entryId ? lookup({id:l.entryId}) : null, ...(l.language ? {language:l.language} : {})}));
    for (const l of lines) if (!l.helpEntry) l.more = 0;
    // a particle with an own card (heraus, herab, hinein — Adverb) is a part of the details too.
    if (lines[0] && !lines[0].helpEntry) lines[0].helpEntry = lookup({word:f.particle.form, type:'Adverb'}) || null;
    // The verb's label segments are the verb's meaning, not the parts: dropped (the browser shows segments before lines).
    const {segments: _segments, segmentPrefix: _prefix, ...rest} = base;
    // a separated particle (eilte … hinaus) — the joined word is in no dictionary, so it is not the
    // heading: the parts only, «hinaus- + eilen», the meanings of the parts from their cards, the grammar of the verb.
    const split = candidate.construction?.id === 'directional-split';
    // (the grammar line as for the other separable verbs — «Trennbares Verb · Präteritum»: the split, and a joined form the resolver finds
    // separable (formation.joinedSeparable — herabgefallen, sich durchgekämpft; not a joined finite durch- / über- … form), whatever the
    // language shown; tests chat 22.12)
    if ((split || f.joinedSeparable) && typeof rest.grammar === 'string') rest.grammar = rest.grammar.replace(/^Verb\b/u, 'Trennbares Verb');
    // (a pack language: the lines are English unless a verb line has the pack's text — the popup's lang attribute)
    const linesLanguage = isPack(language) && !particleVerbLines(f, language).some(l => l.shown === language) ? 'en' : language;
    // (the reflexive card of the rest names its sich: hindurchschlängeln = hindurch + sich schlängeln, advisor 15.12)
    const verbName = f.verb.construction?.id === 'reflexive-verb' && !/^sich\s/u.test(String(f.verb.lemma || '')) ? `sich ${f.verb.lemma}` : f.verb.lemma;
    // (a rest without a reflexive reading of its own: the whole verb names its sich, the rest is the plain verb — sich hindurchzwängen =
    // hindurch + zwängen; a free dative sich with an object names none, as the reflexive card of the rest — durchkämpfen = durch + kämpfen)
    const heading = !f.restWithoutSich ? `${f.lemma} = ${f.particle.form} + ${verbName}`
      : `${f.verb.construction?.freeDative ? '' : 'sich '}${f.lemma} = ${f.particle.form} + ${f.verb.lemma}`;
    return {...rest, heading:split ? `${f.particle.form}- + ${verbName}` : heading, text:lines.map(l => l.text).join(' · '), lines,
      textLanguage:linesLanguage, missing:false, derived:true, note:'', more:0, helpEntry:null};
  }
  // One line of text (Wortschatz, alternatives, tools): the lines joined with « · ».
  const formationText = (f, language) => formationLines(f, language).map(l => l.text).join(' · ');
  // The lines of a word formation joined into one text.
  function formationCard(candidate, language, lookup = () => null) {
    // The card of a word explained by its parts (compound, derived word, name, particle verb).
    const f = candidate.formation, cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    // (2в) a part of a paired word (Bi-Ba-Butzemann → Bi, Ba): the part as written, no grammar, the fixed line; the repeating parts lit
    if (f.kind === 'reduplication') {
      const [line] = formationLines(f, language);
      return {heading:f.lemma, grammar:'', text:line.text, lines:[{text:line.text, more:0, helpEntry:null}], textLanguage:line.language || language, missing:false, derived:true,
        note:'', more:0, spans:candidate.compound?.spans || null, helpEntry:null};
    }
    if (f.kind === 'name') {
      const text = nameLiteral(f, language);
      return {heading:f.lemma, grammar:'Name', text, lines:[{text, more:0, helpEntry:null}], textLanguage:nameLiteralLanguage(f, language), missing:false, derived:true,
        note:'', more:0, spans:null, helpEntry:null};
    }
    // an old joined spelling (das nächstemal): «nächstemal = das nächste Mal», «Adverb · alte Schreibung», a line for each part
    if (f.kind === 'old-spelling') {
      const lines = formationLines(f, language).map(l => ({text:l.text, more:l.more, helpEntry:l.entryId ? lookup({id:l.entryId}) : null, ...(l.language ? {language:l.language} : {})}));
      return {heading:`${f.lemma} = ${f.expansion}`, grammar:`${f.pos} · alte Schreibung`, text:lines.map(l => l.text).join(' · '), lines,
        textLanguage:isPack(language) ? lines.some(l => l.language === language) ? language : 'en' : language, missing:false, derived:true, note:'', more:0, spans:null, helpEntry:null};
    }
    let heading = `${f.gender ? f.gender + ' ' : ''}${f.lemma}`, marks = [];
    if (f.number === 'plural') marks.push('Plural');
    // (advisor 8.12) the pack dictionary's record of the whole compound (Waldameise «mrówka leśna», not «las · mrówka») — as the
    // whole Russian record: a compound read by its parts (a name split stays as it is; the resolver splits nouns and adjectives only); the
    // card's text without the record's labels (labelledText), as a dictionary card shows it
    const wholePack = f.kind === 'compound' && !f.maybeName && !!candidate.packTranslation;
    const wholeText = String(candidate.labelledText?.[language] || candidate.translation?.[language] || '').trim();
    // a whole-word translation in the interface language: the Russian record (wholeRu), a pack's own word or its record of the whole
    const wholeRu = language === 'ru' && candidate.wholeRu?.meanings?.length;
    // (not a card of the window of a word's splits — splitWay: the pack's text of the whole would make its choices one; the Russian whole record
    // of such a word is shown instead of the window — reader-model)
    const wholeOwn = isPack(language) && !candidate.splitWay && (candidate.packTranslation?.own || wholePack) && wholeText;
    if (f.kind === 'compound') {
      const noun = f.pos === 'Nomen', last = f.parts.length - 1;
      // The name of a part in the heading: a half-suffix or suffix with its hyphen, a noun with its capital, the linking letters.
      const label = (p, k) => {
        // (a place + -er: Offenburger = Offenburg + -er)
        if (k === last && (f.half === 'er' || f.half === 'ig')) return `-${f.half}`;
        const text = k === last ? (noun ? cap(f.number === 'plural' ? p.surface : p.lemma.toLowerCase()) : p.text)
          : (noun && k === 0 || p.pos === 'Nomen' ? cap(p.text) : p.text);
        return `${text}${p.link ? `(${p.link})` : ''}`;
      };
      // (advisor 8–9.12) with a whole-word translation shown, the heading is the word alone — no «= A + B», as there is no line of
      // the parts; the grammar keeps «Kompositum»
      if (!wholeRu && !wholeOwn) heading += ` = ${f.parts.map(label).join(' + ')}`;
      marks.push('Kompositum');
      // a comparative / superlative last part: the degree of the word (goldgieriger — «Adjektiv · Kompositum · Komparativ»)
      if (!noun && candidate.formFeatures?.degree) marks.push(candidate.formFeatures.degree);
    } else if (f.kind === 'feminine') marks.push(`weibliche Form von ${f.baseLemma.charAt(0).toUpperCase()}${f.baseLemma.slice(1)}`);
    else if (f.kind === 'diminutive') marks.push(`Verkleinerung von ${f.baseLemma.charAt(0).toUpperCase()}${f.baseLemma.slice(1)}`);
    else marks.push(f.prefix === 'un' ? `un- + ${f.base.lemma}` : `aus ${f.base.pos === 'Nomen' ? 'Nomen' : f.base.pos === 'Verb' ? 'Verb' : 'Adjektiv'} ${formationName(f.base)}`);
    let lines = formationLines(f, language).map(l => ({text:l.text, more:l.more, helpEntry:l.entryId ? lookup({id:l.entryId}) : null, ...(l.language ? {language:l.language} : {})}));
    // a whole Russian record of the word (Fechtmeister «тренер по фехтованию», not «фехтовать · мастер»):
    // its meanings instead of the parts, in the Russian interface; the heading and the grammar stay those of the split
    if (wholeRu) { const m = fit(candidate.wholeRu.meanings.join('; ')); lines = [{text:m.text, more:m.rest, helpEntry:null}]; }
    // (05.12.2026, Alena) a pack's own word for the whole (lang/<code>/own-words: Familienkreis «aile çevresi») — instead of its parts, as the
    // whole Russian record; the heading and the grammar stay those of the split
    // and the pack dictionary's record of the whole compound (wholePack above)
    if (wholeOwn) {
      const m = fit(wholeText); lines = [{text:m.text, more:m.rest, helpEntry:null, language}];
    }
    // a split with a place-name / surname head and no sign before it: «Name / Nomen · Kompositum» — both readings shown
    const grammar = (f.maybeName ? 'Name / ' : '') + [f.pos, ...marks].join(' · ');
    // (a pack language: the card's language is the pack's when a line has the pack's text, else English; each line keeps its own —
    // the popup's lang attribute)
    const linesLanguage = isPack(language) ? lines.some(l => l.language === language) ? language : 'en' : language;
    return {heading, grammar, text:lines.map(l => l.text).join(' · '), lines, textLanguage:linesLanguage, missing:false, derived:true,
      note:'', more:0, spans:null, helpEntry:null};
  }
  // a word no reading found, with a whole Russian record: «Fangnetz · Nomen — рыболовная сеть …» (Russian only;
  // the Russian dictionary has no gender, so no article)
  function wholeCard(resolution, word, language) {
    const w = resolution?.wholeRu;
    if (language !== 'ru' || !w?.meanings?.length) return null;
    const m = fit(w.meanings.join('; '));
    return {heading:w.word || word, grammar:w.pos || '', text:m.text, more:0, textLanguage:'ru', missing:false, derived:true, note:'', spans:null, helpEntry:null};
  }
  // The name of a participle use — one function for the popup and the dictionary details
  // (reader/bibliothek.js); null for an adjective use. Which own card is a participle at all is the resolver's (participleCard:
  // participle_of without meaning_differs; X-er with no noun after it — Komparativ).
  const participleName = usage => usage?.kind === 'participle-I' ? 'Partizip I' : usage?.kind === 'participle-II' ? 'Partizip II' : null;
  // «самый» before each adjective meaning of the card (слабый; слабо → самый слабый); an adverb meaning (-о / -е) is left out
  const superlativeRu = meaning => { const parts = meaningParts(meaning).map(p => p.trim()).filter(Boolean);
    const adjectives = parts.filter(p => /(?:ый|ий|ой)(?:\s*\(.*\))?$/u.test(p.split(/,\s*/u)[0]));
    return (adjectives.length ? adjectives : parts.slice(0,1)).map(p => `самый ${p}`).join('; '); };
  // «От X — meaning» / «From X — meaning» in the popup language.
  const fromText = (source, meaning, language) => L(language, 'От {0} — {1}', 'From {0} — {1}', source, meaning);
  // Dictionary meaning on the chosen language; RU without a Russian value keeps the English one marked.
  function meaningText(candidate, language, inline = false) {
    // (a pack language without a text of its own: the English meaning, as an English card shows it)
    if (isPack(language) && !brief(candidate, language, inline)) {
      // (ENGLISH_BY_PARTS: a verb read by its parts — its lines, each in its own language)
      const lines = englishPartsLines(candidate, language);
      if (lines) return {text:lines.map(l => l.text).join(' · '), language, more:0,
        lines:lines.map(l => ({text:l.text, more:0, helpEntry:null, ...(l.language ? {language:l.language} : {})}))};
      // (with the pack's line for «English: » that mark stands before the English text, as «английский: » in Russian)
      const english = meaningText(candidate, 'en', inline), mark = englishPrefix(language);
      return english && mark ? {...english, text:`${mark}${english.text}`, prefix:`${mark}${english.prefix || ''}`} : english;
    }
    { const lines = ownPartsLines(candidate, language);
      if (lines) return {text:lines.map(l => l.text).join(' · '), language, more:0, lines:lines.map(l => ({text:l.text, more:0, helpEntry:null}))}; }
    if (inline) { const own = brief(candidate, language, true), en = !own && language === 'ru' ? brief(candidate, 'en', true) : '';
      return own ? {text:own, language, more:hiddenMeanings(candidate, language)} : en ? {text:`английский: ${en}`, language:'en', more:hiddenMeanings(candidate, 'en')} : null; }
    const own = brief(candidate, language);
    if (own) { const shown = withExtra(candidate, language, own, labelSegments(candidate, language, language));
      return {text:shown.text, language, more:hiddenMeanings(candidate, language), segments:shown.segments}; }
    const english = language === 'ru' ? brief(candidate, 'en') : '';
    if (english) return {text:`английский: ${english}`, language:'en', more:hiddenMeanings(candidate, 'en'),
      segments:labelSegments(candidate, 'en', 'ru'), prefix:'английский: '};
    return null;
  }
  // An own dictionary entry (the base of «От lernen — …» lines): fit(), like own cards.
  function entryFit(entry, language) {
    if (!entry) return {text:'', rest:0};
    return fit(language === 'ru' ? entry.translation_ru : language === 'en' ? entry.translation_en : entry[`translation_${language}`] || '');
  }
  /**
   * card(resolution, candidate, {word, language, lookup}) -> {heading, grammar, text, textLanguage, missing, more, spans, helpEntry}
   * more: meanings of an own card left out of the popup text (fit()), for the «ещё N значений» link.
   * lookup({id, word, type}) returns a dictionary entry or null (for help and "From …" lines).
   */
  const TENSE_MARK = /^(?:Präsens|Präteritum|Perfekt|Plusquamperfekt|Futur|Konjunktiv|Imperativ)/u;
  // The heading of a contraction: «war's = war + es», «hab (= habe)».
  function contractionHeading(c) {
    return c.kind === 'es' ? `${c.form} = ${c.parts[0]} + es` : `${c.form} (= ${c.parts[0]})`;
  }
  // a hyphen stub read as the whole word (Gold- und Silbermünzen) keeps the card of the whole word
  // and adds a line under the meaning; a stub without a whole word that is a function word (Aus- oder Umschalten) is «part of a word».
  function cardCore(resolution, candidate, options = {}) {
    const language = textLanguage(options.language);
    if (candidate?.wordFragment) return {heading:candidate.lemma, grammar:'', text:candidate.translation[language], textLanguage:language,
      missing:false, derived:true, note:'', more:0, spans:candidate.compound?.spans || null, helpEntry:null};
    // a single letter without a full stop (Warum mit M?, Wer A sagt …): «Buchstabe · буква „M“» — a shared
    // phrase of the display, translated by the packs; a pack without it — English
    if (candidate?.letter) {
      const own = language === 'ru' || language === 'en' || !isPack(language) ? '' : packPhrase(language, 'letter “{0}”', 'буква „{0}“');
      const shownLanguage = language === 'ru' || language === 'en' || own ? language : 'en';
      return {heading:candidate.lemma, grammar:'Buchstabe', text:own ? fill(own, [candidate.lemma]) : L(shownLanguage, 'буква „{0}“', 'letter “{0}”', candidate.lemma),
        textLanguage:shownLanguage, missing:false, derived:false, note:'', more:0, spans:null, helpEntry:null};
    }
    let model = wordCard(resolution, candidate, options);
    // an external word known only in English — its composition from our parts as a
    // line under the English text, in the Russian interface only; a hint, not a translation («состав:», as «(без sich)»).
    // (only under an English text: a card that already says it in Russian — «От missachten — …» — needs no parts)
    // (and a diminutive of such a word: «Lämmerschwanz — английский: lamb tail (уменьш.)»)
    // a record that only points to its base by the Kaikki link (resolver: candidate.formOf) —
    // «уменьш. от Maus — мышь», «устар. форма от Mörser — ступка», «разг. форма от nicht — не», «жен. к Krämer — …»; the base's text in
    // the popup language (a pack: its own text of the base, else English with the mark); only in place of the record's English text
    if (candidate?.formOf && model && !model.missing) {
      const english = language === 'en' || /^(?:английский: )/u.test(String(model.text || '')) || model.textLanguage === 'en' && language !== 'ru';
      const shown = english ? formOfText(candidate, language) : null;
      if (shown) {
        // (the record's own labels stay before the text — nich «разг.», Appel «colloq. reg.», Feldscherer «dated»)
        const labels = (model.segments || []).find(segment => segment?.labels?.length)?.labels;
        model = {...model, text:shown.text, textLanguage:shown.language, more:0, segments:labels ? [{labels, text:shown.text}] : undefined, segmentPrefix:undefined, formOf:true};
      }
    }
    // (a participle with its own record — drohend «threatening») the main text stays the record's; its verb
    // goes to a second line like «состав», the lemma only — «От drohen»: the verb's first meaning may be another sense (bestehend
    // «existing» — bestehen «сдать экзамен»), and the sense is not chosen (the Russian popup)
    if (candidate?.participleOf && language === 'ru' && model && !model.missing && !model.composition && candidate.participleOf.base)
      model = {...model, composition:{prefix:'', lines:[{text:`От ${candidate.participleOf.base}`, more:0}]}};
    if (candidate?.composition && language === 'ru' && /(?:^|— )английский: /u.test(String(model.text || ''))) {
      // (the lines of the «Kompositum» card itself — the same parts and the same meanings, two of them; a part
      // with more meanings is a button that opens them in the line, as «ещё N значений» of the card)
      const lines = formationLines(candidate.composition, 'ru').map(l => ({text:String(l.text || ''), more:l.more || 0}));
      // (a part without a Russian meaning — Palme — [[]] — gives no line: all parts or none)
      if (lines.length > 1 && lines.every(l => /\s—\s.*\p{L}/u.test(l.text) && !/[\[\]{}]/u.test(l.text)))
        model = {...model, composition:{prefix:'состав: ', lines}};
    }
    // a modal in Konjunktiv I (er könne) — the hint for reported speech under the meaning.
    // (also habe / sei / werde in Konjunktiv I — alone or in their Perfekt / Futur group, and the group's main verb)
    const konj1Group = ['perfect-group','werden-future'].includes(candidate?.construction?.id) && (candidate.construction.label === 'Konjunktiv I' || candidate.construction.mood === 'Konjunktiv I') && !candidate.construction.asIf;
    if (candidate?.formFeatures?.reportedSpeech && (candidate.construction?.id === 'modal-group' || !candidate.construction) || konj1Group) {
      const hint = L(language, 'косвенная речь: так говорят или думают другие', 'reported speech');
      model = {...model, note:model.note ? `${model.note}; ${hint}` : hint};
    }
    // a Funktionsverbgefüge (the resolver's posLabel of the group support_verb_construction) — the line of the type under the
    // meaning (advisor 8.12; pl / tr — the languages chat).
    if (candidate?.posLabel === 'Funktionsverbgefüge') {
      const line = L(language, 'глагол здесь служебный — смысл несёт существительное', 'Light verb: the noun carries the meaning.');
      model = {...model, note:model.note ? `${model.note}; ${line}` : line};
    }
    // a card found through the new spelling names the old one (läßt — old spelling of lässt).
    const ref = resolution?.formReference;
    if (ref?.oldSpelling && candidate && candidate.source === 'main') {
      const line = L(language, 'старое написание: {0} = {1}', 'old spelling: {0} = {1}', ref.form, ref.target);
      model = {...model, note:model.note ? `${model.note}; ${line}` : line};
    }
    // a colloquial short particle read as the full one (reingeschaut — hereingeschaut)
    if (ref?.colloquial && candidate) {
      const line = L(language, 'разг.: {0} = {1}', 'colloquial: {0} = {1}', ref.form, ref.target);
      model = {...model, note:model.note ? `${model.note}; ${line}` : line};
    }
    // uns of lass uns — its own meaning and the line «здесь: lass uns …».
    if (candidate?.construction?.id === 'lassen-infinitive' && candidate.construction.sense === 'letUs' && candidate.item?.type === 'Pronomen') {
      const line = L(language, 'здесь: lass uns … — «давай(те) …»', 'here: lass uns … — “let’s …”');
      model = {...model, note:model.note ? `${model.note}; ${line}` : line};
    }
    // so «здесь: то, тогда»: so resuming the clause before it — the so card stays, the line is added.
    if (resolution?.soResumptive && candidate && candidate === resolution.selected) {
      const line = L(language, 'здесь: то, тогда (часто не переводится)', 'here: then (often not translated)');
      model = {...model, note:model.note ? `${model.note}; ${line}` : line};
    }
    const e = resolution?.ellipsis;
    if (!e || e.partOnly || !candidate || candidate !== resolution.selected) return model;
    if (!model.spans && candidate.compound?.spans) model.spans = candidate.compound.spans;
    const line = L(language, '{0}- = {1}: конец слова взят из {2}', '{0}- = {1}: the ending is from {2}', e.stub, e.word, e.next);
    return {...model, note:model.note ? `${model.note}; ${line}` : line};
  }
  // the number of meanings a text shows («a; b (c; d); e» — 3), for «ещё N значений».
  // Meanings split at ";" outside brackets, as shown; a bracket the data left open (Darum «за это (то, него, неё, них];
  // для этого») splits at every ";", so a hidden meaning is never counted as none.
  const meaningCount = text => {
    const value = String(text || '');
    if ((value.match(/\(/g) || []).length === (value.match(/\)/g) || []).length) return meaningParts(value).length;
    return new Set(value.split(';').map(v => v.replace(/\s+/g, ' ').trim()).filter(Boolean)).size;
  };
  // How many meanings the short text leaves out of the full one.
  const hiddenCount = (short, full) => Math.max(0, meaningCount(full) - meaningCount(short));
  /**
   * Every card, own or external, counts the meanings its short text leaves out (`more`, and
   * `more` of each line of a card of parts); card(…, {all:true}) is the same card with all meanings, shown in the popup
   * by «ещё N значений ↓». An own card counts by fit().
   */
  // (a pack language: a card shown in English (no text of the pack — the whole English card) gets the mark
  // «English: » of the pack (as «английский: » in Russian) before its text; ru / en get no mark
  function card(resolution, candidate, options = {}) {
    const model = cardShown(resolution, candidate, options), language = textLanguage(options.language);
    // a pack language, a card with no text in any language (an external verb no dictionary translates — bespannen): the
    // message «not found» in the pack's language when reader.json has it (as an own card's message), never the English one
    if (isPack(language) && model?.missing && model.textLanguage === 'en') {
      const own = packPhrase(language, NO_TRANSLATION.en, NO_TRANSLATION.ru);
      if (own) return {...model, text:own, textLanguage:language};
    }
    if (!isPack(language) || !model || model.textLanguage !== 'en' || model.missing || model.lines || !model.text) return model;
    // (no second mark: a text composed around an English meaning carries the mark already — in its text or in its segments' prefix)
    const mark = englishPrefix(language);
    // (no English line without the mark) the note of an English card is English too — it carries the mark as well
    const note = mark && model.note && !String(model.note).includes(mark) ? {note:`${mark}${model.note}`} : {};
    if (!mark || String(model.text).includes(mark) || String(model.segmentPrefix || '').includes(mark)) return {...model, ...note};
    return {...model, ...note, text:`${mark}${model.text}`, ...(model.segments ? {segmentPrefix:`${mark}${model.segmentPrefix || ''}`} : {})};
  }
  // The card as shown: the full one with options.all, otherwise the short one with its count of hidden meanings.
  function cardShown(resolution, candidate, options = {}) {
    if (options.all) return withAll(() => cardBase(resolution, candidate, options));
    const model = cardBase(resolution, candidate, options);
    if (ALL) return model;
    const full = withAll(() => cardBase(resolution, candidate, options));
    if (model.lines && full.lines?.length === model.lines.length)
      return {...model, more:0, lines:model.lines.map((l, i) => ({...l, more:hiddenCount(l.text, full.lines[i].text)}))};
    if (model.missing || model.lines || !model.text) return model;
    return {...model, more:hiddenCount(model.text, full.text)};
  }
  // The card of a word: «no translation», a word read by its parts, otherwise its heading, grammar line and meaning.
  function wordCard(resolution, candidate, options = {}) {
    const language = textLanguage(options.language), word = options.word || resolution?.form || '';
    const lookup = options.lookup || (() => null);
    if (!candidate) return {heading:word, grammar:'', text:say(NO_TRANSLATION, language), textLanguage:language, missing:true, spans:null, helpEntry:null};
    // an external full verb without a meaning in this language (herabfallen in English) shows its parts.
    // (the full verb or its parts — a choice: for a pack language decided as in English)
    const decide = isPack(language) ? 'en' : language;
    if (candidate.directionalSimple && (!brief(candidate.directionalFull || candidate, decide) || candidate.directionalPhrase?.[decide])) candidate = candidate.directionalSimple;
    if (candidate.formation?.kind === 'particle-verb') return particleVerbCard(resolution, candidate, options);
    if (candidate.formation) return formationCard(candidate, language, lookup);
    const confirmed = !!options.confirmed;
    const k = constructionMarks(candidate, confirmed, options.marksLanguage ? textLanguage(options.marksLanguage) : language);
    let headingText = heading(candidate), type = partOfSpeech(candidate, confirmed), marks = [...k.marks], text = null, helpEntry = candidate.item || null, more = 0;
    // an external initialism / acronym keeps the spelling of the text: USA, not «Usa» (the external
    // dictionary keeps its keys in lowercase)
    // (or a record whose English text writes the word in this spelling: NATO «NATO»)
    // also over the dictionary's own spelling of the heading (kW, not «KW»; PaK, not «PAK»)
    if (candidate.source === 'fallback' && word && word.toLowerCase() === String(candidate.lemma || '').toLowerCase() && word !== word.toLowerCase() &&
        (/^(?:initialism|acronym|abbreviation)\b/iu.test(String(candidate.translation?.en || '')) ||
         word.length > 1 && word === word.toUpperCase() && String(candidate.translation?.en || '').split(/[^\p{L}\p{N}]+/u).includes(word)))
      headingText = headingText.replace(new RegExp(`${candidate.lemma.charAt(0).toUpperCase()}${candidate.lemma.slice(1).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'iu'), word);
    // An expression's line mirrors the line of its verb's
    // card on its own part (resolver: expressionVerb) — «Verb» becomes «Feste Wendung» / «Ausdruck»; «mit X» goes when X is the
    // expression's own verb (it is the expression itself), so are «Reflexiv» of a heading with sich and the verb's preposition
    // pattern. es ward ihnen das Urteil gesprochen — «Feste Wendung · Präteritum · Passiv»; Mach dir keine Sorgen — «… · Imperativ».
    // A chain of another verb (wurde … geboren — Passiv mit gebären, the participle is a word of the heading) is not taken: the
    // tense the resolver established stays (Präteritum).
    let exprSpans = null;
    const ev = candidate.construction?.id === 'recorded-construction' ? candidate.expressionVerb : null;
    const evChain = ev?.candidate?.construction?.lemma ? verbBase(ev.candidate.construction.lemma) : ev?.verb;
    if (ev && ev.candidate && evChain === ev.verb) {
      // (the line of an expression names its own verb only — not a second infinitive after und)
      const evCandidate = ev.candidate.construction?.coordinatedLemma ? {...ev.candidate, construction:{...ev.candidate.construction, coordinatedLemma:null}} : ev.candidate;
      // (the state group of a haben-only verb gives an expression no line — no tense inside an
      // expression: Als das Urteil gesprochen war → «Feste Wendung»)
      // (the «Partizip II» of a lone participle form is the verb's own line, not the expression's)
      const line = ev.candidate.construction?.stateOnly ? [] : cardBase(ev.resolution, evCandidate, {...options}).grammar.split(' · ').slice(1)
        .filter(m => !(m === 'Partizip II' && ev.candidate.formFeatures?.participleOnly));
      // (no «Reflexiv» in the line of an expression: a reflexive pronoun of the heading or of its parts is the expression itself — sich, uns in
      // wir sehen uns, sich … aufgehoben fühlen; one outside the heading of an expression with no sich is its dative — Macht euch das Spaß?
      // (488), advisor 8.12, group В)
      marks = line.map(m => m.replace(new RegExp(` mit (?:sich )?${ev.verb.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'u'), ''))
        .filter(m => m && m !== 'Reflexiv' && !/\+\s*(?:Akkusativ|Dativ|Genitiv|Infinitiv)/u.test(m));
      // (the verb's line says nothing — a plain Verb: the tense the resolver established stays: es gibt — gäbe «Konjunktiv II»)
      if (candidate.expressionTense && !marks.length) marks.push(candidate.expressionTense);
      // (the highlight is the expression plus the auxiliary / modal of its verb's chain)
      const extra = (ev.chainWords || []).filter(x => !(k.spans || []).some(y => y.start === x.start));
      if (extra.length && k.spans) exprSpans = [...k.spans, ...extra].sort((a, b) => a.start - b.start);
    }
    const explanation = candidate.explanation, usage = candidate.usage, contraction = candidate.contraction;
    if (explanation?.kind === 'superlative') {
      const base = lookup({id:explanation.baseId, word:explanation.baseLemma, type:'Adjektiv'});
      headingText = explanation.baseLemma;
      type = base ? (base.parts_of_speech?.length > 1 ? base.parts_of_speech.join(' / ') : base.type || 'Adjektiv') : 'Adjektiv';
      marks = ['Superlativ']; helpEntry = base;
    } else if (explanation?.kind === 'contraction') {
      const parts = String(explanation.expansion || '').split(/\s+/u).filter(Boolean);
      headingText = `${candidate.lemma} = ${parts.join(' + ')}`;
      type = POS_DE.contraction; marks = [];
      helpEntry = lookup({id:explanation.componentId, word:explanation.componentLemma, type:'preposition'});
    }
    if (pos(candidate) === 'article') headingText = word;
    // An established reflexive use names its verb with sich, also when the card
    // has no sich of its own (external verfestigen → «sich verfestigen»), as own reflexive cards.
    // Own cards keep their headword (machte sich Sorgen stays «machen»); only external verbs get sich.
    if (candidate.source === 'fallback' && candidate.construction?.id === 'reflexive-verb' && k.marks.includes('Reflexiv') && pos(candidate) === 'Verb' && !/^sich\s/u.test(headingText))
      headingText = `sich ${headingText}`;
    if (k.role === 'infinitiveParticle') type = 'Infinitivpartikel';
    if (usage?.role === 'attributive' || usage?.role === 'adverbial') {
      const participle = participleName(usage);
      if (participle && pos(candidate) === 'Verb') {
        // No own participle card: the source verb explains the form.
        const meaning = meaningText(candidate, language);
        // (the heading is the dictionary form of the participle from the verb's forms, not the declined form of
        // the text — die gestörte Nachtruhe → gestört, den schlafenden Kindern → schlafend; else the form of the text)
        const verbBase = String(candidate.lemma || '').replace(/^sich\s+/u, '');
        const dictionaryForm = usage.kind === 'participle-II' ? String(candidate.item?.perfect_form || '').trim().split(/\s+/u).pop()
          : usage.kind === 'participle-I' && /n$/u.test(verbBase) ? `${verbBase}d` : '';
        headingText = dictionaryForm && String(usage.form || '').toLowerCase().startsWith(dictionaryForm.toLowerCase()) ? dictionaryForm : usage.form; type = participle;
        // (a row of the window / «Other meanings»: the verb's lemma — einlassen, sich einlassen — so that the verbs of one participle differ;
        // the selected card keeps the participle; advisor 23.12, design chat agreed)
        if (options.row) headingText = String(candidate.lemma || headingText);
        // (English inside a line always with the mark; the frame «От X —» in the language shown — any language shown,
        // EN unchanged: there the meaning is of the language shown)
        const other = meaning && meaning.language && meaning.language !== language;
        text = !meaning ? null : other ? {text:fromText(candidate.lemma, meaning.text, language), language:meaning.language,
          ...(meaning.segments ? {segments:meaning.segments, prefix:`${fromText(candidate.lemma, '', language)}${meaning.prefix || ''}`} : {})}
          : {text:fromText(candidate.lemma, bare(meaning), meaning.language), language:meaning.language,
          // the labels cut from the source text stand before the meaning after «От X —»
          ...(meaning.segments ? {segments:meaning.segments, prefix:`${meaning.prefix || ''}${fromText(candidate.lemma, '', meaning.language)}`} : {})};
        more = meaning?.more || 0;
      } else if (participle) type = participle;
      else if (usage.kind === 'comparative') marks.push('Komparativ');
      else if (usage.kind === 'superlative') marks.push('Superlativ');
    }
    const gerund = pos(candidate) === 'Nomen' && /^gerund of\s+([\p{L}\p{M}]+)/iu.exec(candidate.translation?.en || '');
    if (usage?.role === 'nominalized' || gerund) {
      // (a nominalized participle — die Bedienten, die Reisenden — is «aus Verb bedienen» too)
      const fromVerb = gerund || usage.kind === 'infinitive' || usage.kind === 'participle';
      // (a person noun of a verb base — der Reisende: «aus Verb reisen», its own meaning «путешественник» stays)
      const labelVerb = fromVerb || usage.kind === 'person' && usage.verb === true;
      const base = gerund ? gerund[1].trim() : usage.base;
      type = 'Nomen'; marks = [`aus ${labelVerb ? 'Verb' : usage?.kind === 'ordinal' ? 'Zahlwort' : 'Adjektiv'} ${base}`];
      if (usage?.kind === 'infinitive' || gerund) headingText = `das ${base.charAt(0).toUpperCase()}${base.slice(1)}`;
      // etwas Neues / nichts Besonderes — the -e form as the heading, without an article (Neue).
      else if (usage?.kind === 'adjective' && usage.marker) headingText = String(candidate.lemma || '').replace(/s$/u, '');
      const ownNoun = gerund ? compact(String(candidate.translation?.en || '').replace(/^gerund of[^;]*;?/iu, '')) : '';
      const baseEntry = lookup({id:usage?.baseDictionaryId, word:base, type:fromVerb ? 'Verb' : 'Adjektiv'});
      // The meaning part of a resolver label «… of «x»: meaning».
      const synthetic = value => String(value || '').split(/:\s*/u).slice(1).join(': ').trim();
      // An outside noun of this very nominalization with a meaning in this language (der Fremde
      // «незнакомец», die Alte «старуха», das Gute «добро») is shown as the noun itself, without «aus Adjektiv».
      // (a pack language without the noun's meaning in it: the base's pack text when there is one — viel Neues «Od neu — nowy»,
      // as Russian — else the English one, as an English card — der Gute «something good»)
      const packBaseReady = isPack(language) && !!(usage?.baseText?.[language] || usage?.externalBaseText?.[language] || entryFit(baseEntry, language).text);
      const nounMeaning = (!fromVerb || usage?.kind === 'participle') && compact(usage?.noun?.translation?.[language] || (isPack(language) && !packBaseReady ? usage?.noun?.translation?.en : '') || '');
      // A nominalized superlative (der Schwächste, die Klügste, meine Besten) — «aus Adjektiv X · Superlativ»; Russian
      // «самый» + the card's adjective meanings, not declined by gender (der / die / das alike); English the card's meaning as it is
      if (usage?.superlative && !nounMeaning) marks.push('Superlativ');
      // (etwas Besseres — «Nomen · aus Adjektiv gut · Komparativ», the meaning of the positive)
      if (usage?.comparative && !nounMeaning) marks.push('Komparativ');
      if (nounMeaning) { marks = []; text = {text:nounMeaning, language:isPack(language) && !usage?.noun?.translation?.[language] ? 'en' : language}; }
      else if (language === 'en' && ownNoun) text = {text:ownNoun, language};
      else {
        // a pack language: the own base card's pack text (pack-translations.js usage.baseText) — «Od alt — stary»
        // (06.12.2026) …, and the pack text of a base of the external dictionary (das Anziehen «Od anziehen — zakładać»): usage.externalBaseText of a
        // nominalized word, candidate.gerundBaseText of a «gerund of X» record — pack-translations.js, the base's pack dictionary record / own word
        // (the base's external record comes last, after the own base entry and the sibling's meaning: das Lieblichere keeps
        // «Od lieblich — miły …» of the sibling record)
        const packBase = isPack(language) ? usage?.baseText?.[language] || '' : '';
        const own = packBase ? fit(packBase) : entryFit(baseEntry, language), ownEn = entryFit(baseEntry, 'en');
        const packExternal = isPack(language) ? fit(usage?.externalBaseText?.[language] || (gerund ? candidate.gerundBaseText?.[language] : '') || '') : {text:'', rest:0};
        // without an own card of the base, the base word's external record among the candidates
        // gives its meaning (das Grinsen — «От grinsen — скалиться, усмехаться»; das Glucksen — «From glucksen — to gurgle»
        // instead of «verbal noun»).
        const sibling = !baseEntry ? (resolution?.candidates || []).find(c => c !== candidate && c.source === 'fallback' &&
          pos(c) === (fromVerb ? 'Verb' : 'Adjektiv') && norm(c.lemma) === norm(base) && !c.construction) : null;
        // only when the noun itself has no meaning of its own in this language (das Zureden «уговоры», das Verscheiden «кончина»
        // keep theirs); «gerund of …», «субстантивированный инфинитив от «x»:» and «alternative / obsolete form of …» are no meaning.
        const label = t => /^(?:gerund of |субстантивированн|nominaliz)/iu.test(t) || /^(?:alternative|obsolete|archaic|dated|nonstandard)\b[^;]*\b(?:form|spelling) of\b/iu.test(t);
        // (Herumwandern) a pack text that translates the resolver's label (pack-translations.js RESOLVER_TEMPLATES:
        // «zsubstantywizowany bezokolicznik od „herumwandern”») is a label too — not a meaning that would stop the sibling's parts
        const realMeaning = lang => { const t = String(candidate.translation?.[lang] || '').trim();
          // (any resolver template around the word — pack-translations.js packTemplate — is a label, not a meaning; a
          // gerund's «gerund of X» beside a real pack meaning is not one of them: das Übersetzen «tłumaczenie», das Zureden «namawianie»)
          return !!t && !label(t) && !(isPack(lang) && candidate.packTemplate?.[lang]); };
        // The sibling's meaning as the card shows it (labels cut, two senses at most), never a bare form note.
        const siblingText = lang => { if (!sibling || realMeaning(lang)) return '';
          const t = brief(sibling, lang); return t && !label(t) ? t : ''; };
        // (a pack text is a dictionary gloss, not «… от «x»: meaning» — nothing to cut at its colon: «lm od: Narr»)
        // a pack language, the base verb read by its parts (englishByParts — das Herumschleichen): its lines, each part in
        // the pack, an English one with its mark — «Od herumschleichen — herum — … · schleichen — …»
        const siblingParts = () => { if (!isPack(language) || !sibling || realMeaning(language)) return '';
          const lines = englishPartsLines(sibling, language); return lines?.some(l => l.language === language) ? lines.map(l => l.text).join(' · ') : ''; };
        const meaning = own.text || (isPack(language) ? '' : compact(synthetic(candidate.translation?.[language]))) || siblingText(language) || siblingParts() || packExternal.text;
        const english = !meaning && language !== 'en' ? ownEn.text || compact(synthetic(candidate.translation?.en)) || ownNoun || siblingText('en') : '';
        // The noun's own meaning in this language comes first (das Grinsen «ухмылка») — unless an own card of the verb is there
        // and the noun's record has several readings (das Übersetzen «переправа; перевод» — the verb card decides).
        const nounOwn = gerund && language !== 'en' && realMeaning(language) &&
          (!own.text || !/;/u.test(String(candidate.translation?.en || '').replace(/^gerund of[^;]*;?/iu, '').trim()));
        // (in der Siebten) an ordinal with its noun left out: the ordinal's meaning + «(по счёту; существительное опущено)» —
        // a shared phrase of the display, translated by the packs (a pack without it: the meaning alone); no «От X —»
        // (one template with the place {0}, so the packs translate it — dev/lang/reader-source.json, as «буква „{0}“»)
        if (usage?.kind === 'ordinal' && meaning) {
          const own = language === 'ru' || language === 'en' || !isPack(language) ? '' : packPhrase(language, '{0} (in order; the noun left out)', '{0} (по счёту; существительное опущено)');
          text = {text:own ? fill(own, [meaning]) : language === 'ru' || language === 'en' ? L(language, '{0} (по счёту; существительное опущено)', '{0} (in order; the noun left out)', meaning) : meaning, language}; more = 0; }
        else if (nounOwn) text = {text:compactIn(String(candidate.translation[language]).replace(/^gerund of[^;]*;?/iu, ''), language), language};
        else if (meaning) { text = {text:fromText(base, usage?.superlative && language === 'ru' ? superlativeRu(meaning) : meaning, language), language}; more = own.text ? own.rest : meaning === packExternal.text ? packExternal.rest : 0; }
        // (the frame «От X —» in the language shown, the English after it with the mark)
        else if (english) { text = {text:fromText(base, `${englishPrefix(language)}${english}`, language), language:'en'}; more = ownEn.text ? ownEn.rest : 0; }
      }
      if (baseEntry && !candidate.item) helpEntry = baseEntry;
    }
    // An own noun card declined like an adjective (der Kranke): origin mark,
    // the noun's own meaning and help.
    if (candidate.nounOrigin && !usage) {
      type = 'Nomen'; marks = [`aus ${candidate.nounOrigin.kind === 'verb' ? 'Verb' : 'Adjektiv'} ${candidate.nounOrigin.base}`];
    }
    // Gender or number not established (den Kranken): one card for
    // both gender records — der/die heading, both dictionary meanings, no Plural mark.
    const pair = candidate.genderPair;
    if (pair) {
      headingText = `${pair.articles} ${candidate.lemma}`;
      let parts = [meaningText(candidate, language, true), meaningText({...candidate, translation:pair.translation, item:null}, language, true)].filter(Boolean);
      // (a pack language: both genders in one language — the pair's other card has no pack text here, so both in English)
      if (isPack(language) && new Set(parts.map(p => p.language)).size > 1)
        parts = [meaningText(candidate, 'en', true), meaningText({...candidate, translation:pair.translation, item:null}, 'en', true)].filter(Boolean);
      if (parts.length) { text = {text:[...new Set(parts.map(p => p.text))].join(' / '), language:parts[0].language}; more = parts.reduce((sum, p) => sum + (p.more || 0), 0); }
    }
    // an established verb + preposition pair.
    const link = candidate.prepositionLink;
    let linkSpans = null;
    // (a particle verb keeps its separable highlight and adds the pair — sah ihn für einen Dieb an:
    // «Trennbares Verb · für + Akkusativ», sah / an / für lit)
    // (so does a verb of a chain — Perfekt, Konjunktiv II, Futur, Modal, Passiv: «Verb · Perfekt mit geraten ·
    // in + Akkusativ», the chain and the preposition lit)
    const separableLink = link && candidate.construction && k.spans;
    if (link && (!k.spans || separableLink)) {
      // (the participle as an adjective names the pattern as its verb does — beteiligt «Adjektiv · an + Dativ»)
      marks.push(['Verb','Adjektiv','Nomen'].includes(pos(candidate)) ? link.pattern : `${link.verb} + ${link.pattern}`);
      linkSpans = separableLink ? [...k.spans, ...link.spans.filter(s => !k.spans.some(t => t.start === s.start))].sort((a,b) => a.start - b.start) : link.spans;
      // (a noun's pair keeps its article lit with it — die zuvor erlernte Reaktion auf …: the noun phrase's
      // spans and the preposition)
      const phrase = pos(candidate) === 'Nomen' ? candidate.nounPhrase?.[0]?.spans || candidate.nounArticleLink?.spans : null;
      if (phrase?.length) linkSpans = [...phrase, ...link.spans.filter(s => !phrase.some(t => t.start === s.start))].sort((a,b) => a.start - b.start);
    }
    const features = candidate.formFeatures;
    if (features?.tense) marks.push(features.tense);
    // (particle + zu + Partizip I — auszuwählenden, einzuhaltende — the gerundive: «mit zu — надо / можно»)
    if (features?.zuGerundive) marks.push('mit zu');
    // a noun from an adjective in the plural (die Erwachsenen, zwei Jugendliche): the der / die card says
    // «Plural» too — the gender does not matter in the plural
    if (features?.number === 'plural' && (!pair || features.adjectiveNoun)) marks.push('Plural');
    // an external noun clicked in a spelling of its plural column only (Er fand Goldmünzen)
    else if (candidate.externalPlural && candidate.source === 'fallback' && !pair && !marks.includes('Plural')) marks.push('Plural');
    if (features?.degree && !marks.includes(features.degree)) marks.push(features.degree);
    // Translation of the clicked form from the own card (alles «всё» on the alle
    // card): the heading is the form, the help stays the card (alle).
    const formTranslation = candidate.formTranslation;
    if (formTranslation && !text) {
      headingText = formTranslation.form;
      const own = compactIn(formTranslation[language], language), english = language !== 'en' && !own ? compact(formTranslation.en) : '';
      if (own) text = {text:own, language};
      else if (english) text = {text:`${englishPrefix(language)}${english}`, language:'en'};
    }
    // a name is «Name» without a translation — the dictionary
    // records of names are English notes that leak into Russian.
    // an abbreviation the Russian dictionary keeps in capitals (USA «США», DDR «ГДР») shows that Russian line.
    if (candidate.source === 'fallback' && candidate.pos === 'name' && !usage && !contraction && language === 'ru' && candidate.abbreviationRu &&
        String(candidate.translation?.ru || '').trim()) {
      return {heading:headingText, grammar:'Name', text:String(candidate.labelledText?.ru || candidate.translation.ru), textLanguage:'ru', missing:false, derived:false, note:'', more:0,
        spans:k.spans || null, helpEntry:null};
    }
    // (a single letter with a dot — an initial or a short form, «Abkürzung» without a translation)
    if (candidate.source === 'fallback' && candidate.pos === 'abbreviation') {
      return {heading:headingText, grammar:POS_DE.abbreviation, text:'', textLanguage:language, missing:false, derived:false, note:'', more:0,
        spans:k.spans || null, helpEntry:null};
    }
    // (Alena 20.12, «Перевод у имён») a name shows a translation of the name from the dictionary of the interface language only (nameTranslation)
    if (candidate.source === 'fallback' && candidate.pos === 'name' && !usage && !contraction) {
      const {texts, notes} = nameTranslation(candidate, language);
      return {heading:headingText, grammar:POS_DE.name, text:texts.join('; '), textLanguage:language, missing:false, derived:false, note:notes.join('; '), more:0,
        spans:k.spans || null, helpEntry:null};
    }
    const derived = !!text;
    // (a phrase in English for a pack language is marked English)
    // (a pack language: the language of the text that came — its own line, a reader.json line, or the English one)
    if (!text && k.role) { const role = say(ROLE_TEXT[k.role], language);
      text = {text:role, language:isPack(language) && !ROLE_TEXT[k.role]?.[language] && role === ROLE_TEXT[k.role]?.en ? 'en' : language}; }
    if (!text && !contraction?.expression) { text = meaningText(candidate, language); more = text?.more || 0; }
    // (the gerundive — «здесь: (который) надо / можно — …» before the meaning; the card's text is not declined)
    if (features?.zuGerundive && text?.text) { const here = `${L(language, 'здесь: (который) надо / можно', 'here: to be done / can be done')} — `;
      // (a text shown as lines — a verb read by its parts in a pack language — carries it on its first line)
      text = {...text, text:`${here}${text.text}`, ...(text.lines?.length ? {lines:text.lines.map((l, i) => i ? l : {...l, text:`${here}${l.text}`})} : {})}; }
    // werden / haben / sein without a link, a participle in the part (resolver auxiliaryHint) —
    // «auxiliary verb» first, the own meaning second (the order of senses, not a link: no mark, no highlight).
    const auxHint = candidate.formFeatures?.auxiliaryHint;
    if (auxHint && !k.role && text && !contraction) {
      const first = say(AUX_HINT_TEXT[auxHint], language);
      text = {text:`${first}; ${text.text}`, language:text.language};
    }
    // colloquial spellings — «war’s = war + es», «hab (= habe)»; es gibt / es geht
    // stay without the verb's own translation (no expression card names them).
    // (a verb form without its -e — hab, glaub, wär — keeps the infinitive heading of every verb; the form
    // is named in the grammar line, after its tense: «Präsens · hab = habe», «Konjunktiv II · wär = wäre»)
    if (contraction && contraction.kind === 'e') {
      // (a chain mark without its tense takes it as «Konjunktiv II mit reparieren» does: «Präsens mit gehen»)
      if (!marks.some(m => TENSE_MARK.test(m))) {
        const chain = marks.findIndex(m => /^mit (?!\+)/u.test(m));
        marks = chain < 0 ? [...marks, 'Präsens'] : marks.map((m, i) => i === chain ? `Präsens ${m}` : m);
      }
      marks = [...marks, `${contraction.form} = ${contraction.parts[0]}`];
    } else if (contraction && contraction.kind === 'noun-e') {
      // (a noun without its final -e — die Suppe, «Nomen · Supp' = Suppe»; no tense)
      marks = [...marks, `${contraction.form} = ${contraction.parts[0]}`];
    } else if (contraction) {
      headingText = contractionHeading(contraction);
      if (contraction.expression) { text = null; more = 0; }
    }
    // a chain word outside an expression names the expression
    // («Modalverb · Präteritum / Konjunktiv II mit sich an etwas (Akkusativ) machen»; resolver: chainExpression).
    const xName = candidate.construction?.expressionName, xVerb = xName ? (candidate.construction.lemma || '') : '';
    if (xName && xVerb) {
      // A text escaped for a regular expression.
      const esc = s => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      const rx = new RegExp(`(^| )mit (?:sich )?${esc(verbBase(xVerb))}(?= |$)`, 'u');
      // (a heading that starts with mit is not doubled: «Modalverb · mit etwas zu tun haben», not «mit mit …»)
      marks = marks.map(m => m.replace(rx, `$1${/^mit\s/u.test(xName) ? '' : 'mit '}${xName}`));
      const words = candidate.construction.expressionSpans || [];
      const extra = words.filter(x => !(k.spans || []).some(y => y.start === x.start));
      if (extra.length && k.spans) exprSpans = [...k.spans, ...extra].sort((a, b) => a.start - b.start);
    }
    // (a participle shown as its own type — «Partizip II · От …» — does not repeat the tense of its form: sagte Ron erschüttert; Mac run 13.12)
    const grammar = [type, ...marks.filter(m => !(m === type && /^Partizip I{1,2}$/u.test(m)))].filter(Boolean).join(' · ');
    // A reflexive verb with an interpretation keeps its note under the meaning.
    const kn = candidate.construction;
    const note = kn && (confirmed || kn.confidence !== 'tentative') && kn.id === 'reflexive-verb' && kn.interpretation
      ? say(kn.note, language) || '' : '';
    // Labels: segments of the plain text, only when the text is the meaning itself.
    const segments = text?.segments && (!derived || text.prefix) && !contraction ? {segments:text.segments, segmentPrefix:text.prefix || ''} : {};
    return {heading:headingText, grammar, text:text ? text.text : say(NO_TRANSLATION, language), textLanguage:text ? text.language : language,
      missing:!text, derived, note, more:text ? more : 0, ...(text?.lines ? {lines:text.lines} : {}), spans:exprSpans || (separableLink ? linkSpans : k.spans) || linkSpans || candidate.compound?.spans || null, helpEntry, ...segments};
  }
  // the heading, the grammar line and the translation come from one card. A reflexive use of a verb whose
  // card has no reflexive meaning (lexicalSenseConfirmed false):
  //  (1) a «sich ~ …» segment of an external record is NOT shown as the meaning — it is often
  //      confidently wrong (wandte sich um «ворочаться»); it stays visible in the parts line with the full meaning of X;
  //  (2) a free dative «себе» (mir / dir, or a direct object of its own: Er kaufte sich ein Buch) — the card's own meaning: heading X,
  //      «Reflexiv», the chain named X, not «sich X»;
  //  (3) otherwise (an accusative sich: Der Sturm hat sich gelegt) — heading «sich X», no translation, and a parts line «X — …»
  // the meaning of sich X is not guessed from X. With an own card «sich X» the resolver chooses it.
  // (card() wraps this one, so «ещё N значений» counts the reflexive card that is shown)
  function cardBase(resolution, candidate, options = {}) {
    // (a pack language: the card is built in it only when this candidate has a text in it — otherwise the English card)
    if (isPack(textLanguage(options.language))) {
      const pack = textLanguage(options.language), shown = cardLanguage(candidate, options.language);
      // a nominalized infinitive of a verb read by its parts (das Herumschleichen): the card in the pack when a part of
      // that verb is in it (cardCore: «Od herumschleichen — …», each part in its language)
      const usage = candidate?.usage, nominalParts = shown === 'en' && usage?.role === 'nominalized' && usage.kind === 'infinitive' &&
        (resolution?.candidates || []).some(c => c !== candidate && c.source === 'fallback' && pos(c) === 'Verb' && norm(c.lemma) === norm(usage.base) &&
          !c.construction && englishPartsLines(c, pack)?.some(l => l.language === pack));
      // (and a nominalized word of an own card whose pack text is read: der Alte — «Od alt — stary»; one with an outside noun
      // record: that record's pack text — viel Neues «coś nowego» — or, without it, the base's pack text, as above; the base's
      // pack text is usage.baseText — pack-translations.js fills it from the base card's own pack text, the same text cardCore reads)
      const nominalOwn = shown === 'en' && usage?.role === 'nominalized' &&
        (!!usage.noun?.translation?.[pack] || !!usage.baseText?.[pack] || !!usage.externalBaseText?.[pack]);
      // (a participle of a verb with no own participle card and no pack text — the frame «Od X —» in the pack, the
      // English meaning after it with the mark: «Od fernsteuern — angielski: …», not «angielski: From fernsteuern — …»)
      const participleFrame = shown === 'en' && (usage?.role === 'attributive' || usage?.role === 'adverbial') && !!participleName(usage) &&
        pos(candidate) === 'Verb' && !!packPhrase(pack, 'From {0} — {1}', 'От {0} — {1}');
      // («angielski: From glucksen — …») the same for any nominalized word of a base verb / adjective with no pack
      // text: «Od glucksen — angielski: …» (cardCore's frame)
      const nominalFrame = shown === 'en' && (usage?.role === 'nominalized' && !!usage.base && !usage.noun ||
        pos(candidate) === 'Nomen' && /^gerund of\s+[\p{L}\p{M}]+$/iu.test(String(candidate.translation?.en || '').trim())) && !!packPhrase(pack, 'From {0} — {1}', 'От {0} — {1}');
      // (06.12.2026, advisor) the translatable marks of the grammar line («state», …) in the pack even when the card is the English one
      options = {...options, language:nominalParts || nominalOwn || participleFrame || nominalFrame ? pack : shown, marksLanguage:pack};
    }
    const result = cardCore(resolution, candidate, options);
    const k = candidate?.construction, language = textLanguage(options.language);
    if (!k || k.id !== 'reflexive-verb' || k.lexicalSenseConfirmed || k.interpretation || k.attachmentOnly || candidate.formation ||
      k.confidence === 'tentative' && !options.confirmed || pos(candidate) !== 'Verb') return result;
    const lemma = String(candidate.lemma || '').replace(/^sich\s+/u, '');
    if (/^sich\s/u.test(String(candidate.lemma || '')) || ![lemma, `sich ${lemma}`].includes(result.heading) || !/(?:^| · )Reflexiv(?: · |$)/u.test(result.grammar)) return result;
    // Reflexive marks of the external dictionaries (EN senses column 8, RU senses `reflexive`):
    // sich linked, our card without the field `reflexive` (or no card of ours) — the senses the dictionary marks as used with sich are
    // the meaning, shown like our field (heading «sich X», all marked senses of the wanted kind in dictionary order). The kind by
    // the sign of the part: an accusative object in the part (a dative sich) → dat only; none → acc / opt first, the kind missing → the marked
    // ones there are; uns / euch without that sign (Akk or Dat) → all marked ones. Without marks of this language — the card of X.
    // (rule A — a verb with own sich expressions (reflexivePhraseVerb) takes no marks; rule B — a dative sich with a
    // direct object in the part (Er schnitt sich ein Stück, biss sich ein Stück ab) is the free dative «себе»: no marks, X as
    // it is; the marks work for an accusative sich without an object and for mir / dir without such an object)
    // ((2): the object by the resolver's reflexiveDirectObject when it gave one; otherwise its objectGroup / reflexiveObjectSign)
    const objectDative = !!((candidate.reflexiveDirectObject !== undefined ? candidate.reflexiveDirectObject : k.objectGroup || candidate.reflexiveObjectSign) || k.freeDative && k.reflexiveCase !== 'Dativ');
    // (sich machen + a direction group — the resolver's reflexiveDirection; the dated sense the card does
    // not hold; a pack language shows the English with its mark)
    if (candidate.reflexiveDirection) {
      const directionLanguage = isPack(language) ? 'en' : language;
      const {segments: _s, segmentPrefix: _p, lines: _l, ...rest} = result;
      return {...rest, heading:`sich ${lemma}`, grammar:rest.grammar.split(' · ').map(m => m.replace(` mit ${lemma}`, ` mit sich ${lemma}`)).join(' · '),
        text:L(directionLanguage, '(уст.) отправиться, забраться (куда-либо)', '(dated) to go, to make one\'s way (somewhere)'), textLanguage:directionLanguage, missing:false, derived:true, note:rest.note || '', more:0};
    }
    // The card that holds the field `reflexive`: our card, a light record itself (sich scheuen «бояться, стесняться», sich erwärmen),
    // or our card of the same verb. (A pack language, 28.11.2026: the record's pack texts are read — pack-translations.js enrichOwn,
    // candidate.packItem —: the field's own pack text is the card of «sich X»; a record without it keeps the pack dictionary's own
    // marked senses, and without them too — the field, as the English card.)
    const lightFieldPack = isPack(language) && lightWithPack(candidate, language) && !!String(candidate.packItem[language].reflexive?.[`translation_${language}`] || '').trim();
    const lightField = !(isPack(language) && candidate.reflexiveMarks?.[language] && !lightFieldPack) && candidate.light != null && candidate.reflexive && typeof candidate.reflexive === 'object';
    const ownItem = candidate.item || (lightField ? candidate : options.lookup ? options.lookup({word:lemma, type:'Verb'}) : null);
    // (a field marked "direction" with no direction group — as no field: the external marks too)
    const fieldItem = ownItem?.reflexive;
    if (!candidate.reflexivePhraseVerb && !objectDative && (!fieldItem || fieldItem.direction && !candidate.reflexiveFieldDirection)) {
      const dative = k.reflexiveCase === 'Dativ';
      const unclear = !dative && k.reflexiveCase !== 'Akkusativ' && ['uns','euch'].includes(norm(k.pronoun?.text || ''));
      // The marked senses of one language (reflexiveMarks) of the wanted kind.
      const markedSenses = lang => {
        const marks = candidate.reflexiveMarks?.[lang];
        if (!marks || typeof marks !== 'object') return [];
        const rows = Object.entries(marks), kinds = unclear ? ['acc','dat','opt'] : dative ? ['dat'] : ['acc','opt'];
        // (with the dative sign only dat: an accusative or optional sense is excluded by the object — Er wusch sich die Hände is not
        // «мыться»; without the sign a dative-only verb shows its dat senses)
        const pick = rows.some(([, m]) => kinds.includes(m)) ? rows.filter(([, m]) => kinds.includes(m)) : dative ? [] : rows;
        // A marked sense without its «sich ~» part.
        const clean = value => compactIn(value, lang).replace(/^~\s*sich\s+/u, '').replace(/^[\p{Ll}ßäöü]+,\s*sich\s+/u, '')
          .replace(/^sich\s+(?:~\s*)?(?=[^\s])/u, '').replace(/^~\s*/u, '').trim();
        return [...new Set(pick.flatMap(([text]) => clean(text).split(';').map(t => t.trim())))]
          .filter(t => t && !/~/u.test(t) && (lang !== 'ru' || /[а-яё]/iu.test(t)));
      };
      // (compact() per sense keeps two parts of a long sense; all marked senses are listed — fit() and «ещё N значений» like the field)
      // (one language's marks only for its own interface — a mark only in the other dictionary leaves this one unmarked)
      // (a pack language: whether the marked senses are the card is decided by the English marks, as the English card
      // too; the text is the pack's marked senses when it has them, otherwise the English ones)
      const own = markedSenses(language), decided = isPack(language) ? markedSenses('en') : own;
      // (28.11.2026) a light record reflexive as a whole (reflexive: true) with its own pack text: the marks of the English dictionary
      // are the record's own meanings — the pack's text of the record is shown below as the meaning of «sich X», not the English marks
      const lightOwn = isPack(language) && !own.length && candidate.reflexive === true && lightWithPack(candidate, language) && !!String(candidate.translation?.[language] || '').trim();
      if (decided.length && !lightOwn) {
        const shownLanguage = own.length ? language : 'en', shown = fit((own.length ? own : decided).join('; '));
        const {segments: _s, segmentPrefix: _p, lines: _l, ...rest} = result;
        return {...rest, heading:`sich ${lemma}`, grammar:rest.grammar.split(' · ').map(m => m.replace(` mit ${lemma}`, ` mit sich ${lemma}`)).join(' · '),
          text:shown.text, textLanguage:shownLanguage, missing:false, derived:true, note:rest.note || '', more:shown.rest};
      }
    }
    // The field `reflexive` of an own card — the meaning of X with an accusative sich
    // (verstecken → sich verstecken «прятаться»). Read as a field, not from the text; not with mir / dir.
    // (a link found through the external record of the verb — Beruhige dich! — reads the field of our card of the same verb)
    // a field marked "case": "Dativ" (begegnen, beißen) is the meaning with a dative sich — taken with
    // mir / dir and with an object, not with mich / dich (ich beiße mir auf die Lippe → «прикусить (губу, язык)»).

    const dativeField = ownItem?.reflexive?.case === 'Dativ';
    if (k.freeDative && !dativeField) return {...result, heading:lemma, grammar:result.grammar.split(' · ').map(m => m.replace(` mit sich ${lemma}`, ` mit ${lemma}`)).join(' · ')};
    // (the object only when the resolver's reflexiveDirectObject agrees with the field's
    // sign objectGroup: objectGroup alone misreads a subject with a genitive after it as the object (sammeln sich die Gegner des Ausbaus),
    // reflexiveDirectObject alone misreads others (verteidigte sich die arme Alice, verwandelte sich das Rehkälbchen))
    const objectForField = k.objectGroup && candidate.reflexiveDirectObject !== false;
    // (a field marked "direction": true only with the resolver's direction sign — reflexiveFieldDirection)
    const directionOff = !!ownItem?.reflexive?.direction && !candidate.reflexiveFieldDirection;
    const field = directionOff ? null : dativeField ? (k.reflexiveCase !== 'Akkusativ' ? ownItem.reflexive : null) : k.reflexiveCase !== 'Dativ' && !objectForField ? ownItem?.reflexive : null;
    // (shown as an own card's meaning — brackets kept, fit() with «ещё N значений» —; derived, so a choice row shows it too)
    // (a pack language: the field's text of the pack when the field is this card's own — candidate.packItem, Ч2б; otherwise the English
    // one, as an English card)
    // (a candidate of the external dictionary whose field is its own card's — that card's pack texts, candidate.packOwnVerb)
    const packField = !isPack(language) || !field ? null : ownItem === candidate.item || ownItem === candidate && lightFieldPack ? candidate.packItem?.[language]?.reflexive :
      ownItem && ownItem !== candidate && candidate.packOwnVerb?.[language]?.id === ownItem.id ? candidate.packOwnVerb[language].fields?.reflexive : null;
    // (a meaning of the field proved by its pair — the pack's place by the pack's own marks; a pack row without its mark —
    // the English field, with the mark)
    const fieldMark = candidate.senseMark?.field === 'reflexive' ? candidate.senseMark : null;
    const packMarked = isPack(language) && fieldMark && String(packField?.[`translation_${language}`] || '').trim() ?
      markedSenses(packField[`translation_${language}`], (fieldMark.rows || []).map(i => (packField.complements || [])[i]), fieldMark.mode, language) : undefined;
    const fieldLanguage = isPack(language) && (!String(packField?.[`translation_${language}`] || '').trim() || packMarked === null) ? 'en' : language;
    const fieldSource = fieldLanguage === language && isPack(language) ? packField : field;
    // (a meaning of the field proved by its government — the resolver's fieldSenseFirst — comes first)
    // (by the number of the meaning: a pack text of the field with as many meanings as the English
    // one — the English number; another count — the field's own order)
    const count = t => String(t || '').split(';').map(x => x.trim()).filter(Boolean).length;
    const fieldFirst = fieldLanguage === 'en' ? candidate.fieldSenseFirstEn : fieldLanguage === 'ru' ? candidate.fieldSenseFirst :
      packMarked ? packMarked.first ?? null :
      isPack(fieldLanguage) && count(fieldSource?.[`translation_${fieldLanguage}`]) === count(field?.translation_en) ? candidate.fieldSenseFirstEn : null;
    const fieldRaw = String(fieldSource?.[`translation_${fieldLanguage}`] || '');
    const fieldText = Number.isInteger(fieldFirst) && fieldFirst > 0 ? (() => { const parts = fieldRaw.split(';').map(x => x.trim()).filter(Boolean);
      return fieldFirst < parts.length ? [parts[fieldFirst], ...parts.filter((_, i) => i !== fieldFirst)].join('; ') : fieldRaw; })() : fieldRaw;
    const fieldFit = fit(fieldText);
    if (fieldFit.text) {
      const {segments: _s, segmentPrefix: _p, lines: _l, ...rest} = result;
      // (a pack field without its note — the English note with the mark, not none)
      const ownNote = String(fieldSource[`note_${fieldLanguage}`] || '').trim(), enNote = isPack(fieldLanguage) && !ownNote ? String(field?.note_en || '').trim() : '';
      const note = ownNote || (enNote && englishPrefix(fieldLanguage) ? `${englishPrefix(fieldLanguage)}${enNote}` : '');
      return {...rest, heading:`sich ${lemma}`, text:fieldFit.text, textLanguage:fieldLanguage, missing:false, derived:true, note, more:fieldFit.rest};
    }
    // (SICH_X_NO_TRANSLATION: no meaning of «sich X» in the interface language — the plain verb's own line,
    // signed with its name, as a part line: «regen — шевелить, двигать»; «not found» only when the verb has none either)
    const meaning = meaningText(candidate, language);
    // (the mark «(без sich)» after the verb's name is required — without it the line reads as the meaning of «sich X»)
    // (a pack language keeps the mark «English: » of an English meaning — the line is the plain verb's, in English)
    // (any language shown — a meaning not in the language shown keeps its mark «английский: » / «English: »)
    const other = meaning && meaning.language && meaning.language !== language;
    // (a light record that is reflexive as a whole — reflexive: true, gesellen «присоединяться» — has the meaning of
    // «sich X» as its own translation: shown as it is, no «(без sich)»)
    if (meaning && !other && candidate.light && candidate.reflexive === true) {
      const {segments: _s, segmentPrefix: _p, lines: _l, ...rest} = result;
      const shown = fit(String(meaning.text || ''));
      if (shown.text) return {...rest, heading:`sich ${lemma}`, text:shown.text, textLanguage:language, missing:false, derived:true, note:rest.note || '', more:shown.rest};
    }
    const lines = meaning ? [{...namedLine(`${lemma} ${L(language, '(без sich)', '(without sich)')}`, other ? meaning.text : bare(meaning), meaning.more || 0), helpEntry:candidate.item || null,
      ...(other ? {language:meaning.language} : {})}]
      : [{text:say(NO_TRANSLATION, language), more:0, helpEntry:null}];
    const {segments: _s, segmentPrefix: _p, ...rest} = result;
    return {...rest, heading:`sich ${lemma}`, text:lines.map(l => l.text).join(' · '), lines, textLanguage:language, missing:false, derived:true, more:0};
  }
  // phrase(language, ru, en, …args) and text({ru, en, …}, language) for the popup's own lines (bibliothek.js — the pronoun summary)
  const phrase = (language, ru, en, ...args) => L(textLanguage(language), ru, en, ...args);
  // The text of a {ru, en, …} table in the popup language.
  const text = (table, language) => say(table, textLanguage(language));
  // the mark before an English text in this popup language («английский: », the pack's line, «English: » or nothing) — the pronoun summary
  const englishMark = language => englishPrefix(textLanguage(language));
  window.BibliothekMeaningDisplay = Object.freeze({phrase, text, englishMark, posName, formationText, formationLines, groups, alternatives, pos, heading, brief, compact, formComment, nounPhraseComment, labelSegments,
    card, partOfSpeech, pronounType, contractionHeading, NO_TRANSLATION, wholeCard, participleName});
})();
