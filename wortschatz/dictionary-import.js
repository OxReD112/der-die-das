/* Pending imports keep dictionary identity separate from editable card fields. */
(() => {
  "use strict";
  const VERSION=2, READING="deutschWortschatzPendingReadingWordsV2", DIRECT="deutschWortschatzPendingDictionaryWordV2";
  const root=new URL('../worterbuch/',document.currentScript.src);
  const files=[['nouns','noun'],['verbs','verb'],['adjectives','adjective'],['adverbs','adverb'],['adjective-adverbs','adjective'],['conjunctions','conjunction'],['pronouns','pronoun'],['prepositions','preposition'],['function-words',null]]; // function words keep their own type
  async function load() {
    const groups=await Promise.all(files.map(async([file,type])=>{
      const response=await fetch(new URL(`german-${file}.json?v=20261007-adjadv-1`,root),{cache:'no-store'});
      if(!response.ok)throw new Error('The dictionary could not be loaded. Your draft is kept; please try again.');
      const list=await response.json();
      // a language pack (17.11.2026): its texts are merged in by id, so cards can be made in that language
      if(window.DeutschTranslation?.needsPack?.())await window.DeutschTranslation.mergeById(list,`worterbuch/german-${file}.json`);
      return list.map(item=>({...item,type:type || item.type}));
    }));
    const dictionary=new Map(groups.flat().map(item=>[item.id,item]));
    for(const item of groups.flat())for(const id of item.alias_ids || [])dictionary.set(id,item);
    return dictionary;
  }
  const packLang=lang=>!!window.DeutschTranslation?.isPack?.(lang); // a language pack ("pl"), 17.11.2026
  function row(item,lang,card) { return {dictionaryId:item.id,lang:lang==='ru'?'ru':packLang(lang)?lang:'en',edited:false,card}; }
  function validate(rows,dictionary) {
    const errors=[];
    rows.forEach((row,index)=>{
      const item=dictionary.get(row.dictionaryId),check=window.WortschatzDictionaryCard.check(item);
      const fail=(code,reason)=>errors.push({n:index+1,dictionaryId:row.dictionaryId ?? null,base:row.card?.base || item?.word || item?.infinitive || '',code,reason});
      if(!check.available){fail(check.error.code,check.error.reason);return;}
      if(!(['en','ru'].includes(row.lang)||packLang(row.lang))||typeof row.edited!=='boolean'){fail('IMPORT_ROW_INVALID','Invalid draft language or edit flag');return;}
      const fields=row.edited ? row.card : window.WortschatzDictionaryCard.create(item,row.lang);
      const result=window.WortschatzCollection.normalize(fields);
      if(!result.card){fail('IMPORT_CARD_INVALID',result.reason);return;}
      row.card=result.card;
    });
    return errors;
  }
  const tx = (en, ru) => (window.DeutschTranslation ? window.DeutschTranslation.t(en, ru) : en); // in the user's language
  // why a word cannot be added, for the learner: by the error code; the technical reason stays in error.reason
  function reasonText(error) {
    switch (error.code) {
      case 'DICTIONARY_ENTRY_MISSING': return tx('The dictionary entry is missing.', 'В словаре нет этой статьи.');
      case 'DICTIONARY_ENTRY_EXCLUDED': return tx('This word has no learning card.', 'У этого слова нет учебной карточки.');
      case 'DICTIONARY_CLOZE_INVALID': return tx('The dictionary example has invalid answer markup and needs correction.', 'В примере из словаря неверно отмечено слово — его нужно исправить.');
      case 'IMPORT_ROW_INVALID': return tx('The word could not be prepared. Please try again.', 'Не удалось подготовить слово. Попробуй ещё раз.');
      default: return error.reason; // card checks (WortschatzCollection normalize / prepare) are already in the user's language
    }
  }
  // one sentence per word, named as in the learner's list (an edited name, else the dictionary word):
  // «Haus: В словаре нет этой статьи.» — no row or record number; several are joined with a space
  function describe(error) {
    const text = String(reasonText(error) || '').trim();
    return `${error.base || tx('Unknown word', 'Неизвестное слово')}: ${/[.!?]$/.test(text) ? text : text + '.'}`;
  }
  window.WortschatzDictionaryImport=Object.freeze({VERSION,READING,DIRECT,load,row,validate,reasonText,describe});
})();
